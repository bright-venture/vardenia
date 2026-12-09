import { redact } from './redact'

/**
 * Sentry, the error monitor (25 November 2026), set up the same way for the
 * server, the edge and the browser (sentry.server.config, sentry.edge.config,
 * instrumentation-client).
 *
 * # Off unless configured
 *
 * Nothing is sent without `NEXT_PUBLIC_SENTRY_DSN`, and nothing from a local
 * development server either: only the Netlify builds report, labelled
 * `production` (main) or `staging` (any other branch or preview) by
 * `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, which next.config sets from Netlify's
 * CONTEXT. The DSN is public by design; it only lets a client send events.
 *
 * # What is sent, and what is not
 *
 * The admin's error table (lib/report) stays the record staff read; Sentry is
 * the second copy with stack traces, browsers and grouping. The same cleaner
 * runs on both (lib/redact): connection strings, keys, tokens, passwords and
 * email addresses are replaced before an event leaves. On top of it:
 *
 *  - no IP address, cookies or request headers (`sendDefaultPii: false`, and
 *    removed again here in case an integration adds them);
 *  - no request body or query string;
 *  - no screen recording (no Session Replay).
 *
 * # Performance tracing (1 December 2026)
 *
 * A share of requests is traced, so Sentry's Performance view shows each
 * route's time and what it spent it on (database, storage, email, render),
 * and in the browser each page load and its Web Vitals: 10% on production,
 * every request on staging (`tracesSampleRate`), never locally.
 * `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` (0 to 1) overrides it; it is read at
 * build time, so a new value needs a deploy. A trace is cleaned like an error
 * (`scrubTransaction`): no query string in its name, its request or any span.
 */

export const SENTRY_DSN = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? '').trim()

export const SENTRY_ENVIRONMENT =
  (process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? '').trim() || 'development'

/** True on the Netlify builds that have a DSN; false locally and in tests. */
export function sentryEnabled(
  dsn = SENTRY_DSN,
  environment = SENTRY_ENVIRONMENT,
  nodeEnv = process.env.NODE_ENV,
): boolean {
  return Boolean(dsn) && nodeEnv === 'production' && environment !== 'development'
}

/**
 * The share of requests traced for performance, by build: 10% of production
 * (the free plan's quota), all of staging, none locally. A valid value of
 * NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE between 0 and 1 replaces it.
 */
export function tracesSampleRate(
  environment = SENTRY_ENVIRONMENT,
  raw = process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
): number {
  const value = Number(raw)
  if (raw?.trim() && Number.isFinite(value) && value >= 0 && value <= 1) return value
  if (environment === 'production') return 0.1
  if (environment === 'staging') return 1
  return 0
}

/** The parts of a Sentry event that can carry text worth cleaning. */
interface ScrubbableEvent {
  message?: string
  exception?: { values?: { value?: string }[] }
  breadcrumbs?: { message?: string; data?: Record<string, unknown> }[]
  request?: {
    url?: string
    query_string?: unknown
    cookies?: unknown
    headers?: unknown
    data?: unknown
  }
  user?: unknown
  extra?: Record<string, unknown>
  /** Performance traces only. */
  transaction?: string
  spans?: { description?: string; data?: Record<string, unknown> }[]
  contexts?: { trace?: { data?: Record<string, unknown> } }
}

/**
 * The visit, report and confirm pages carry a signed token as a path segment
 * (/visit/<token>, /report/<token>, /confirm/<token>); the token is a credential
 * for that booking, so it never leaves this site.
 */
function maskPathTokens(text: string): string {
  return text.replace(/\/(visit|report|confirm)\/[^/?#\s]+/g, '/$1/[token]')
}

/** A URL without its query string (a reset or visit token) or path token. */
function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/)
  return maskPathTokens(redact(cut === -1 ? url : url.slice(0, cut)))
}

/**
 * The event as it may leave this site: cleaned text, no personal request data.
 * Changes the event in place and returns it, as Sentry's `beforeSend` expects.
 */
export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.message) event.message = redact(event.message)
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = redact(value.value)
  }
  for (const crumb of event.breadcrumbs ?? []) {
    if (crumb.message) crumb.message = redact(crumb.message)
    // Fetch and navigation breadcrumbs carry URLs; keep the path only.
    for (const key of ['url', 'from', 'to'] as const) {
      const value = crumb.data?.[key]
      if (typeof value === 'string') crumb.data![key] = withoutQuery(value)
    }
  }
  if (event.request) {
    if (event.request.url) event.request.url = withoutQuery(event.request.url)
    delete event.request.query_string
    delete event.request.cookies
    delete event.request.headers
    delete event.request.data
  }
  delete event.user
  if (event.extra) {
    for (const [key, value] of Object.entries(event.extra)) {
      if (typeof value === 'string') event.extra[key] = redact(value)
    }
  }
  return event
}

/** Span attributes that hold a query string on their own. */
const QUERY_KEYS = ['url.query', 'http.query', 'query']
/** Span attributes that hold a whole URL or path. */
const URL_KEYS = ['url', 'url.full', 'http.url', 'http.target', 'url.path', 'http.route']

function scrubSpanData(data: Record<string, unknown> | undefined) {
  if (!data) return
  for (const key of QUERY_KEYS) delete data[key]
  for (const key of URL_KEYS) {
    const value = data[key]
    if (typeof value === 'string') data[key] = withoutQuery(value)
  }
}

/**
 * A performance trace as it may leave this site: the error cleaning, plus no
 * query string in its name or in any span (an outgoing call's description is
 * "GET https://...", and its attributes carry the URL and query apart).
 */
export function scrubTransaction<T extends ScrubbableEvent>(event: T): T {
  scrubEvent(event)
  if (event.transaction) event.transaction = withoutQuery(event.transaction)
  scrubSpanData(event.contexts?.trace?.data)
  for (const span of event.spans ?? []) {
    if (span.description)
      span.description = maskPathTokens(redact(span.description.replace(/[?#]\S*/g, '')))
    scrubSpanData(span.data)
  }
  return event
}

/** The settings every runtime shares. */
export function sentryOptions() {
  return {
    dsn: SENTRY_DSN || undefined,
    environment: SENTRY_ENVIRONMENT,
    enabled: sentryEnabled(),
    sendDefaultPii: false,
    tracesSampleRate: tracesSampleRate(),
    beforeSend: <T extends ScrubbableEvent>(event: T) => scrubEvent(event),
    beforeSendTransaction: <T extends ScrubbableEvent>(event: T) => scrubTransaction(event),
  }
}

/**
 * The origin the browser sends events to, for the Content-Security-Policy's
 * `connect-src` (lib/security-headers). Empty without a valid DSN.
 */
export function sentryIngestOrigin(dsn = SENTRY_DSN): string[] {
  if (!dsn) return []
  try {
    const url = new URL(dsn)
    return url.protocol === 'https:' ? [url.origin] : []
  } catch {
    return []
  }
}
