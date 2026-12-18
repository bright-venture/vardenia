import { describe, expect, it } from 'vitest'
import { venueRequestContent } from './booking-email'

/**
 * The venue's email for a nightlife request (18 December 2026) also lists what
 * the guest chose. Every other request's email is exactly as before.
 */
const base = {
  businessName: 'Harbor Room',
  guestName: 'Sami',
  reference: 'ABCD1234',
  start: new Date('2026-12-18T19:00:00Z'),
  end: new Date('2026-12-18T21:00:00Z'),
  partySize: 2,
  confirmed: false,
  restaurant: true,
}

describe('venueRequestContent for nightlife', () => {
  it('lists the night, table, package lines and occasion before the reference', () => {
    const mail = venueRequestContent({
      ...base,
      total: 100,
      details: [
        ['Night', 'Oriental Fridays'],
        ['Table', 'Lounge seating (smoking)'],
        ['Open Bar × 2', '$90'],
        ['Occasion', 'Birthday'],
      ],
    })
    for (const line of [
      'Night: Oriental Fridays',
      'Table: Lounge seating (smoking)',
      'Open Bar × 2: $90',
      'Occasion: Birthday',
    ]) {
      expect(mail.text).toContain(line)
    }
    expect(mail.text.indexOf('Occasion: Birthday')).toBeLessThan(mail.text.indexOf('Reference:'))
    expect(mail.html).toContain('Oriental Fridays')
  })

  it('is identical to before when there are no details', () => {
    const plain = venueRequestContent(base)
    expect(venueRequestContent({ ...base, details: [] })).toEqual(plain)
    expect(venueRequestContent({ ...base, details: undefined })).toEqual(plain)
  })

  it('escapes what a guest typed in the html', () => {
    const mail = venueRequestContent({ ...base, details: [['Occasion', '<b>hi</b>']] })
    expect(mail.html).not.toContain('<b>hi</b>')
    expect(mail.html).toContain('&lt;b&gt;hi&lt;/b&gt;')
  })
})
