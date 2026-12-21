/**
 * Feature switches that hide finished work without removing it.
 *
 * `afterVisitBillingEnabled`: the after-visit bill flow (owner enters the
 * amount, guest scans the QR, the "recorded" and "did not scan" emails, the
 * report-a-problem page, the 24 h auto-complete job). Hidden on 10 December
 * 2026 until the team decides how a booking is completed and what owners and
 * guests should see about billing and points. Nothing is deleted: the code,
 * the booking fields and the statements all stay.
 *
 * Turned back on on 14 December 2026: on by default in every environment. To
 * hide it again without a code change, set AFTER_VISIT_BILLING=off.
 *
 * While it is off, a booking is not completed by this flow (only statements'
 * 7-day rule completes it), and the no-show email and its "I did come" link
 * are untouched.
 */
export const afterVisitBillingEnabled = (): boolean => process.env.AFTER_VISIT_BILLING !== 'off'
