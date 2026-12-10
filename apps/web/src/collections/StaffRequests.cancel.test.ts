import { describe, expect, it } from 'vitest'
import { APIError } from 'payload'
import { StaffRequests, onlyGuestCancels } from './StaffRequests'

/** QA T3 (10 Dec 2026): Cancelled is the guest's choice only. */
type HookArgs = Parameters<typeof onlyGuestCancels>[0]
const run = (data: object, originalDoc: object | undefined, user: object | null) =>
  onlyGuestCancels({ data, originalDoc, req: { user } } as unknown as HookArgs)

describe('onlyGuestCancels', () => {
  const staff = { id: 1, collection: 'users' }

  it('refuses a team member setting Cancelled', () => {
    expect(() => run({ status: 'cancelled' }, { status: 'contacted' }, staff)).toThrow(APIError)
  })

  it('lets the guest cancel route (no user) set it', () => {
    expect(run({ status: 'cancelled' }, { status: 'new' }, null)).toEqual({ status: 'cancelled' })
  })

  it('lets the team save notes on a request the guest cancelled', () => {
    const data = { status: 'cancelled', internalNotes: 'called back' }
    expect(run(data, { status: 'cancelled' }, staff)).toBe(data)
  })

  it('leaves every other status alone', () => {
    for (const status of ['new', 'contacted', 'confirmed', 'declined']) {
      expect(run({ status }, { status: 'new' }, staff)).toEqual({ status })
    }
  })
})

describe('status options in the admin', () => {
  const field = StaffRequests.fields.find((f) => 'name' in f && f.name === 'status') as unknown as {
    filterOptions: (args: { options: { label: string; value: string }[]; data: object }) => {
      value: string
    }[]
  }
  const options = ['new', 'contacted', 'confirmed', 'declined', 'cancelled'].map((value) => ({
    label: value,
    value,
  }))
  const offered = (status: string) =>
    field.filterOptions({ options, data: { status } }).map((o) => o.value)

  it('does not offer Cancelled to the team', () => {
    expect(offered('contacted')).not.toContain('cancelled')
  })

  it('still shows Cancelled on a request the guest cancelled', () => {
    expect(offered('cancelled')).toContain('cancelled')
  })
})
