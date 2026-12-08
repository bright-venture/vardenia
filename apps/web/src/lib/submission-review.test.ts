import { describe, expect, it } from 'vitest'
import { agreedPrice, reviewRows } from './submission-review'

const FULL = {
  status: 'pending',
  ownerName: 'Sami Khoury',
  ownerEmail: 'sami@example.com',
  ownerPhone: '+961 3 123 456',
  submittedAt: '2026-11-23T10:00:00.000Z',
  reference: 'VD-42',
  termsVersion: '2026-11',
  priceAtAcceptance: 20,
  currency: 'USD',
  termMonths: 12,
  termsAcceptedAt: '2026-11-23T10:00:00.000Z',
  listingNumber: 17,
  payMethod: 'cash',
}

const row = (label: string, values: Parameters<typeof reviewRows>[0] = FULL) =>
  reviewRows(values).find(([l]) => l === label)?.[1]

describe('reviewRows', () => {
  it('shows owner, submitted, terms, price agreed with when accepted, reference and page', () => {
    expect(row('Owner')).toBe('Sami Khoury')
    expect(row('Email')).toBe('sami@example.com')
    expect(row('Phone')).toBe('+961 3 123 456')
    // The old A/B/C page design is gone (27 November 2026).
    expect(row('Layout')).toBeUndefined()
    expect(row('Submitted')).toBe('23 Nov 2026, 12:00')
    expect(row('Terms version')).toBe('2026-11')
    expect(row('Price agreed')).toBe('$20 for 12 months, accepted 23 Nov 2026, 12:00')
    expect(row('Reference')).toBe('VD-42')
    expect(row('Page number')).toBe('17')
    expect(row('Downpayment by')).toBe('Cash (office or kiosk)')
    expect(row('Downpayment by', { ...FULL, payMethod: 'whish' })).toBe('Whish')
  })

  it('says Not given for what is missing instead of leaving a gap', () => {
    expect(row('Owner', {} as never)).toBe('Not given')
    expect(row('Price agreed', {} as never)).toBe('Not given')
  })

  it('shows the rejection only on a rejected submission', () => {
    expect(reviewRows(FULL).some(([l]) => l === 'Reason')).toBe(false)
    const rejected = reviewRows({ ...FULL, status: 'rejected', rejectionReason: 'No' })
    expect(rejected.find(([l]) => l === 'Reason')?.[1]).toBe('No')
  })

  it('shows no payment field but how the owner said they will pay', () => {
    const labels = reviewRows({ ...FULL, status: 'rejected' })
      .map(([l]) => l.toLowerCase())
      .filter((l) => l !== 'downpayment by')
    expect(labels.join(' ')).not.toMatch(/pay|whish|deadline|paid/)
  })

  it('formats other currencies', () => {
    expect(agreedPrice({ priceAtAcceptance: 30, currency: 'eur', termMonths: 6 })).toBe(
      '30 EUR for 6 months',
    )
  })
})

describe('a form with magazine places', () => {
  it('says how many places instead of one page number', () => {
    const rows = reviewRows({ placesCount: 2, listingNumber: undefined })
    expect(rows).toContainEqual(['Magazine places', '2 places, listed under Payment and review'])
    expect(rows.map(([label]) => label)).not.toContain('Page number')
  })

  it('keeps the page number for an older listing', () => {
    expect(reviewRows({ placesCount: 0, listingNumber: 12 })).toContainEqual(['Page number', '12'])
  })
})

describe('reviewRows: the website-only form (7 December 2026)', () => {
  it('says it is website only instead of a page number, and how the owner pays', () => {
    const values = { ...FULL, plan: 'website', listingNumber: undefined }
    expect(row('Form', values)).toBe('Website only (Bronze): no magazine place, paid in full')
    expect(row('Page number', values)).toBeUndefined()
    expect(row('Pays by', values)).toBe('Cash (office or kiosk)')
    expect(row('Downpayment by', values)).toBeUndefined()
  })
})
