import { describe, expect, it } from 'vitest'
import {
  buildWebsiteSubmission,
  checkWebsiteSubmission,
  firstPartWithError,
  initialWebsiteState,
  partErrors,
  withGovernorate,
  type WebsiteFormState,
} from './website-model'

const filled = (over: Partial<WebsiteFormState> = {}): WebsiteFormState => ({
  ...initialWebsiteState(),
  name: 'Cafe Cedar',
  kind: 'cafes',
  governorate: 'keserwan',
  city: 'jounieh',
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
      filled({ kind: '', governorate: '', city: '', payVardenia: '' }),
      'en',
    )
    expect(checked.ok).toBe(false)
    if (!checked.ok) {
      expect(checked.errors).toMatchObject({
        kind: 'required',
        governorate: 'required',
        city: 'required',
        payVardenia: 'required',
      })
    }
  })

  it('clears the city when the region changes', () => {
    expect(withGovernorate(filled(), 'beirut')).toMatchObject({ governorate: 'beirut', city: '' })
    const same = filled()
    expect(withGovernorate(same, 'keserwan')).toBe(same)
  })

  it('finds the first section with a mistake, and keeps Next to its own section', () => {
    const errors = { address: 'required', ownerEmail: 'must be an email address' }
    expect(firstPartWithError(errors)).toBe(1)
    expect(firstPartWithError({})).toBeNull()
    expect(partErrors(errors, 1)).toEqual({ address: 'required' })
    expect(partErrors(errors, 0)).toEqual({})
  })
})
