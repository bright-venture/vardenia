/**
 * What the warm-cache plugin opens (index.js). Kept apart because Netlify
 * reads every export of a plugin's main file as a build event, and refuses
 * any other name ("Invalid event 'warmOrigins'", 16 December 2026).
 */

const LOCALES = ['en', 'ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur']
const SECTIONS = ['/stay', '/eat-and-drink', '/experiences', '/directory', '/magazine']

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
