import { describe, expect, it } from 'vitest'
import { GOVERNORATES } from '@vardenia/core/regions'
import { issueRegions, OTHER_REGION, placeCard } from './issue-places'
import type { ListingSummary } from './listings'

const place = (id: number, governorate: string | null, more = {}) =>
  ({ id, slug: `p${id}`, name: `P${id}`, governorate, ...more }) as unknown as ListingSummary

describe('the places of an issue', () => {
  it('groups them in the magazine order and loses none', () => {
    const [first, second] = GOVERNORATES
    const regions = issueRegions('beirut-2026', [
      place(1, second!.slug),
      place(2, null),
      place(3, first!.slug),
      place(4, 'nowhere'),
    ])
    expect(regions.map((region) => region.slug)).toEqual([first!.slug, second!.slug, OTHER_REGION])
    expect(regions.flatMap((region) => region.listings.map((l) => l.id)).sort()).toEqual([
      1, 2, 3, 4,
    ])
  })
  it('sends a card its photo and nothing private', () => {
    const card = placeCard(
      place(1, null, {
        booking: { enabled: true },
        tier: 'gold',
        heroImage: {
          url: '/o.webp',
          alt: 'Bay',
          sizes: { portrait: { url: '/p.webp', width: 900, height: 1200 } },
        },
      }),
    )
    expect(card.heroImage).toEqual({ url: '/p.webp', alt: 'Bay', width: 900, height: 1200 })
    expect(card).not.toHaveProperty('booking')
    expect(card).not.toHaveProperty('tier')
  })
})
