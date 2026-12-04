import { describe, expect, it } from 'vitest'
import { redact } from './redact'

describe('redact phone numbers', () => {
  it.each([
    '+961 70 123 456',
    '+44 20 7946 0958',
    '03/123456',
    '03 123 456',
    '70 123 456',
    '(555) 123-4567',
  ])('redacts %s', (phone) => {
    const out = redact(`call ${phone} now`)
    expect(out).toBe('call [phone] now')
  })
})

describe('redact leaves non-phone digits alone', () => {
  it.each([
    '2026-12-04T10:20:30.123Z',
    '2026-12-04 10:20:30',
    '1733312430123',
    '1733312430',
    '12-04-2026',
    '20261204-00123',
    'id 12345678',
    '10.20.30.40',
    '550e8400-e29b-41d4-a716-446655440000',
    '1,234,567,890',
    'at Object.fn (/app/src/lib/x.ts:120:15)',
  ])('keeps %s', (text) => {
    expect(redact(text)).toBe(text)
  })
})
