import { describe, expect, it } from 'vitest'
import {
  buildWebsiteSubmission,
  checkWebsiteSubmission,
  firstPartWithError,
  initialWebsiteState,
  partErrors,
  type WebsiteFormState,
} from './website-model'

const filled = (over: Partial<WebsiteFormState> = {}): WebsiteFormState => ({
  ...initialWebsiteState(),
  name: 'Cafe Cedar',
  kind: 'cafes',
  region: 'keserwan-jbeil',
  town: 'Jounieh',
  address: 'Main road',
  payVardenia: 'whish',
  ownerName: 'Sami',
  ownerEmail: 'sami@example.com',
  ownerPhone: '+96170000000',
  ...over,
})

describe('the website-only form model', () => {
  it('sends plan website and no magazine field', () => {
    const data = buildWebsiteSubmission(filled(), 'en') as Record<string, unknown>
    expect(data.plan).toBe('website')
    for (const key of ['issue', 'layout', 'listingNumber', 'morePlaces', 'tier']) {
      expect(data).not.toHaveProperty(key)
    }
  })

  it('passes a filled form through the server schema', () => {
    expect(checkWebsiteSubmission(filled(), 'ar')).toMatchObject({ ok: true })
  })

  it('reports unchosen selects and the pay choice as required', () => {
    const checked = checkWebsiteSubmission(
      filled({ kind: '', region: '', town: '', payVardenia: '' }),
      'en',
    )
    expect(checked.ok).toBe(false)
    if (!checked.ok) {
      expect(checked.errors).toMatchObject({
        kind: 'required',
        region: 'required',
        payVardenia: 'required',
      })
      // The town is required again (21 December 2026).
      expect(checked.errors.town).toBe('required')
    }
  })

  it('sends the Google place and its Arabic town only when there is one', () => {
    const plain = buildWebsiteSubmission(filled(), 'en') as Record<string, unknown>
    expect(plain).not.toHaveProperty('googlePlaceId')
    expect(plain).not.toHaveProperty('townAr')
    const picked = buildWebsiteSubmission(
      filled({ googlePlaceId: 'ChIJabcdefghij', townAr: 'جونية' }),
      'en',
    ) as Record<string, unknown>
    expect(picked).toMatchObject({ googlePlaceId: 'ChIJabcdefghij', townAr: 'جونية' })
    expect(checkWebsiteSubmission(filled({ googlePlaceId: 'ChIJabcdefghij' }), 'en').ok).toBe(true)
  })

  it('finds the first section with a mistake, and keeps Next to its own section', () => {
    const errors = { address: 'required', ownerEmail: 'must be an email address' }
    expect(firstPartWithError(errors)).toBe(1)
    expect(firstPartWithError({})).toBeNull()
    expect(partErrors(errors, 1)).toEqual({ address: 'required' })
    expect(partErrors(errors, 0)).toEqual({})
  })
})
