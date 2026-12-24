import { unstable_cache } from 'next/cache'

/**
 * Makes the page being built short-lived, for when a read behind it failed.
 *
 * Public pages are saved for a day (24 December 2026). A page built during a
 * database hiccup leaves the failed part out, and would then be served that way
 * all day. Next keeps a page only as long as its shortest cache entry, so
 * reading a one-minute entry has it built again after a minute.
 */
export async function retrySoon(): Promise<void> {
  try {
    await unstable_cache(async () => true, ['retry-soon'], { revalidate: 60 })()
  } catch {
    // Outside a Next request nothing is saved, so there is nothing to shorten.
  }
}
