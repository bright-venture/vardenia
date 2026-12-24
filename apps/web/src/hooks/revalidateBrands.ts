import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'
import { clearListingsCache } from './revalidateListings'

/**
 * A brand's name shows on its card, in the search and beside its branches, all
 * kept under the `businesses` tag. Renaming one used to wait for the hourly
 * rebuild; pages are kept a day since 24 December 2026, so it clears them.
 */
export const revalidateBrandsAfterChange: CollectionAfterChangeHook = async ({ doc }) => {
  await clearListingsCache()
  return doc
}

export const revalidateBrandsAfterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
  await clearListingsCache()
  return doc
}
