import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/**
 * The admin Location tab (22 December 2026): no seasonality (nothing reads it;
 * the season of a pool, a historic site or an activity is in its visit
 * details), no weekly hours for a festival (it runs on dates), and the three
 * fields Google fills in sit in a collapsed Advanced group.
 */

type Cond = (data: object, sibling: object) => boolean
type Loose = {
  name?: string
  label?: string
  type?: string
  fields?: Loose[]
  tabs?: { label?: string; fields: Loose[] }[]
  admin?: { condition?: Cond; initCollapsed?: boolean }
}

const all = (fields: Loose[]): Loose[] =>
  fields.flatMap((f) => [
    f,
    ...(f.fields ? all(f.fields) : []),
    ...(f.tabs ? f.tabs.flatMap((tab) => all(tab.fields)) : []),
  ])
const top = Businesses.fields as unknown as Loose[]
const named = (name: string) => all(top).find((f) => f.name === name)
const location = ((top.find((f) => f.type === 'tabs') as Loose).tabs ?? []).find(
  (tab) => tab.label === 'Location',
)!

describe('Location tab', () => {
  it('has no seasonality any more', () => {
    expect(named('seasonality')).toBeUndefined()
  })

  it('shows weekly opening hours to every kind but a festival, unless some are saved', () => {
    const hours = named('openingHours')!.admin!.condition!
    expect(hours({ subcategories: ['festivals'] }, {})).toBe(false)
    for (const kind of ['restaurants', 'hotels', 'nightlife', 'pools', 'guided-tours']) {
      expect(hours({ subcategories: [kind] }, {})).toBe(true)
    }
    expect(hours({ subcategories: [] }, {})).toBe(true)
    const saved = [{ day: 'mon', opens: '09:00', closes: '17:00' }]
    expect(hours({ subcategories: ['festivals'], openingHours: saved }, {})).toBe(true)
  })

  it('keeps the Google-filled fields together in a collapsed Advanced group', () => {
    const group = all(location.fields).find(
      (f) => f.type === 'collapsible' && f.label === 'Advanced',
    )!
    expect(group.admin?.initCollapsed).toBe(true)
    expect((group.fields ?? []).map((f) => f.name)).toEqual(['townAr', 'googlePlaceId', 'location'])
  })
})
