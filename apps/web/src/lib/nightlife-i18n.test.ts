import { describe, expect, it } from 'vitest'
import { EVENT_TYPES } from '@vardenia/core'
import { LOCALES } from '@vardenia/i18n'
import { getMessages } from '@vardenia/i18n/messages'

/** The nightlife booking form's messages: every locale has the same keys, all filled. */
type Tree = Record<string, unknown>
const tree = (locale: (typeof LOCALES)[number]) =>
  (getMessages(locale) as unknown as Tree).nightlife as Tree
const paths = (t: Tree, prefix = ''): string[] =>
  Object.entries(t).flatMap(([k, v]) =>
    v && typeof v === 'object' ? paths(v as Tree, `${prefix}${k}.`) : [`${prefix}${k}`],
  )

describe('nightlife messages', () => {
  const english = paths(tree('en')).sort()

  it('names every event type', () => {
    const types = tree('en').eventType as Record<string, string>
    for (const type of EVENT_TYPES) expect(types[type], type).toBeTruthy()
  })

  it.each(LOCALES)('%s has the same keys as English, all filled', (locale) => {
    expect(paths(tree(locale)).sort()).toEqual(english)
    const flat = paths(tree(locale)).map((p) =>
      p.split('.').reduce<unknown>((o, k) => (o as Tree)[k], tree(locale)),
    )
    for (const value of flat) expect(value).not.toBe('')
  })

  it('keeps the placeholders the form fills in, in every locale', () => {
    for (const locale of LOCALES) {
      const t = tree(locale) as Record<string, string>
      expect(t.stepOf).toContain('{n}')
      expect(t.stepOf).toContain('{total}')
      expect(t.seats).toContain('{min}')
      expect(t.seats).toContain('{max}')
      expect(t.pricePerTable).toContain('{price}')
      expect(t.pricePerGuest).toContain('{price}')
      expect(t.minAge).toContain('{age}')
      expect(t.dressCode).toContain('{code}')
      expect(t.holdFor).toContain('{minutes}')
      expect(t.eventBanner).toContain('{name}')
    }
  })
})
