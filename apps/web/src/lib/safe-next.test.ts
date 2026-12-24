import { describe, expect, it } from 'vitest'
import { loginReturn, safeNextPath } from './safe-next'

/**
 * An open redirect on a sign-in page is worth more to an attacker than one
 * anywhere else on the site, because the page it leaves from is a real sign-in
 * form on a real domain. So the tests that matter here are the refusals.
 */

const FALLBACK = '/account'

describe('safeNextPath refuses', () => {
  /**
   * The one the old guard let through. `startsWith('/')` is true for a
   * protocol-relative URL, which is a fully external address.
   */
  it('a protocol-relative URL', () => {
    expect(safeNextPath('//evil.com', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('//evil.com/account', FALLBACK)).toBe(FALLBACK)
  })

  /** Browsers normalise a backslash in the authority position to a slash. */
  it('a backslash standing in for the second slash', () => {
    expect(safeNextPath('/\\evil.com', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('/\\/evil.com', FALLBACK)).toBe(FALLBACK)
  })

  it('an absolute URL', () => {
    expect(safeNextPath('https://evil.com', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('http://evil.com', FALLBACK)).toBe(FALLBACK)
  })

  it('a scheme that is not navigation at all', () => {
    expect(safeNextPath('javascript:alert(1)', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('data:text/html,<script>', FALLBACK)).toBe(FALLBACK)
  })

  /** A bare host is relative, and resolves against whatever page it is on. */
  it('a relative path', () => {
    expect(safeNextPath('evil.com', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('../admin', FALLBACK)).toBe(FALLBACK)
  })

  it('nothing at all', () => {
    expect(safeNextPath(undefined, FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath(null, FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('', FALLBACK)).toBe(FALLBACK)
  })

  /** Leading whitespace means it does not start with a slash. */
  it('a path hidden behind whitespace', () => {
    expect(safeNextPath(' //evil.com', FALLBACK)).toBe(FALLBACK)
  })
})

describe('safeNextPath refuses what browsers turn into another site', () => {
  /**
   * Security audit, 16 December 2026: browsers delete tabs and line breaks
   * from a URL before reading it, so these passed the old check and then
   * became `//evil.com`.
   */
  it('a tab, line feed or carriage return hiding a second slash', () => {
    for (const next of [
      '/\t/evil.com',
      '/\n/evil.com',
      '/\r/evil.com',
      '/\r\\evil.com',
      '/\t\t/evil.com',
    ]) {
      expect(safeNextPath(next, FALLBACK), JSON.stringify(next)).toBe(FALLBACK)
      expect(new URL(next, 'https://vardenia.com/en/account/login').host).not.toBe('vardenia.com')
    }
  })

  it('any control character or backslash anywhere', () => {
    expect(safeNextPath('/account\u0000', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('/a\\b', FALLBACK)).toBe(FALLBACK)
    expect(safeNextPath('/account\u007F', FALLBACK)).toBe(FALLBACK)
  })
})

describe('safeNextPath allows', () => {
  it('an ordinary path on this site', () => {
    expect(safeNextPath('/account', FALLBACK)).toBe('/account')
    expect(safeNextPath('/directory/beit-el-nessim', FALLBACK)).toBe('/directory/beit-el-nessim')
  })

  it('a path carrying a query and a fragment', () => {
    expect(safeNextPath('/directory?governorate=beirut', FALLBACK)).toBe(
      '/directory?governorate=beirut',
    )
    expect(safeNextPath('/directory#map', FALLBACK)).toBe('/directory#map')
  })

  /** A locale prefix is an ordinary path segment and must survive. */
  it('a locale-prefixed path', () => {
    expect(safeNextPath('/ar/account', FALLBACK)).toBe('/ar/account')
  })

  /**
   * A slash somewhere in the middle is a normal path separator. Only the
   * position right after the first slash decides the host.
   */
  it('a search with a plain space in it', () => {
    expect(safeNextPath('/search?q=hotel beirut', FALLBACK)).toBe('/search?q=hotel beirut')
  })

  it('a deep path', () => {
    expect(safeNextPath('/a/b/c/d', FALLBACK)).toBe('/a/b/c/d')
  })
})

describe('login return through the localized router', () => {
  it.each([
    ['/ar/directory/sama-palace?x=2#book', '/directory/sama-palace?x=2#book'],
    ['/ar?x=2', '/?x=2'],
    ['/ar', '/'],
    ['/articles', '/articles'],
    ['/ar//example.com', '/account'],
    ['/event-staff?role=both&guests=7#request', '/event-staff?role=both&guests=7#request'],
  ])('keeps the local part of %s', (next, want) => expect(loginReturn(next, 'ar')).toBe(want))
})

describe('a partner signing in', () => {
  it('goes to the statement an email linked, else to the dashboard, never off the site', () => {
    expect(loginReturn('/partner/statements/2', 'en', '/partner')).toBe('/partner/statements/2')
    expect(loginReturn(undefined, 'en', '/partner')).toBe('/partner')
    expect(loginReturn('//evil.com', 'en', '/partner')).toBe('/partner')
  })
})
