// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) =>
    ({
      'directory.bookOnline': 'Book online',
      'directory.walkInOnly': 'Walk-in only',
      'directory.openNow': 'Open now',
    })[key] ?? key,
}))
vi.mock('../i18n/routing', () => ({ Link: 'a' }))
vi.mock('./FilterSheet', () => ({ FilterSheet: () => null }))

import { ListingFilters, type FilterState } from './ListingFilters'

const html = async (state: FilterState, base = '/eat-and-drink') =>
  renderToStaticMarkup(await ListingFilters({ base, state, locale: 'en' }))

describe('ListingFilters booking choice', () => {
  it('shows both choices under Restaurants', async () => {
    const out = await html({ amenities: [], subcategory: 'restaurants' })
    expect(out).toContain('Book online')
    expect(out).toContain('Walk-in only')
  })

  it('marks the chosen one and links to clear it', async () => {
    const out = await html({ amenities: [], subcategory: 'restaurants', bookable: 'walk-in' })
    expect(out).toContain('href="/eat-and-drink?filter=restaurants"')
    expect(out).toContain('href="/eat-and-drink?filter=restaurants&amp;book=1"')
  })

  it.each(['cafes', 'hotels', undefined])('shows neither under %s', async (subcategory) => {
    const out = await html({ amenities: [], subcategory })
    expect(out).not.toContain('Book online')
    expect(out).not.toContain('Walk-in only')
  })
})
