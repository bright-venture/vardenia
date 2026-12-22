import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config as loadEnv } from 'dotenv'
import { buildConfig, type Config } from 'payload'
import { staffOnlyLocks } from './lib/staff-only-locks'
import sharp from 'sharp'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { LOCALES, LOCALE_META, DEFAULT_LOCALE } from '@vardenia/i18n'

import { DB_SCHEMA, assertDatabaseInternals } from './lib/db'
import { mayPushSchema } from './seed/guard'
import { Users } from './collections/Users'
import { BusinessUsers } from './collections/BusinessUsers'
import { Customers } from './collections/Customers'
import { Bookings } from './collections/Bookings'
import { Statements } from './collections/Statements'
import { SavedListings } from './collections/SavedListings'
import { Reviews } from './collections/Reviews'
import { Closures } from './collections/Closures'
import { RoomTypes } from './collections/RoomTypes'
import { RoomAvailability } from './collections/RoomAvailability'
import { RoomBlocks } from './collections/RoomBlocks'
import { StaffRequests } from './collections/StaffRequests'
import { GuestQuestions } from './collections/GuestQuestions'
import { Media } from './collections/Media'
import { Receipts } from './collections/Receipts'
import { PlacePaymentReceipts } from './collections/PlacePaymentReceipts'
import { Businesses } from './collections/Businesses'
import { Brands } from './collections/Brands'
import { Articles } from './collections/Articles'
import { Issues } from './collections/Issues'
import { ListingRanges } from './collections/ListingRanges'
import { MagazinePlaces } from './collections/MagazinePlaces'
import { Templates } from './collections/Templates'
import { QrCodes } from './collections/QrCodes'
import { ScanEvents } from './collections/ScanEvents'
import { ErrorEvents } from './collections/ErrorEvents'
import { RateLimits } from './collections/RateLimits'
import { PlaceUploadSessions } from './collections/PlaceUploadSessions'
import { Settings } from './globals/Settings'
import { EDITION_MAX_BYTES, Editions } from './collections/Editions'
import { editionsBucket, editionsPublicBase, mediaPublicBase } from './lib/storage-base'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { withSmtpRetry } from './lib/smtp-retry'
import { resendAdapter } from '@payloadcms/email-resend'
import { importListingsEndpoint } from './import/endpoint'
import { rejectSubmissionEndpoint } from './submissions/reject-endpoint'
import {
  brandSuggestionsEndpoint,
  separateBrandEndpoint,
} from './submissions/brand-suggestion-endpoints'
import { mergeBrandEndpoint } from './submissions/merge-brand-endpoint'
import {
  paymentEndpoints,
  resendPaymentEmailEndpoint,
  addPaymentReceiptEndpoint,
  resendPhotoLinkEndpoint,
} from './submissions/payment-endpoints'
import { allowedOrigins } from './lib/origins'
import { emailSettings, emailWarning } from './lib/email'
import { withSendCap } from './lib/email-cap'
import { databaseSsl } from './lib/db-ssl'
import { PAYLOAD_COOKIE_PREFIX } from './lib/auth-cookies'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Load the root .env here, not only in next.config.mjs.
 *
 * The `payload` CLI (generate:types, generate:importmap, migrate) imports this
 * file directly and never touches Next's config, so without this it sees an
 * empty environment. That is not harmless: `useS3` below would read as false,
 * the storage plugin would not register, and `generate:importmap` would write an
 * import map with the S3 upload handler missing - silently breaking admin
 * uploads the next time someone deployed. It happened once already.
 *
 * dotenv never overwrites a variable that is already set, so a real environment
 * (CI, production) still wins.
 */
loadEnv({ path: path.resolve(dirname, '../../../.env') })

const useS3 = process.env.MEDIA_STORAGE_ADAPTER === 's3'

/**
 * How many database connections this process may hold open.
 *
 * The number below used to be a flat 10, which was correct for the only shape
 * this app had ever run in: one long-lived server, where the pool is a shared
 * resource and 10 is the whole application's budget.
 *
 * On a serverless host it is not a budget, it is a multiplier. Every concurrent
 * function instance builds its own pool, so 10 is 10 *each* - twenty instances
 * on a busy evening is two hundred connections against a pooler that has a
 * ceiling of its own. Worse, the symptom is not slow pages: it is the pooler
 * refusing new clients, which surfaces as errors on requests that did nothing
 * wrong. A single instance never needs 10 anyway; it serves a request or two at
 * a time, and the pooler on the far end is already doing the multiplexing that
 * a large local pool would otherwise be for.
 *
 * The build is the exception and has to be carved back out. `next build`
 * prerenders every page in one process, which is exactly the burst the large
 * pool was tuned for, and it runs on the same serverless platform - so
 * detecting the platform alone would quietly halve build throughput.
 *
 * NEXT_PHASE is a Next internal rather than a documented contract. If it ever
 * changes, this falls back to the small pool during builds: slower, never
 * broken. That is the right direction for a guess to fail in.
 */
const isServerlessHost = Boolean(
  process.env.VERCEL ?? process.env.NETLIFY ?? process.env.AWS_LAMBDA_FUNCTION_NAME,
)
const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build'
const POOL_MAX = isServerlessHost && !isBuildPhase ? 3 : 10

/**
 * Public base URL for uploaded files, used to build the `<img src>`.
 *
 * A bucket is reachable at two different addresses. `S3_ENDPOINT` is the
 * authenticated S3 API the upload SDK talks to; handing that path to a browser
 * returns an error. Reads need the anonymous public path.
 *
 * For Supabase the public path is normally
 * `https://<ref>.supabase.co/storage/v1/object/public/<bucket>/<file>`,
 * which this derives from the endpoint. Supabase has more than one host shape
 * in circulation (`<ref>.supabase.co` and `<ref>.storage.supabase.co`), so
 * `S3_PUBLIC_BASE_URL` overrides the derivation when the guess is wrong. Set it
 * and this whole block is skipped.
 */
const publicStorageBase = mediaPublicBase()

/** The public bucket for magazine PDFs; see the third storage plugin below. */
const editionsStorageBase = editionsPublicBase()

/** One S3 client setup for both buckets. */
const s3Client = {
  region: process.env.S3_REGION ?? 'auto',
  endpoint: process.env.S3_ENDPOINT,
  // Supabase Storage addresses buckets by path, not by subdomain. Without this
  // the SDK builds `https://<bucket>.<host>/...` and every upload fails to
  // resolve.
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
  },
}

/** The private bucket for receipts; see the second storage plugin below. */
const receiptsBucket = process.env.S3_RECEIPTS_BUCKET?.trim() || ''

const built = buildConfig({
  cookiePrefix: PAYLOAD_COOKIE_PREFIX,
  serverURL: process.env.NEXT_PUBLIC_SITE_URL,
  admin: {
    user: Users.slug,
    // Every date in the admin as "1 Sep 2026, 03:00" rather than Payload's
    // "September 1st 2026, 3:00 AM". Fields that are days, not moments, set
    // their own d MMM yyyy.
    dateFormat: 'd MMM yyyy, HH:mm',
    meta: {
      titleSuffix: ' - Vardenia',
      // The site's own V (app/icon.svg, app/favicon.ico), instead of Payload's
      // mark, so an admin tab reads as Vardenia among the site's own tabs.
      icons: [
        { rel: 'icon', type: 'image/svg+xml', url: '/icon.svg' },
        { rel: 'icon', type: 'image/x-icon', sizes: '48x48', url: '/favicon.ico' },
        { rel: 'apple-touch-icon', type: 'image/png', sizes: '180x180', url: '/apple-icon.png' },
      ],
    },
    // Custom admin components are referenced by path, resolved from here. Pinned
    // to src so those paths read as '/components/...' rather than '/src/...'.
    importMap: { baseDir: dirname },

    // The scan report and the QR print sheet are file downloads served by
    // routes, not collections, so Payload has no nav entry to generate for
    // them. Without this they sit at URLs nobody would guess.
    components: {
      afterNavLinks: ['/components/admin/ReportsNavLink#ReportsNavLink'],

      /**
       * A whole screen rather than a field, because importing a directory is
       * not editing a document: it needs a file, a rehearsal, and a progress
       * bar for a job that runs for minutes. See the component for why the
       * browser drives the loop.
       */
      views: {
        // The home page: what needs doing, four numbers, and where to go. Replaces
        // Payload's grid of every collection. See the component.
        dashboard: {
          Component: '/components/admin/AdminHome#AdminHome',
        },
        // Booking-fee statements: a month at a time, drawn up and sent from here.
        billing: {
          path: '/billing',
          Component: '/components/admin/BillingView#BillingView',
        },
        importListings: {
          path: '/import-listings',
          Component: '/components/admin/ImportListings#ImportListings',
        },
        // Magazine Places money reports, admin only (role checked in the
        // view and in lib/place-reports before anything is read).
        placeReports: {
          path: '/place-reports',
          Component: '/components/admin/PlaceReports#PlaceReports',
        },
        magazinePage: {
          path: '/magazine-page',
          Component: '/components/admin/MagazinePageView#MagazinePageView',
        },
      },
    },
  },

  /**
   * The import runs here rather than in a route under app/, because a Payload
   * endpoint arrives with `req.user` and `req.payload` already resolved from
   * the admin cookie. A hand-rolled route would have to repeat that, and the
   * repetition is where an auth check goes missing.
   */
  endpoints: [
    importListingsEndpoint,
    rejectSubmissionEndpoint,
    mergeBrandEndpoint,
    brandSuggestionsEndpoint,
    separateBrandEndpoint,
    ...paymentEndpoints,
    resendPaymentEmailEndpoint,
    addPaymentReceiptEndpoint,
    resendPhotoLinkEndpoint,
  ],

  // The admin menu follows this order, group by group: Directory, Bookings,
  // Magazine, People, Reports. The last two are hidden from the menu.
  collections: [
    Businesses,
    Brands,
    QrCodes,
    Reviews,
    Bookings,
    Receipts,
    PlacePaymentReceipts,
    Statements,
    Closures,
    RoomTypes,
    RoomAvailability,
    RoomBlocks,
    StaffRequests,
    GuestQuestions,
    Articles,
    Issues,
    Templates,
    ListingRanges,
    MagazinePlaces,
    Editions,
    Media,
    BusinessUsers,
    Customers,
    Users,
    ScanEvents,
    ErrorEvents,
    SavedListings,
    RateLimits,
    PlaceUploadSessions,
  ],

  globals: [Settings],

  /**
   * Errors raised anywhere inside Payload.
   *
   * Necessary because `onRequestError` in instrumentation.ts cannot see them.
   * Payload owns `/api/[...slug]` and catches its own failures, formatting them
   * into a JSON body with a 500 status - so from Next's point of view nothing
   * was ever thrown, the hook does not fire, and the entire REST and GraphQL
   * surface reports nothing at all.
   *
   * That gap was found by testing rather than by reading: two genuine 500s on
   * production wrote no rows, and the same two wrote no rows locally either -
   * where `onRequestError` had already been proven to work on a route that
   * throws. The trigger was wrong, not the hook, and the real hole was this one.
   *
   * The second hook returns nothing, so it only watches. The first puts back
   * a refusal's own message when Payload lost it (lib/error-message).
   */
  hooks: {
    afterError: [
      /**
       * Gives staff the real refusal instead of "An unknown error occurred."
       * (lib/error-message: production builds drop the name Payload needs to
       * show the message). Returns the corrected answer, or nothing.
       */
      async ({ error, result }) => {
        const { restoredErrorAnswer } = await import('./lib/error-message')
        const response = restoredErrorAnswer(error, result)
        return response ? { response } : undefined
      },
      async ({ error, req, collection }) => {
        /**
         * Imported here rather than at the top of the file, because
         * `lib/report` imports this config back - it needs a Payload instance to
         * write the row. At module scope that is a cycle, and a cycle that runs
         * during `getPayload` is the kind that hangs rather than errors. Inside
         * the hook the config is already built and the import is just a lookup.
         */
        const { reportError } = await import('./lib/report')
        const { isApplicationFault } = await import('./lib/reportable')

        /**
         * A refused request is not a defect.
         *
         * Without this, every wrong password became a row in the collection
         * staff read - production had four such events against three real ones
         * - and with customers it would be a permanent hum burying the one row
         * that matters. See lib/reportable for why the split is on HTTP status
         * rather than on the message or the class name.
         */
        if (!isApplicationFault(error)) return

        await reportError(error, {
          source: collection ? `payload.${collection.slug}` : 'payload',
          path: String(req?.url ?? ''),
          extra: { method: req?.method },
        })
      },
    ],
  },

  /**
   * Outbound email, or nothing.
   *
   * `undefined` leaves Payload's default behaviour in place, which writes every
   * message to the console. That is the right degradation - see lib/email for
   * why this does not refuse to start the way the database check does - but it
   * is silent, so the boot log says so plainly and the dashboard keeps saying so.
   */
  email: (() => {
    const settings = emailSettings()
    if (!settings) return undefined

    /**
     * Wrapped in the send cap, which is the only place that can bound the total.
     *
     * Every existing guard on the mail path bounds one caller: ten auth requests
     * a minute per address, and Payload's own account lockout. None of them
     * bounds how much mail leaves in total, and the two failures that costs are
     * a bill and a spent sending reputation - the second of which puts ordinary
     * password resets in everyone's junk folder for weeks, with no way to undo
     * it.
     *
     * Here rather than around our own helpers, because Payload sends the
     * verification and password-reset messages itself and those are the ones
     * worth flooding. See lib/email-cap.
     */
    // Staging and local dev: Mailtrap's test inbox over SMTP (SMTP_HOST set),
    // with its own allowance, so testing never spends production's Resend limit.
    // The same send cap wraps it, but not the real-inbox filter (nothing is delivered, and
    // testers need mail to made-up addresses such as @vardenia.local); inside them, a short wait
    // and resend when Mailtrap refuses a second email sent right after the first. skipVerify: no login to
    // the server on every cold start; a wrong login shows on the first send.
    if (settings.smtp) {
      const { host, port, user, pass } = settings.smtp
      return nodemailerAdapter({
        defaultFromAddress: settings.from,
        defaultFromName: settings.fromName,
        skipVerify: true,
        transportOptions: { host, port, secure: port === 465, auth: { user, pass } },
        ...(settings.overrideTo ? { overrideRecipientAddress: settings.overrideTo } : {}),
      }).then((adapter) => withSendCap(withSmtpRetry(adapter), { keepUndeliverable: true }))
    }

    return withSendCap(
      resendAdapter({
        apiKey: settings.apiKey,
        defaultFromAddress: settings.from,
        defaultFromName: settings.fromName,
        ...(settings.overrideTo ? { overrideRecipientAddress: settings.overrideTo } : {}),
      }),
    )
  })(),

  /**
   * Fail at boot rather than at the first scan.
   *
   * The QR redirect and the scan report both run raw SQL through internals that
   * Payload does not treat as public API. If an upgrade moves them, the useful
   * moment to find out is now, on a machine with a developer in front of it, not
   * three weeks later when an advertiser asks why their number stopped moving.
   *
   * Email is the opposite case and only warns - see lib/email. Logged on every
   * boot rather than once, so it turns up in whichever deploy's logs somebody
   * happens to be reading.
   */
  onInit: async (payload) => {
    assertDatabaseInternals(payload)

    const warning = emailWarning()
    if (warning) payload.logger.warn(warning)
  },

  /**
   * Content localization over all ten UI locales, matching the switcher.
   *
   * The `payload._locales` enum in the database carries the same ten values (see
   * the locale-expansion migration); widening it was a deliberate step, not a
   * side effect. Most fields are only written in English and Arabic today, and
   * `fallback: true` falls every other locale back to English (the default), so
   * an untranslated listing renders in English rather than blank. Names and
   * addresses are proper nouns and are left in English on purpose; taglines and
   * descriptions are the fields meant to carry translations.
   */
  localization: {
    locales: LOCALES.map((code) => ({ code, label: LOCALE_META[code].label })),
    defaultLocale: DEFAULT_LOCALE,
    fallback: true,
  },

  editor: lexicalEditor(),

  db: postgresAdapter({
    /**
     * Connection pool, tuned for a pooled Supabase database on the far end of an
     * international link.
     *
     * The defaults left us maximally exposed to two things, and both showed up
     * as the same symptom: an occasional "Failed query" on an ordinary page
     * navigation, with nothing wrong in the page itself.
     *
     * The observed failure, once the wrapper around it was unpicked, was
     * `timeout exceeded when trying to connect` - a query waiting for a pool
     * slot and not getting one. Not a broken network: contention, amplified by
     * the round trip to Frankfurt. Establishing a connection costs a few hundred
     * milliseconds from here, so anything that throws warm connections away makes
     * the next burst worse.
     *
     * Hence the settings:
     *
     *  - `idleTimeoutMillis` is deliberately long. A first attempt used 30s, on
     *    the theory that expiring our connections before the pooler expires its
     *    own avoids handing out a dead socket. That was the wrong trade here: it
     *    recycled connections mid-browsing-session and every rebuild cost another
     *    half second. Two minutes keeps a session warm while still recycling well
     *    inside pgbouncer's ten-minute idle default.
     *  - `keepAlive` holds the TCP connection open, so a burst of navigation
     *    reuses one socket instead of repeatedly re-establishing - and
     *    re-resolving DNS, which is where an intermittent lookup failure gets in.
     *  - `max` is 10 on a long-lived server. Raising it invites the pooler's own
     *    per-project ceiling, which fails less legibly than waiting does. On a
     *    serverless host it drops to 3, because there the number is per instance
     *    rather than per application - see POOL_MAX above.
     *  - `connectionTimeoutMillis` is the difference between a page that fails
     *    quickly and one that hangs until the reader leaves.
     *
     * None of this makes a genuinely broken link work, and a build rendering
     * every page at once will still contend. It removes the failures that were
     * ours rather than the network's.
     */
    pool: {
      connectionString: process.env.DATABASE_URL,
      // TLS. Without this the connection was plain text across the internet;
      // see lib/db-ssl.
      ssl: databaseSsl(),
      max: POOL_MAX,
      idleTimeoutMillis: 120_000,
      connectionTimeoutMillis: 15_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    },
    // Migrations are explicit in production. Push only ever reaches a local
    // database or the development one named in SEED_ALLOWED_DB, whatever
    // NODE_ENV says: scripts run through tsx leave it unset, and on 9 September
    // 2026 that let a local run push to production and switch row level
    // security off on every table. See mayPushSchema in seed/guard.
    push: mayPushSchema({
      connectionString: process.env.DATABASE_URL,
      allowed: process.env.SEED_ALLOWED_DB,
      nodeEnv: process.env.NODE_ENV,
    }),

    // Keep every Payload table out of `public`.
    //
    // Supabase auto-generates a public REST API (PostgREST) over the `public`
    // schema. Pointed at our tables it would serve the Commercial tab -
    // contract values, tier, sales owner, internal notes - to anyone holding
    // the anon key, which is published in the browser. Disabling that API is
    // the documented fix, but it is a dashboard setting a future teammate can
    // switch back on without understanding why it was off.
    //
    // Living in a non-exposed schema means the leak cannot happen even then.
    // Access control belongs in Payload (see src/access), not in a checkbox.
    //
    // The constant is shared with src/lib/db.ts, which runs raw SQL against this
    // schema and verifies the adapter still reports it. Changing the schema in
    // one place and not the other is the failure that check exists to prevent.
    schemaName: DB_SCHEMA,
  }),

  plugins: useS3
    ? [
        s3Storage({
          collections: {
            media: {
              // Serve images straight from storage rather than proxying every
              // request through this server. Media is public anyway (see the
              // Media collection's `read: anyone`), and a luxury title is mostly
              // large photographs: routing them through Node would put our own
              // server on the critical path for every image on every page.
              disablePayloadAccessControl: true,
              generateFileURL: ({ filename, prefix }) =>
                [publicStorageBase, prefix, filename].filter(Boolean).join('/'),
            },
          },
          bucket: process.env.S3_BUCKET ?? '',
          config: s3Client,
        }),
        /**
         * Receipts, in a bucket of their own that is not public.
         *
         * The media bucket above is public by design, so a receipt there would
         * be one leaked address away from anyone. Here every file is fetched
         * through Payload (no `disablePayloadAccessControl`), which runs the
         * Receipts collection's read rule first: the guest it belongs to and
         * the team, nobody else. Without the bucket set, nothing registers and
         * the collection refuses uploads in production (collections/Receipts).
         */
        ...(receiptsBucket
          ? [
              s3Storage({
                collections: {
                  receipts: true,
                  // Staff-only receipts of the business form's payments, in the
                  // same private bucket under their own prefix.
                  'place-payment-receipts': { prefix: 'place-payment-receipts' },
                },
                bucket: receiptsBucket,
                config: s3Client,
              }),
            ]
          : []),
        /**
         * Magazine PDFs, in a public bucket of their own (collections/Editions).
         *
         * The only collection that uploads straight from the browser to
         * storage: an issue is around 80 MB and Netlify refuses a request body
         * over about 6 MB, so it cannot pass through the server the way a
         * photo does. The browser gets a signed upload address for this one
         * file and the server records it afterwards. Read publicly, as media.
         */
        s3Storage({
          collections: {
            editions: {
              disablePayloadAccessControl: true,
              generateFileURL: ({ filename, prefix }) =>
                [editionsStorageBase, prefix, filename].filter(Boolean).join('/'),
            },
          },
          bucket: editionsBucket(),
          config: s3Client,
          clientUploads: true,
        }),
      ]
    : [],

  secret: process.env.PAYLOAD_SECRET ?? '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  /**
   * How deep a single request may follow relationships.
   *
   * Payload's default ceiling is 10. Nothing here needs more than two: the
   * deepest real query is a listing with its hero image and gallery, which is
   * depth 2. Every level above that multiplies the work a single request can
   * ask for, and `?depth=10` was accepted from anonymous callers.
   *
   * Three rather than two, to leave one level of headroom for a screen that
   * does not exist yet without leaving room for amplification.
   */
  maxDepth: 3,

  /**
   * Off. Nothing used it, and it was an unguarded way to read everything.
   *
   * It was kept "for internal tooling", with `maxComplexity: 1000` to bound how
   * deeply a query could nest. Complexity counts fields, not rows, so it never
   * bounded how many came back - and the page cap in lib/api-limits wraps the
   * REST route only. Measured on dev in September 2026, an anonymous
   *
   *     { allMedia(limit: 100000) { docs { id } } }
   *
   * returned every row, and so did `pagination: false`. Nothing in the web app,
   * the mobile app or the shared packages calls /api/graphql, and the admin
   * panel talks REST, so there was nothing to protect in exchange.
   *
   * With `disable`, Payload's handler answers 404 before building a schema.
   * Turning it back on means putting the same page cap in front of it first.
   */
  graphQL: {
    disable: true,
  },
  // Payload pins its own copy of sharp's types; the runtime object is the same.
  sharp: sharp as unknown as Config['sharp'],

  /**
   * A ceiling on an upload, because Payload ships without one.
   *
   * Left alone, a single file is bounded only by whatever the host happens to
   * allow. Uploading is staff-only, so this is not an attack surface - but
   * "staff-only" is not "never wrong", and a raw camera export or an
   * uncompressed print PDF is an easy thing to pick by accident. Without a
   * limit the failure is the whole function running out of memory, because
   * `useTempFiles` is off and every byte is buffered in RAM.
   *
   * Photos are held to 25 MB, sized against what actually arrives: a hero
   * frame out of Lightroom is a few megabytes, and every image here is
   * re-encoded to WebP afterwards anyway. It is a guard rail, not a quota. That
   * limit now lives on the collections (hooks/limitUploadSize), because this
   * one is the magazine PDFs' 200 MB; see below.
   *
   * # abortOnLimit is the half that matters
   *
   * Payload's default is `false`, which does not refuse an oversized file - it
   * truncates it and marks the result `truncated`. Nothing here reads that
   * flag, so the quiet outcome would be a corrupt half-image stored and served
   * as though it were fine. `true` returns 413 instead, and an editor finds
   * out at the moment they can still do something about it.
   *
   * # This is not the binding limit in production
   *
   * A Netlify function's own request body cap is well below 25 MB, so on
   * production that boundary is hit first and this one mostly protects local
   * and self-hosted runs. It is still worth setting: it is the difference
   * between a readable error and a crash, and it is the only limit that
   * survives a move off Netlify.
   *
   * That is why a full issue PDF does not pass through the server at all: the
   * Magazine PDFs library uploads straight from the browser to its bucket
   * (collections/Editions), and only that upload uses the 200 MB here.
   */
  upload: {
    /*
     * The largest upload of any collection: a magazine PDF (collections/Editions).
     * Payload has one limit for the whole site, and the PDFs' direct-to-storage
     * upload reads this same one, so it is theirs. Every other upload
     * collection holds its own, smaller limit (hooks/limitUploadSize): photos
     * and receipts stay at 25 MB. On Netlify a request through the server is
     * capped near 6 MB before any of this is reached.
     */
    limits: { fileSize: EDITION_MAX_BYTES },
    abortOnLimit: true,
    responseOnLimit: 'That file is larger than 200 MB. Export a smaller version and try again.',
  },

  /**
   * Who may talk to this instance. Built in lib/origins - see the note there on
   * why exact matching makes a trailing slash a real outage.
   *
   * Both lists were previously the single value of NEXT_PUBLIC_SITE_URL, which
   * was right while the only account was a staff login on one hostname. It is
   * not right now: `www` was missing, and `csrf` decides which pages may make a
   * request carrying a customer's or an owner's auth cookie.
   *
   * The `.filter(Boolean)` that used to be here never removed anything - the
   * `??` before it guaranteed a value - which is the kind of guard that reads as
   * protection while doing nothing.
   */
  cors: allowedOrigins(),
  csrf: allowedOrigins(),
})

// Payload's built-in edit locks, staff only (lib/staff-only-locks).
export default built.then(staffOnlyLocks)
