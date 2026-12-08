import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { statementGuestNames } from './statement-guests'

const payloadWith = (rows: Record<string, unknown>[]) =>
  ({
    find: vi.fn(async () => ({ docs: rows, totalDocs: rows.length, hasNextPage: false })),
  }) as unknown as Payload

describe('the guest on a statement line', () => {
  it('is a first name and a last initial, never the email', async () => {
    const payload = payloadWith([
      { id: 7, customer: { id: 1, name: 'Rania Haddad', email: 'rania@example.com' } },
      { id: 8, customer: { id: 2, name: 'Karim', email: 'k@example.com' } },
    ])
    const names = await statementGuestNames(payload, [7, 8])
    expect(names.get('7')).toBe('Rania H.')
    expect(names.get('8')).toBe('Karim')
    expect(JSON.stringify([...names])).not.toContain('@')
  })

  it('leaves a line blank when the booking or its guest is gone', async () => {
    const payload = payloadWith([{ id: 9, customer: 4 }])
    const names = await statementGuestNames(payload, [9, 10])
    expect(names.get('9')).toBe('')
    expect(names.get('10')).toBeUndefined()
  })

  it('asks for nothing when there are no lines', async () => {
    const payload = payloadWith([])
    expect((await statementGuestNames(payload, [])).size).toBe(0)
    expect(payload.find).not.toHaveBeenCalled()
  })
})
