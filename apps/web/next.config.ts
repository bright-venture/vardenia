import type { NextConfig } from 'next'
import { withPayload } from '@payloadcms/next/withPayload'
import createNextIntlPlugin from 'next-intl/plugin'
import { withSentryConfig } from '@sentry/nextjs/config'
import { config as loadEnv } from 'dotenv'
import { securityHeaders } from './src/lib/security-headers'
import { cdnCacheHeaders } from './src/lib/cdn-cache'
import { filmBase } from './src/lib/film'
import { imageRemotePatterns } from './src/lib/image-hosts'

// Next only reads .env from the app directory, but the canonical one lives at
// the monorepo root so web, seeds, and migrations all share a single file.
loadEnv({ path: '../../.env' })

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

/** "production" on Netlify's main build, "staging" on any other, else "development". */
function sentryEnvironment(): string {
  const explicit = process.env.SENTRY_ENVIRONMENT?.trim()
  if (explicit) return explicit
  const context = process.env.CONTEXT
  if (context === 'production') return 'production'
  if (context === 'branch-deploy' || context === 'deploy-preview') return 'staging'
  return 'development'
}

const nextConfig: NextConfig = {
  reactStrictMode: true,

  /**
   * Sentry stamps the debug IDs itself, not Turbopack (8 December 2026).
   *
   * Turbopack's own debug ID is a hash of the source map, not of the file, so
   * files whose maps match share one ID: a local build had 47 files on one ID.
   * Sentry stores one file per ID, so a live error was matched to the wrong
   * file and its stack trace read as minified code. Off here, Sentry's build
   * step (withSentryConfig below) gives every file its own ID before the
   * upload. Leave it off unless that step stops doing so.
   */
  turbopack: { debugIds: false },

  // Where the home page film is served from: the media bucket, when storage
  // is configured, so its megabytes do not count against the host's bandwidth.
  // See src/lib/film.
  env: {
    NEXT_PUBLIC_FILM_BASE: filmBase(),
    // Which build is reporting to Sentry (lib/sentry): Netlify's CONTEXT is
    // "production" for main and "branch-deploy" or "deploy-preview" otherwise.
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: sentryEnvironment(),
  },

  /**
   * The site's 404 is a global-not-found, and it has to be.
   *
   * There is no root `app/layout.tsx` here on purpose: `(frontend)` and
   * `(payload)` are two separate root layouts, because the public site and
   * Payload's admin panel cannot share a document shell. Next calls that
   * "multiple root layouts", and its consequence is that a plain
   * `app/not-found.tsx` has no single root layout to render inside - the build
   * fails with "not-found.tsx doesn't have a root layout".
   *
   * `global-not-found` is Next's answer to exactly that: one 404 that supplies
   * its own `<html>` and `<body>` and stands outside every layout - which is how
   * src/app/global-not-found.tsx was already written. The flag is still
   * experimental in 15.4, so it is named here rather than assumed.
   *
   * Without both halves - this flag and the `global-not-found` filename - the app
   * does not build. It only appeared to work on an older Next that tolerated a
   * self-contained root `not-found.tsx`; the versions Payload 3.87 supports
   * (>= 15.4.11) do not.
   */
  experimental: {
    globalNotFound: true,
    /*
     * Load a page's code when it is first asked for, not all of it at the start
     * (24 December 2026). By default Next loads every route, about 120 here, as
     * the server starts. On Netlify a server starts many times a day (58 times
     * on 23 December) with a visitor waiting on it, 9 to 14 seconds each time,
     * and about 6 of those went on loading pages nobody had asked for. The cost
     * is a slightly slower first visit to each page on a new server.
     */
    preloadEntriesOnStart: false,
    /*
     * No `inlineCss`. It was on for a few days to save the round trips to the
     * stylesheets, and measured on the live site it cost more than it saved:
     * Next puts the CSS in the page twice, once in the <style> tags and again
     * in the RSC data that rides along for client navigation. Every page grew
     * by about 165 KB of CSS each way - the home page HTML went from 230 KB to
     * 597 KB, 40 KB to 80 KB compressed - and every prefetch carried it too.
     * Lighthouse mobile went from 73 to 70 with the first paint later. Linked
     * stylesheets are cached after the first page; inlined ones never are.
     */
  },

  /**
   * Stop announcing the stack on every response.
   *
   * The live site was returning `x-powered-by: Next.js, Payload`, which tells
   * anyone looking exactly what to look up advisories for and that a Payload
   * admin panel exists to find. It is not a vulnerability and removing it is
   * not a defence - `/admin` is discoverable anyway - but there is no reason to
   * put it in the response.
   */
  poweredByHeader: false,

  /**
   * Separate build directories for dev and production.
   *
   * # The bug this fixes
   *
   * `next dev` and `next build` both wrote to `.next`, and they do not write
   * the same thing. Running a build while a dev server was up left the dev
   * server holding a manifest that pointed at chunks the build had replaced,
   * which surfaces as `Cannot find module './vendor-chunks/<something>.js'` and
   * a page that stops updating until the server is restarted.
   *
   * It looked like a flaky dev server. It was two processes writing to one
   * directory, and it happened every single time a build ran alongside a dev
   * session - which, during any stretch of verification work, is constantly.
   *
   * Keyed off NODE_ENV rather than a flag because Next sets it per command:
   * `dev` is development, `build` and `start` are production. So the two can
   * never collide again without anybody remembering to do anything.
   *
   * # The NETLIFY guard is not paranoia
   *
   * `netlify.toml` publishes `apps/web/.next`, and @netlify/plugin-nextjs reads
   * this config to find the build output. If anything on that side evaluated it
   * without NODE_ENV set to production, this would resolve to `.next-dev`, the
   * plugin would look in a directory the build never wrote, and the deploy
   * would fail or ship an empty site. Netlify sets NETLIFY=true on every build,
   * so naming it here makes the deployed path unconditional.
   *
   * Keep `.next-dev` in the ignore rules alongside `.next`.
   */
  distDir: process.env.NODE_ENV === 'development' && !process.env.NETLIFY ? '.next-dev' : '.next',
  // Workspace packages ship TypeScript source, not build output - one less
  // build step, and the whole monorepo typechecks as a single graph.
  transpilePackages: [
    '@vardenia/core',
    '@vardenia/i18n',
    '@vardenia/tokens',
    '@vardenia/api-client',
  ],
  /*
   * No serverExternalPackages. zod used to be listed, to dodge a webpack dev
   * bug where a vendor chunk was referenced before it was written. Next 16
   * builds with Turbopack, which has no such split - and an external package
   * cannot be loaded by the proxy on Netlify, which runs it as an edge
   * function: the deploy failed bundling it with "Relative import path
   * 'zod-...' not prefixed". The proxy reaches zod through @vardenia/core.
   */
  /**
   * Security headers, including the Content-Security-Policy.
   *
   * The list and the reasoning live in src/lib/security-headers so they can be
   * unit tested. A policy is the kind of thing that is either subtly wrong or
   * silently permissive, and neither shows up in a build.
   *
   * This file is TypeScript rather than .mjs for that reason alone: .mjs cannot
   * import the .ts module, and duplicating a security policy in two places is
   * how the two stop agreeing.
   */
  async headers() {
    // The directory and section pages are also kept by the CDN for a few
    // minutes; see src/lib/cdn-cache.
    return [...securityHeaders(), ...cdnCacheHeaders()]
  },
  images: {
    /**
     * WebP only, because AVIF is what the host actually serves anyway.
     *
     * This list said `['image/avif', 'image/webp']`, and the assumption behind
     * removing it was that AVIF encoding - roughly an order of magnitude more
     * CPU than WebP - was part of the Netlify compute bill. Measured against
     * production instead of assumed: four widths of the same photograph, all
     * requested with `Accept: image/avif,image/webp`, all came back
     * `content-type: image/webp`. Netlify's image optimiser does not produce
     * AVIF for this site, so nothing was ever encoding it.
     *
     * So this saves nothing. It stays because the config should not advertise a
     * format the host will not emit - the next person to read it would draw the
     * same wrong conclusion. This pointed at `minimumCacheTTL` below as the real
     * saving, which turned out to be inert here for the same reason: Netlify
     * serves these images, not Next. The saving lives in netlify.toml.
     */
    formats: ['image/webp'],

    /**
     * A year, against a Next default of sixty seconds.
     *
     * The default means every optimised variant expires a minute after it is
     * made, so the second view of any page re-runs the optimiser on every image
     * on it. For a site whose images almost never change, that is a function
     * invocation per image per minute of traffic, forever.
     *
     * A year is safe for uploads specifically because their URLs are immutable:
     * hooks/unguessableFilename gives every file 96 bits of randomness in its
     * name, so replacing an image produces a new URL rather than new bytes at
     * the old one.
     *
     * # It does nothing in production, and this used to claim otherwise
     *
     * `@netlify/plugin-nextjs` rewrites `/_next/image` onto Netlify's own Image
     * CDN, which applies its own policy and never reads this value. Measured on
     * the live site, months after this was set:
     *
     *   /_next/image    Cache-Control: max-age=14400      (4 hours)
     *   /_next/static   Cache-Control: max-age=31536000, immutable
     *
     * The `netlify-vary` header on those responses is what gives it away. So
     * the "real saving" claimed above was never collected, and the note that
     * said so has been corrected rather than deleted - believing a setting is
     * working is worse than knowing it is not.
     *
     * The header that actually applies is in netlify.toml. This stays because
     * it is still correct for `next start`, for local development and for any
     * host that does not replace the optimiser.
     */
    minimumCacheTTL: 60 * 60 * 24 * 365,
    /*
     * Next 16 accepts only quality 75 unless told otherwise, and quietly rounds
     * anything else to it. The hero photographs ask for less (70 for the photo
     * tour, 60 for the film poster) to keep the first screen light.
     */
    qualities: [60, 70, 75],

    // next/image refuses any host not listed here: only our own Supabase
    // project's public files (lib/image-hosts, security audit 16 December 2026).
    remotePatterns: imageRemotePatterns(),
  },
}

/**
 * Sentry's build step (lib/sentry). With SENTRY_AUTH_TOKEN, SENTRY_ORG and
 * SENTRY_PROJECT set on Netlify it uploads the source maps, so an error points
 * at the real line, then deletes them from the build so they are never served.
 * Without the token it uploads nothing and the build is otherwise unchanged.
 */
const sentryUpload = Boolean(process.env.SENTRY_AUTH_TOKEN)

export default withSentryConfig(withPayload(withNextIntl(nextConfig)), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  // Lighter browser code (16 December 2026, Lighthouse: the main script ran
  // for a second on a phone). The SDK's own debug logging is dropped, and so
  // is the Session Replay code, which lib/sentry never turns on. Tracing stays:
  // lib/sentry samples it.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
  sourcemaps: {
    disable: !sentryUpload,
    deleteSourcemapsAfterUpload: true,
  },
})
