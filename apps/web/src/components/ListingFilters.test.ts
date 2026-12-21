import { WEBSITE_REGIONS } from '@vardenia/core'
import { describe, expect, it } from 'vitest'
import {
  filterHref,
  parseFilterState,
  inlineRegions,
  sheetAmenities,
  type FilterState,
} from './ListingFilters'

/**
 * Every filtered view is a URL, so this builder is what makes them shareable,
 * indexable and cacheable. Two things have to hold:
 *
 * - the same view always produces the same string, or one page becomes several
 *   to a search engine and several entries in the cache;
 * - changing one facet never silently corrupts another.
 */

const base = '/stay'
const empty: FilterState = { amenities: [] }

const state = (over: Partial<FilterState> = {}): FilterState => ({ ...empty, ...over })

describe('filterHref', () => {
  it('returns the bare path when nothing is filtered', () => {
    expect(filterHref(base, empty, {})).toBe('/stay')
  })

  it('adds one facet', () => {
    expect(filterHref(base, empty, { subcategory: 'boutique-hotels' })).toBe(
      '/stay?filter=boutique-hotels',
    )
  })

  it('keeps the facets already chosen', () => {
    const current = state({ subcategory: 'boutique-hotels' })
    expect(filterHref(base, current, { governorate: 'matn' })).toBe(
      '/stay?filter=boutique-hotels&where=matn',
    )
  })

  it('removes a facet when it is cleared', () => {
    const current = state({ subcategory: 'boutique-hotels', governorate: 'beirut' })
    expect(filterHref(base, current, { subcategory: undefined })).toBe('/stay?where=beirut')
  })

  /**
   * A city belongs to one governorate. Carrying it across to another gives a
   * pair that can never match, on a page that looks deliberately filtered - the
   * reader sees an empty section and no reason for it.
   */
  it('drops the city when the governorate changes', () => {
    const current = state({ governorate: 'keserwan', city: 'jounieh' })
    expect(filterHref(base, current, { governorate: 'beirut' })).toBe('/stay?where=beirut')
  })

  it('keeps the city when the governorate is unchanged', () => {
    const current = state({ governorate: 'keserwan', city: 'jounieh' })
    expect(filterHref(base, current, { amenities: ['pool'] })).toBe(
      '/stay?where=keserwan&city=jounieh&has=pool',
    )
  })

  it('carries several amenities, sorted', () => {
    expect(filterHref(base, empty, { amenities: ['pool', 'accessible'] })).toBe(
      '/stay?has=accessible,pool',
    )
  })

  /**
   * The same set in a different order has to produce the same URL. Otherwise
   * ticking pool then spa and ticking spa then pool are two different pages with
   * identical content, and two cache entries for one result.
   */
  it('produces one URL per view, whatever order the facets were chosen in', () => {
    const a = filterHref(base, state({ amenities: ['spa', 'pool'] }), {})
    const b = filterHref(base, state({ amenities: ['pool', 'spa'] }), {})
    expect(a).toBe(b)
  })

  it('always orders the parameters the same way', () => {
    const full = state({
      subcategory: 'boutique-hotels',
      governorate: 'keserwan',
      city: 'jounieh',
      amenities: ['pool'],
    })

    expect(filterHref(base, full, {})).toBe(
      '/stay?filter=boutique-hotels&where=keserwan&city=jounieh&has=pool',
    )
  })

  it('adds open now as a flag, last in the order', () => {
    expect(filterHref(base, empty, { openNow: true })).toBe('/stay?open=1')
    const full = state({ governorate: 'beirut', amenities: ['pool'], openNow: true })
    expect(filterHref(base, full, {})).toBe('/stay?where=beirut&has=pool&open=1')
  })

  it('toggles open now off by flipping the flag', () => {
    const current = state({ openNow: true })
    expect(filterHref(base, current, { openNow: false })).toBe('/stay')
  })

  it('clears back to the bare path when every facet goes', () => {
    const full = state({ subcategory: 'x', governorate: 'y', amenities: ['pool'] })
    expect(
      filterHref(base, full, {
        subcategory: undefined,
        governorate: undefined,
        amenities: [],
      }),
    ).toBe('/stay')
  })

  it('works for any section', () => {
    expect(filterHref('/weddings', empty, { subcategory: 'photographers' })).toBe(
      '/weddings?filter=photographers',
    )
  })
})

/**
 * The directory is every category at once, so it passes no subcategories. What
 * matters is that the other four facets behave identically to a section page -
 * one parser, one builder, two pages.
 */
describe('parseFilterState', () => {
  const children = [{ slug: 'boutique-hotels' }, { slug: 'private-villas' }]

  it('keeps what it recognises', () => {
    expect(
      parseFilterState(
        {
          filter: 'boutique-hotels',
          where: 'keserwan-jbeil',
          city: 'jounieh',
          price: '3',
          has: 'pool,wifi',
        },
        children,
      ),
    ).toEqual({
      subcategory: 'boutique-hotels',
      governorate: 'keserwan-jbeil',
      city: 'jounieh',
      amenities: ['pool', 'wifi'],
      openNow: false,
      trip: null,
    })
  })

  it('drops a subcategory belonging to another section', () => {
    expect(parseFilterState({ filter: 'photographers' }, children).subcategory).toBeUndefined()
  })

  /** Towns are Google's (18 December 2026): any well-formed town slug is read. */
  it('keeps a Google town, and drops a malformed one', () => {
    const state = parseFilterState({ where: 'mount-lebanon', city: 'jal-el-dib' }, children)
    expect(state.city).toBe('jal-el-dib')
    expect(parseFilterState({ where: 'beirut', city: 'Bad Town!' }, children).city).toBeUndefined()
  })

  /** Old links named the magazine's regions; they open the website region. */
  it('reads an old magazine region as its website region', () => {
    expect(parseFilterState({ where: 'matn' }, children).governorate).toBe('mount-lebanon')
    expect(parseFilterState({ where: 'chouf' }, children).governorate).toBe('mount-lebanon')
    expect(parseFilterState({ where: 'keserwan' }, children).governorate).toBe('keserwan-jbeil')
    expect(parseFilterState({ where: 'nabatieh' }, children).governorate).toBe('nabatieh')
  })

  it('reads an old ?district= link as the city, and writes it back as ?city=', () => {
    const state = parseFilterState({ where: 'keserwan', district: 'jounieh' }, children)
    expect(state.city).toBe('jounieh')
    expect(filterHref('/stay', state, {})).toContain('city=jounieh')
    expect(filterHref('/stay', state, {})).not.toContain('district')
  })

  it('drops a city when no governorate was chosen', () => {
    expect(parseFilterState({ city: 'jounieh' }, children).city).toBeUndefined()
  })

  it('drops junk rather than querying it', () => {
    const state = parseFilterState(
      { where: 'atlantis', price: '99', has: 'nonsense,pool' },
      children,
    )
    expect(state.governorate).toBeUndefined()
    // An old price link is ignored: listings show no prices.
    expect(filterHref('/stay', state, {})).not.toContain('price')
    expect(state.amenities).toEqual(['pool'])
  })

  it('sorts amenities so one view has one URL', () => {
    expect(parseFilterState({ has: 'wifi,pool' }, children).amenities).toEqual(['pool', 'wifi'])
  })

  it('has no subcategory when none are offered, as on the directory', () => {
    expect(parseFilterState({ filter: 'boutique-hotels' }, []).subcategory).toBeUndefined()
  })

  it('reads an empty query string as no filters', () => {
    expect(parseFilterState({}, children)).toEqual({
      subcategory: undefined,
      governorate: undefined,
      city: undefined,
      priceRange: undefined,
      amenities: [],
      openNow: false,
      trip: null,
    })
  })

  it('reads the open-now flag only from the exact value', () => {
    expect(parseFilterState({ open: '1' }, children).openNow).toBe(true)
    for (const open of ['0', 'true', 'yes', '', undefined]) {
      expect(parseFilterState({ open }, children).openNow).toBe(false)
    }
  })
})

describe('compact region row', () => {
  it('keeps a selected zero-count region visible beyond the five-chip cap', () => {
    const selected = WEBSITE_REGIONS[WEBSITE_REGIONS.length - 1]!
    const counts = Object.fromEntries(
      WEBSITE_REGIONS.map((region) => [region.slug, region === selected ? 0 : 10]),
    )
    const shown = inlineRegions(counts, selected.slug)
    expect(shown).toHaveLength(5)
    expect(shown).toContain(selected)
    expect(shown).toEqual(WEBSITE_REGIONS.filter((region) => shown.includes(region)))
  })
  it('hides empty unselected regions and preserves the no-count fallback', () => {
    expect(inlineRegions({})).toEqual([])
    expect(inlineRegions(undefined)).toEqual(WEBSITE_REGIONS)
  })
})

describe('bookable choice (restaurants only)', () => {
  const kids = [{ slug: 'restaurants' }, { slug: 'cafes' }]

  it('round-trips both values', () => {
    expect(
      filterHref('/eat-and-drink', state({ subcategory: 'restaurants' }), { bookable: 'book' }),
    ).toBe('/eat-and-drink?filter=restaurants&book=1')
    expect(
      filterHref('/eat-and-drink', state({ subcategory: 'restaurants' }), { bookable: 'walk-in' }),
    ).toBe('/eat-and-drink?filter=restaurants&book=walk-in')
    expect(parseFilterState({ filter: 'restaurants', book: 'walk-in' }, kids).bookable).toBe(
      'walk-in',
    )
    expect(parseFilterState({ filter: 'restaurants', book: 'book' }, kids).bookable).toBe('book')
  })

  it('still reads the legacy ?book=1 and ?bookable=book as book', () => {
    expect(parseFilterState({ filter: 'restaurants', book: '1' }, kids).bookable).toBe('book')
    expect(parseFilterState({ book: '1' }, kids).bookable).toBe('book')
    expect(parseFilterState({ bookable: 'book' }, kids).bookable).toBe('book')
    expect(parseFilterState({ bookable: '1' }, kids).bookable).toBe('book')
  })

  it('ignores walk-in outside Restaurants', () => {
    expect(parseFilterState({ filter: 'cafes', book: 'walk-in' }, kids).bookable).toBeUndefined()
    expect(parseFilterState({ book: 'walk-in' }, kids).bookable).toBeUndefined()
    expect(parseFilterState({ book: 'junk' }, kids).bookable).toBeUndefined()
  })

  it('drops walk-in when the kind of place changes away from restaurants', () => {
    const current = state({ subcategory: 'restaurants', bookable: 'walk-in' })
    expect(filterHref('/eat-and-drink', current, { subcategory: 'cafes' })).toBe(
      '/eat-and-drink?filter=cafes',
    )
    expect(filterHref('/eat-and-drink', current, { subcategory: undefined })).toBe('/eat-and-drink')
  })
})

describe('sheetAmenities', () => {
  const slugs = (list: { slug: string }[]) => list.map((a) => a.slug)

  it("offers the section's features, accessible first", () => {
    const experiences = slugs(
      sheetAmenities(['historic-sites', 'guided-tours', 'festivals', 'activities'], undefined),
    )
    expect(experiences[0]).toBe('accessible')
    expect(experiences).not.toContain('wifi')
    expect(experiences).not.toContain('halal')
    expect(experiences).toContain('equipment-provided')
  })

  it('narrows to the chosen kind of place', () => {
    const historic = slugs(sheetAmenities(['historic-sites', 'festivals'], 'historic-sites'))
    const festivals = slugs(sheetAmenities(['historic-sites', 'festivals'], 'festivals'))
    expect(festivals).toContain('alcohol')
    expect(historic).not.toContain('alcohol')
  })

  it('keeps an applied feature so it can be turned off', () => {
    expect(slugs(sheetAmenities(['services'], undefined, ['pool']))).toContain('pool')
    expect(slugs(sheetAmenities(['services'], undefined))).not.toContain('pool')
  })

  it('offers the shared sixteen on the whole directory', () => {
    expect(sheetAmenities([], undefined)).toHaveLength(16)
  })
})
