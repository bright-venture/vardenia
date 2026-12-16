import { describe, expect, it } from 'vitest'
import {
  scrubEvent,
  scrubTransaction,
  sentryEnabled,
  sentryIngestOrigin,
  sentryOptions,
  tracesSampleRate,
} from './sentry'
import { publicCsp, adminCsp } from './security-headers'

const DSN = 'https://abc123@o456.ingest.de.sentry.io/789'

describe('sentryEnabled', () => {
  it('reports only from a Netlify build with a DSN', () => {
    expect(sentryEnabled(DSN, 'production', 'production')).toBe(true)
    expect(sentryEnabled(DSN, 'staging', 'production')).toBe(true)
    expect(sentryEnabled('', 'production', 'production')).toBe(false)
    expect(sentryEnabled(DSN, 'development', 'production')).toBe(false)
    expect(sentryEnabled(DSN, 'production', 'development')).toBe(false)
  })
})

describe('tracesSampleRate', () => {
  it('traces 10% of production, all of staging, nothing locally', () => {
    expect(tracesSampleRate('production', undefined)).toBe(0.1)
    expect(tracesSampleRate('staging', undefined)).toBe(1)
    expect(tracesSampleRate('development', undefined)).toBe(0)
  })

  it('takes a valid override between 0 and 1, and ignores anything else', () => {
    expect(tracesSampleRate('production', '0.25')).toBe(0.25)
    expect(tracesSampleRate('production', '0')).toBe(0)
    expect(tracesSampleRate('staging', '1')).toBe(1)
    for (const bad of ['', '  ', 'abc', '-0.1', '1.5', 'NaN']) {
      expect([bad, tracesSampleRate('production', bad)]).toEqual([bad, 0.1])
    }
  })

  it('is wired into the options with a trace cleaner', () => {
    const options = sentryOptions()
    expect(typeof options.tracesSampleRate).toBe('number')
    expect(options.beforeSendTransaction).toBeTypeOf('function')
  })
})

describe('scrubTransaction', () => {
  it('drops query strings from the name, the request and every span', () => {
    const event = scrubTransaction({
      transaction: '/booking/receipt?token=abc123',
      request: {
        url: 'https://vardenia.com/visit/1.tok?x=1',
        query_string: 'x=1',
        headers: { a: 'b' },
      },
      contexts: {
        trace: { data: { 'url.full': 'https://vardenia.com/a?t=1', 'url.query': 't=1' } },
      },
      spans: [
        {
          description: 'GET https://storage.example/editions/a.pdf?X-Amz-Signature=secret',
          data: {
            'http.url': 'https://storage.example/editions/a.pdf?X-Amz-Signature=secret',
            'http.query': 'X-Amz-Signature=secret',
            'db.system': 'postgresql',
          },
        },
        { description: 'select 1' },
      ],
    })
    expect(event.transaction).toBe('/booking/receipt')
    expect(event.request?.url).toBe('https://vardenia.com/visit/[token]')
    expect(event.request?.query_string).toBeUndefined()
    expect(event.request?.headers).toBeUndefined()
    expect(event.contexts?.trace?.data).toEqual({ 'url.full': 'https://vardenia.com/a' })
    expect(event.spans?.[0]?.description).toBe('GET https://storage.example/editions/a.pdf')
    expect(event.spans?.[0]?.data).toEqual({
      'http.url': 'https://storage.example/editions/a.pdf',
      'db.system': 'postgresql',
    })
    expect(event.spans?.[1]?.description).toBe('select 1')
    expect(JSON.stringify(event)).not.toContain('secret')
  })
})

describe('path tokens', () => {
  it.each(['visit', 'report', 'confirm'])('hides the token in /%s/<token>', (page) => {
    const event = scrubTransaction({
      transaction: `/fr/${page}/12.3450.1700000000000.abcDEF_-xyz?x=1`,
      request: { url: `https://vardenia.com/${page}/12.3450.1700000000000.abcDEF_-xyz` },
      spans: [{ description: `GET https://vardenia.com/${page}/12.99.1.sig?x=1` }],
    })
    expect(event.transaction).toBe(`/fr/${page}/[token]`)
    expect(event.request?.url).toBe(`https://vardenia.com/${page}/[token]`)
    expect(event.spans?.[0]?.description).toBe(`GET https://vardenia.com/${page}/[token]`)
  })

  it('leaves other paths alone, and scrubs breadcrumb urls too', () => {
    const event = scrubEvent({
      breadcrumbs: [{ data: { url: '/confirm/1.2.3.sig', to: '/directory/em-sherif' } }],
    })
    expect(event.breadcrumbs?.[0]?.data).toEqual({
      url: '/confirm/[token]',
      to: '/directory/em-sherif',
    })
  })
})

describe('scrubEvent', () => {
  it('cleans secrets and emails and drops personal request data', () => {
    const event = scrubEvent({
      message: 'Login failed for maya@example.com',
      exception: { values: [{ value: 'connect postgres://user:pw@db.host/prod failed' }] },
      breadcrumbs: [
        { message: 'token=abcdefghijk', data: { url: '/account/reset?token=secret123' } },
      ],
      request: {
        url: 'https://vardenia.com/visit?token=abc',
        query_string: 'token=abc',
        cookies: { session: 'x' },
        headers: { cookie: 'x' },
        data: { password: 'x' },
      },
      user: { ip_address: '1.2.3.4' },
      extra: { note: 'sent to rita@example.com' },
    })

    expect(event.message).toBe('Login failed for [email]')
    expect(event.exception!.values![0]!.value).toContain('postgres://[redacted]')
    expect(event.breadcrumbs![0]!.message).toContain('[redacted]')
    expect(event.breadcrumbs![0]!.data!.url).toBe('/account/reset')
    expect(event.request).toEqual({ url: 'https://vardenia.com/visit' })
    expect(event.user).toBeUndefined()
    expect(event.extra!.note).toBe('sent to [email]')
  })
})

describe('the security policy and Sentry', () => {
  it('lets the browser send to Sentry only when a DSN is set', () => {
    expect(sentryIngestOrigin(DSN)).toEqual(['https://o456.ingest.de.sentry.io'])
    expect(sentryIngestOrigin('')).toEqual([])
    expect(sentryIngestOrigin('not a url')).toEqual([])

    expect(publicCsp(undefined, true, undefined, DSN)).toContain('https://o456.ingest.de.sentry.io')
    expect(publicCsp(undefined, true, undefined, '')).not.toContain('sentry.io')
    expect(adminCsp({ NEXT_PUBLIC_SENTRY_DSN: DSN })).toContain('https://o456.ingest.de.sentry.io')
  })
})

/** Security audit, 16 December 2026. */
describe('scrubEvent and tokens', () => {
  it('masks a visit token in extra, where reportError puts the request path', () => {
    const event = scrubEvent({ extra: { path: '/en/visit/123.AbCdEfGhIjKlMnOpQrStUvWx' } })
    expect(event.extra!.path).toBe('/en/visit/[token]')
  })

  it('drops the raw arguments of a console breadcrumb', () => {
    const event = scrubEvent({
      breadcrumbs: [
        { category: 'console', message: 'hello', data: { arguments: ['guest@example.com'] } },
        { category: 'fetch', data: { url: '/api/x?token=secret' } },
      ],
    })
    expect(event.breadcrumbs![0]!.data).toBeUndefined()
    expect(event.breadcrumbs![1]!.data!.url).toBe('/api/x')
  })
})
