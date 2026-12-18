/**
 * Where a sign-in is allowed to send somebody afterwards.
 *
 * `?next=` exists so a reader sent to the sign-in page from somewhere else
 * lands back where they were. It is also, unguarded, the classic way to make a
 * phishing link look like it came from us: the domain in the address bar is
 * genuinely ours right up until the redirect fires, and the reader has just
 * been shown a real sign-in form on a real Vardenia page.
 *
 * # The guard this replaces looked right
 *
 * It was `next.startsWith('/')`, next to a comment saying only paths beginning
 * with a *single* slash were accepted. The comment described the intent
 * correctly and the code did not implement it: `//evil.com` starts with a
 * slash, and a protocol-relative URL is a fully external address.
 *
 * Nothing downstream caught it. next-intl decides a href is local by testing
 * for a protocol - `/^[a-z]+:/i` - which `//evil.com` does not have, so it was
 * passed through as an ordinary path; and on the default locale there is no
 * prefix added that would have defused it. The push left the site.
 *
 * # Why backslashes are refused too
 *
 * Browsers normalise `\` to `/` in the authority position, so `/\evil.com`
 * arrives at the same place as `//evil.com`. Anything checking only for a
 * double slash lets that through.
 *
 * # Why a fallback rather than a rejection
 *
 * Refusing to sign somebody in because a query parameter was wrong punishes the
 * reader for something an attacker did. The session is fine; only the
 * destination is suspect, so the destination is the only thing discarded.
 */

/**
 * The supplied path if it is safe to navigate to, otherwise `fallback`.
 *
 * Safe means: a path on this site. One leading slash, no second slash after
 * it, no backslash or control character anywhere, and it still
 * resolves to this site when read as a URL.
 */
export function safeNextPath(next: string | undefined | null, fallback: string): string {
  if (typeof next !== 'string' || !next) return fallback
  if (!next.startsWith('/')) return fallback

  // Browsers delete tabs and line breaks from a URL before reading it, so
  // `/<tab>/evil.com` becomes `//evil.com` after this check has passed it
  // (security audit, 16 December 2026). A real path never holds a control
  // character or a backslash, so either sends the reader to the fallback. A
  // plain space is left alone: a search such as `?q=hotel beirut` arrives
  // decoded, and browsers encode a space rather than delete it.
  if (/[\u0000-\u001F\u007F\\]/.test(next)) return fallback

  // `//host` is external. Everything else with one leading slash is a path on
  // this site.
  if (next[1] === '/') return fallback

  // Belt and braces: resolve it the way the browser will, and keep it only if
  // it stays on the same site.
  const base = 'https://vardenia.invalid'
  try {
    if (new URL(next, base).origin !== base) return fallback
  } catch {
    return fallback
  }

  return next
}

/** next-intl adds the active locale. Recheck after removing the locale
 * so a malformed prefixed path cannot become external. */
export function loginReturn(next: string | undefined, locale: string) {
  const fallback = '/account'
  const path = safeNextPath(next, fallback)
  const prefix = '/' + locale
  if (!path.startsWith(prefix)) return path
  const rest = path.slice(prefix.length)
  if (!rest || rest.startsWith('?') || rest.startsWith('#')) return '/' + rest
  return rest.startsWith('/') ? safeNextPath(rest, fallback) : path
}
