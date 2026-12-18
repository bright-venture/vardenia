import { describe, expect, it } from 'vitest'
import { LOCALES } from '@vardenia/i18n'
import { getMessages } from '@vardenia/i18n/messages'
import { publicMessages, partnerMessages, listingMessages } from './client-messages'

describe('route-specific browser translations', () => {
  it.each(LOCALES)('preserves form, partner and reader text in %s', (locale) => {
    const messages = getMessages(locale)
    const shared = publicMessages(messages)
    expect(shared).toHaveProperty('businessTerms', messages.businessTerms)
    expect(shared.magazinePlaces.form.layouts).toEqual(messages.magazinePlaces.form.layouts)
    expect({ ...shared, ...partnerMessages(messages), ...listingMessages(messages) }).toEqual(
      messages,
    )
    expect(JSON.stringify(shared).length).toBeLessThan(JSON.stringify(messages).length * 0.7)
  })
})
