import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'
import config from '../payload.config'
import { notFound } from 'next/navigation'
import { SECTIONS, isAdminOnlyCategory } from '@vardenia/core'
import { retrySoon } from './retry-soon'
import { cleanHiddenPages, type HideablePage } from './hideable-pages'

export { cleanHiddenPages, isHrefHidden, withoutHidden } from './hideable-pages'
export type { HideablePage } from './hideable-pages'

/**
 * Standing pages an admin has hidden from the Settings page (globals/Settings,
 * Pages tab).
 *
 * Added on 9 November 2026 so a page that is not ready (Advertise, with its
 * open lines, was the first; it was removed on 25 November 2026) can be taken
 * off the site without a deploy. A hidden page
 * answers "not found", and every link to it goes: the header menu, the footer,
 * the sitemap and the buttons at the foot of the other standing pages. Since 11
 * November 2026 the magazine's pages, the six sections and the directory can
 * be hidden too (lib/hideable-pages); the legal pages always stay up.
 *
 * Kept for a day and tagged, so the menu on every page does not cost a
 * database read. Saving the setting clears the tag and rebuilds the pages
 * (globals/Settings), so a change shows on the next view rather than a
 * day later. A day since 24 December 2026: every page reads this, and a page is
 * kept only as long as its shortest entry, so an hour here held every page to
 * an hour whatever its own `revalidate` said.
 */

export const HIDDEN_PAGES_TAG = 'hidden-pages'

async function read() {
  const payload = await getPayload({ config })
  const settings = (await payload.findGlobal({
    slug: 'settings',
    depth: 0,
    overrideAccess: true,
  })) as { hiddenPages?: unknown; signupsPaused?: boolean }
  return {
    chosen: cleanHiddenPages(settings?.hiddenPages),
    paused: settings?.signupsPaused === true,
  }
}

/**
 * The hidden standing pages. Empty when the setting cannot be read: a database
 * hiccup should not take pages down, and a page shown by mistake is the
 * smaller failure.
 */
export async function siteAvailability() {
  try {
    return await unstable_cache(read, ['site-availability'], {
      revalidate: 86400,
      tags: [HIDDEN_PAGES_TAG],
    })()
  } catch {
    await retrySoon()
    return { chosen: [] as HideablePage[], paused: false }
  }
}

export async function hiddenPages(): Promise<HideablePage[]> {
  return withAdminOnlySections((await siteAvailability()).chosen)
}

/**
 * The sections seen only by the team (core ADMIN_ONLY_CATEGORIES: Other) are
 * always hidden on the public site, whatever the setting says: out of the
 * menus, the home page and the sitemap, and their page answers "not found".
 */
export function withAdminOnlySections(chosen: readonly HideablePage[]): HideablePage[] {
  const forced = SECTIONS.filter((section) => isAdminOnlyCategory(section.category)).map(
    (section) => section.path as HideablePage,
  )
  return [...new Set([...chosen, ...forced])]
}

/**
 * For a page's route: answers "not found" when the admin has hidden it. Read
 * through the same cached list, so it costs no database read per view.
 */
export async function notFoundIfHidden(page: HideablePage) {
  const hidden = await hiddenPages()
  if (hidden.includes(page)) notFound()
  return hidden
}
