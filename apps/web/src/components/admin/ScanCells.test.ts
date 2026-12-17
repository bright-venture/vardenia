import { describe, expect, it } from 'vitest'
import { scanListingText } from './ScanCells'

describe('scanListingText', () => {
  it("shows the listing's name for a listing's scan", () => {
    expect(
      scanListingText({ hasListing: true, listingName: 'Kankeh', target: 'business' }),
    ).toEqual({
      text: 'Kankeh',
      muted: false,
    })
  })

  it('says where a code with no listing opens, in grey', () => {
    expect(scanListingText({ hasListing: false, listingName: null, target: 'home' })).toEqual({
      text: 'Home page',
      muted: true,
    })
    expect(
      scanListingText({ hasListing: false, listingName: null, target: 'magazine-places' }).text,
    ).toBe('Magazine places page')
  })

  it('names a deleted listing or a deleted code rather than showing nothing', () => {
    expect(scanListingText({ hasListing: true, listingName: null, target: 'business' }).text).toBe(
      'Deleted listing',
    )
    expect(scanListingText({ hasListing: false, listingName: null, target: undefined }).text).toBe(
      'Code no longer exists',
    )
  })
})
