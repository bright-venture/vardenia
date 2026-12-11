import { describe, expect, it, vi } from 'vitest'

vi.mock('./report', () => ({ reportError: vi.fn().mockResolvedValue(undefined) }))
import {
  addPaymentReceipt,
  attachmentName,
  loadReceiptAttachment,
  receiptFileProblem,
  storePaymentReceipt,
  voidReceiptsOfEntry,
} from './place-payment-receipt'

const staff = { id: 7, collection: 'users', roles: ['staff'] }
const pdf = {
  data: Buffer.from('%PDF-1.4 receipt'),
  name: 'r.pdf',
  mimetype: 'application/pdf',
  size: 16,
}

function payloadWith(entry: Record<string, unknown> = {}, stored: unknown[] = []) {
  return {
    findByID: vi.fn().mockResolvedValue({
      id: 5,
      submission: { payments: [{ id: 'e1', type: 'downpayment', amount: 500, ...entry }] },
    }),
    find: vi.fn().mockResolvedValue({ docs: stored }),
    create: vi.fn().mockResolvedValue({ id: 91 }),
    update: vi.fn().mockResolvedValue({}),
  }
}

describe('receiptFileProblem', () => {
  it('accepts a PDF and refuses other types, empty and too big files', () => {
    expect(receiptFileProblem(pdf)).toBeNull()
    expect(receiptFileProblem({ ...pdf, mimetype: 'text/html' })).toMatch(/PDF or a photo/)
    expect(receiptFileProblem({ ...pdf, size: 0, data: Buffer.alloc(0) })).toMatch(/empty/)
    expect(receiptFileProblem({ ...pdf, size: 9 * 1024 * 1024 })).toMatch(/too big/)
  })
})

describe('attachmentName', () => {
  it('is readable and safe', () => {
    expect(attachmentName('VD-12', 'downpayment', 'application/pdf')).toBe(
      'receipt-VD-12-downpayment.pdf',
    )
    expect(attachmentName('../x', 'balance', 'image/png')).toBe('receipt-x-balance.png')
  })
})

describe('storePaymentReceipt', () => {
  it('saves the file against the money line and returns it for the email', async () => {
    const p = payloadWith()
    const out = await storePaymentReceipt({
      payload: p as never,
      businessId: 5,
      entryId: 'e1',
      kind: 'downpayment',
      file: pdf,
    })
    expect(out).toEqual({ content: pdf.data, contentType: 'application/pdf', receiptId: 91 })
    expect(p.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'place-payment-receipts',
        data: expect.objectContaining({ business: 5, entryId: 'e1', entryType: 'downpayment' }),
      }),
    )
  })

  it('answers null when it cannot be saved, so the payment email still goes without it', async () => {
    const p = payloadWith()
    p.create.mockRejectedValue(new Error('storage down'))
    expect(
      await storePaymentReceipt({
        payload: p as never,
        businessId: 5,
        entryId: 'e1',
        kind: 'downpayment',
        file: pdf,
      }),
    ).toBeNull()
  })
})

describe('addPaymentReceipt (a receipt added later)', () => {
  const run = (p: ReturnType<typeof payloadWith>, over: Record<string, unknown> = {}) =>
    addPaymentReceipt({
      payload: p as never,
      user: staff,
      businessId: 5,
      entryId: 'e1',
      file: pdf,
      ...over,
    })

  it('only stores it', async () => {
    const p = payloadWith()
    expect(await run(p)).toEqual({ ok: true, receiptId: 91 })
  })

  it('refuses non-staff, an undone payment, a refund and a bad file', async () => {
    expect(await run(payloadWith(), { user: { id: 1, collection: 'customers' } })).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(await run(payloadWith({ voided: true }))).toMatchObject({ ok: false, status: 409 })
    expect(await run(payloadWith({ type: 'refund' }))).toMatchObject({ ok: false, status: 409 })
    expect(await run(payloadWith(), { file: null })).toMatchObject({ ok: false, status: 400 })
    expect(await run(payloadWith(), { file: { ...pdf, mimetype: 'text/html' } })).toMatchObject({
      ok: false,
      status: 400,
    })
  })
})

describe('loadReceiptAttachment (the step email sent again)', () => {
  const entries = [{ id: 'e1', type: 'downpayment', amount: 500, voided: false }] as never
  const doc = { id: 3, filename: 'old.pdf', mimeType: 'application/pdf' }

  it('reads back the newest live receipt of the live line', async () => {
    const p = payloadWith({}, [doc])
    const out = await loadReceiptAttachment({
      payload: p as never,
      businessId: 5,
      kind: 'downpayment',
      entries,
      loadStored: async () => Buffer.from('stored'),
    })
    expect(out).toEqual({
      content: Buffer.from('stored'),
      contentType: 'application/pdf',
      receiptId: 3,
    })
  })

  it('finds nothing for an undone line, or when there is no receipt', async () => {
    const loadStored = async () => Buffer.from('x')
    expect(
      await loadReceiptAttachment({
        payload: payloadWith({}, [doc]) as never,
        businessId: 5,
        kind: 'downpayment',
        entries: [{ id: 'e1', type: 'downpayment', amount: 1, voided: true }] as never,
        loadStored,
      }),
    ).toBeNull()
    expect(
      await loadReceiptAttachment({
        payload: payloadWith() as never,
        businessId: 5,
        kind: 'downpayment',
        entries,
        loadStored,
      }),
    ).toBeNull()
  })
})

describe('voidReceiptsOfEntry', () => {
  it('marks the receipts of that payment voided', async () => {
    const p = payloadWith()
    await voidReceiptsOfEntry(p as never, 5, 'e1', new Date('2026-12-11T00:00:00Z'))
    expect(p.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'place-payment-receipts',
        data: { voided: true, voidedAt: '2026-12-11T00:00:00.000Z' },
      }),
    )
  })
})
