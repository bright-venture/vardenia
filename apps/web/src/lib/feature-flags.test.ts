import { afterEach, describe, expect, it } from 'vitest'
import { afterVisitBillingEnabled } from './feature-flags'

/** The after-visit bill flow is on unless switched off (14 December 2026). */
describe('afterVisitBillingEnabled', () => {
  afterEach(() => {
    delete process.env.AFTER_VISIT_BILLING
  })

  it('is on when nothing is set', () => {
    delete process.env.AFTER_VISIT_BILLING
    expect(afterVisitBillingEnabled()).toBe(true)
  })

  it('is on when set to on', () => {
    process.env.AFTER_VISIT_BILLING = 'on'
    expect(afterVisitBillingEnabled()).toBe(true)
  })

  it('is off only when set to off', () => {
    process.env.AFTER_VISIT_BILLING = 'off'
    expect(afterVisitBillingEnabled()).toBe(false)
  })
})
