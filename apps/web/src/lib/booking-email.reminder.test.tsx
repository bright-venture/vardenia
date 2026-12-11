import { describe, expect, it } from 'vitest'
import { venueReminderContent } from './booking-email'

describe('venueReminderContent', () => {
  const content = venueReminderContent({
    businessName: 'Cedar Hotel',
    guestName: 'Sam',
    reference: 'VD-1',
    start: new Date('2026-12-20T13:00:00Z'),
    end: new Date('2026-12-22T09:00:00Z'),
    partySize: 2,
    roomType: '1 × Deluxe Twin',
    releaseAt: new Date('2026-12-12T10:00:00Z'),
  })

  it('says a request is waiting, names the reference and when it will be declined', () => {
    expect(content.subject).toBe('Still waiting for your answer - VD-1')
    expect(content.text).toContain('Cedar Hotel')
    expect(content.text).toContain('declined on')
    expect(content.text).toContain('Reference: VD-1')
    expect(content.text).toContain('Room: 1 × Deluxe Twin')
  })

  it('links to the waiting requests and carries the Arabic text', () => {
    expect(content.text).toContain('/partner?status=pending&window=all')
    expect(content.text).toMatch(/[؀-ۿ]/)
  })
})
