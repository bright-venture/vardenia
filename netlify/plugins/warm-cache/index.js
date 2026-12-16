/**
 * Opens the main pages once right after a deploy goes live (16 December 2026).
 *
 * Each deploy starts with an empty page cache and a cold server function, so
 * the first reader of each page waited for it to be built: 8.4 seconds for the
 * home page in the Lighthouse run Netlify makes after the deploy. This plugin
 * is that first reader instead. It runs in `onSuccess`, once the deploy is
 * live, asks for the home page in every language and the main section pages in
 * English and Arabic, and never fails the build: a page that is slow or
 * missing is only logged.
 *
 * It asks both addresses of the deploy (its own permalink, which Lighthouse
 * tests, and the branch or production address readers use), because the saved
 * copy is kept per address.
 */

const LOCALES = ['en', 'ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur']
const SECTIONS = ['/stay', '/eat-and-drink', '/experiences', '/directory', '/magazine']
const TIMEOUT_MS = 30_000
const AT_ONCE = 4

/** The paths to open: every language's home page, then the sections in en and ar. */
export function warmPaths() {
  const homes = LOCALES.map((locale) => (locale === 'en' ? '/' : `/${locale}`))
  const sections = ['en', 'ar'].flatMap((locale) =>
    SECTIONS.map((path) => (locale === 'en' ? path : `/${locale}${path}`)),
  )
  return [...homes, ...sections]
}

/** The deploy's addresses, without duplicates or blanks. */
export function warmOrigins(env) {
  const found = [
    env.DEPLOY_URL,
    env.DEPLOY_PRIME_URL,
    env.CONTEXT === 'production' ? env.URL : null,
  ]
  return [
    ...new Set(found.filter((value) => typeof value === 'string' && value.startsWith('http'))),
  ]
}

async function open(url) {
  const started = Date.now()
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'vardenia-warm-cache' },
    })
    await response.arrayBuffer()
    return `${response.status} ${Date.now() - started} ms ${url}`
  } catch (error) {
    return `failed after ${Date.now() - started} ms ${url}: ${error?.message ?? error}`
  }
}

export const onSuccess = async () => {
  const origins = warmOrigins(process.env)
  if (origins.length === 0) {
    console.log('warm-cache: no deploy address, nothing to open')
    return
  }
  const urls = origins.flatMap((origin) => warmPaths().map((path) => origin + path))
  const queue = [...urls]
  const lines = []
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length > 0) lines.push(await open(queue.shift()))
    }),
  )
  console.log(`warm-cache: opened ${urls.length} pages\n${lines.join('\n')}`)
}
