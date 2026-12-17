import review from './directory-review.json'

/** The preview fixtures carry an explicit QA label and a numbered run suffix in the slug. */
export function isReviewListing(listing: { name?: string | null; slug?: string | null }): boolean {
  return /^QA\s/.test(listing.name ?? '') && /^qa-.+-\d+$/.test(listing.slug ?? '')
}

// Public listings explicitly marked as fictional in the magazine import.
// Match exact QR slugs across languages. The staff-only isSample field is
// unavailable to the public page and sitemap, and translations can omit the notice.
export const directoryDemos = [
  'bayn-el-ghaym',
  'bayt-el-daw',
  'dafa-el-may',
  'darb-w-hawa',
  'daw-shabek',
  'daw-w-nagham',
  'dawrak-jeye',
  'faw2-el-mawj',
  'fenjen-3al-tari2',
  'fenjen-w-7ajar',
  'fos7et-nhar',
  'gharbet-dafa',
  'gharbet-may',
  'khatt-el-ofo2-keserwan',
  'khatt-w-lawn',
  'khayt-shams',
  'layle-3a-rawa2',
  'marsa-el-khayal',
  'mel7-w-shams',
  'min-el-tin',
  'nhar-azra2',
  'raghwet-sobo7',
  'rashfet-rawa2',
  'rawa2-el-may',
  'sama-w-may',
  'shebek-hawa',
  'sob7iyet-ward',
  'ta7t-el-2anater',
  'ta7t-el-azra2',
  'ta7t-el-nakhl',
  'tawlet-el-ref2a',
  'zawe-defye',
]

// Keep review pages accessible from the directory and printed QR links.
const magazineDemos = new Set([...directoryDemos, ...review])

/** Printed demo pages must keep resolving for QR scans, even when the display name is translated. */
export function isPreviewBusiness(listing: {
  name?: string | null
  slug?: string | null
}): boolean {
  return magazineDemos.has(listing.slug ?? '') || isReviewListing(listing)
}
