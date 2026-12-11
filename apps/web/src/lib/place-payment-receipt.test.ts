import { describe, expect, it, vi } from 'vitest'
vi.mock('./report', () => ({ reportError: vi.fn().mockResolvedValue(undefined) }))
import { sendPaymentReceipt, voidReceiptsOfEntry } from './place-payment-receipt'

const staff = { id: 7, collection: 'users', roles: ['staff'] }
const pdf = {
  data: Buffer.from('%PDF-1.4 receipt'),
  name: 'r.pdf',
  mimetype: 'application/pdf',
  size: 16,
}

function setup(entry: Record<string, unknown> = {}, stored: unknown[] = []) {
  const business = {
    id: 5,
    name: 'Cedar House',
    submission: {
      reference: 'VD-12',
      ownerName: 'Maya',
      ownerEmail: 'maya@example.com',
      payments: [
        {
          id: 'e1',
          type: 'downpayment',
          amount: 500,
          currency: 'USD',
          recordedAt: '2026-12-04T10:00:00Z',
          voided: false,
          ...entry,
        },
      ],
    },
  }
  const payload = {
    findByID: vi.fn().mockResolvedValue(business),
    find: vi.fn().mockResolvedValue({ docs: stored }),
    create: vi
      .fn()
      .mockResolvedValue({ id: 91, filename: 'r-abc.pdf', mimeType: 'application/pdf' }),
    update: vi.fn().mockResolvedValue({}),
    sendEmail: vi.fn().mockResolvedValue(undefined),
  }
  return payload
}

const run = (payload: ReturnType<typeof setup>, over: Record<string, unknown> = {}) =>
  sendPaymentReceipt({
    payload: payload as never,
    user: staff,
    businessId: 5,
    entryId: 'e1',
    file: pdf,
    ...over,
  })

describe('sendPaymentReceipt', () => {
  it('stores the upload and emails it with the file attached', async () => {
    const p = setup()
    const out = await run(p)
    expect(out).toEqual({ ok: true, receiptId: 91, again: false })
    expect(p.create).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'place-payment-receipts' }),
    )
    const mail = p.sendEmail.mock.calls[0]![0]
    expect(mail.to).toBe('maya@example.com')
    expect(mail.attachments[0]).toMatchObject({
      filename: 'receipt-VD-12-downpayment.pdf',
      contentType: 'application/pdf',
    })
    expect(mail.attachments[0].content).toEqual(pdf.data)
  })

  it('refuses someone who is not staff, and sends nothing', async () => {
    const p = setup()
    const out = await run(p, { user: { id: 1, collection: 'customers' } })
    expect(out).toMatchObject({ ok: false, status: 403 })
    expect(p.sendEmail).not.toHaveBeenCalled()
  })

  it('refuses a payment that was undone', async () => {
    const p = setup({ voided: true })
    const out = await run(p)
    expect(out).toMatchObject({ ok: false, status: 409 })
    expect(p.create).not.toHaveBeenCalled()
    expect(p.sendEmail).not.toHaveBeenCalled()
  })

  it('refuses a refund line', async () => {
    const p = setup({ type: 'refund' })
    expect(await run(p)).toMatchObject({ ok: false, status: 409 })
  })

  it('refuses a file that is not a PDF or a photo, or is too big', async () => {
    const p = setup()
    expect(await run(p, { file: { ...pdf, mimetype: 'text/html' } })).toMatchObject({
      ok: false,
      status: 400,
    })
    expect(await run(p, { file: { ...pdf, size: 9 * 1024 * 1024 } })).toMatchObject({
      ok: false,
      status: 400,
    })
    expect(p.sendEmail).not.toHaveBeenCalled()
  })

  it('sends the stored receipt again when no file is given', async () => {
    const p = setup({}, [{ id: 3, filename: 'old.pdf', mimeType: 'application/pdf' }])
    const loadStored = vi.fn().mockResolvedValue(Buffer.from('stored'))
    const out = await run(p, { file: null, loadStored })
    expect(out).toEqual({ ok: true, receiptId: 3, again: true })
    expect(loadStored).toHaveBeenCalledWith({ filename: 'old.pdf' })
    expect(p.create).not.toHaveBeenCalled()
    expect(p.sendEmail.mock.calls[0]![0].attachments[0].content).toEqual(Buffer.from('stored'))
  })

  it('says so when there is nothing stored to send again', async () => {
    const p = setup()
    expect(await run(p, { file: null })).toMatchObject({ ok: false, status: 409 })
  })

  it('keeps the saved receipt when the email fails, and says how to retry', async () => {
    const p = setup()
    p.sendEmail.mockRejectedValue(new Error('smtp down'))
    const out = await run(p)
    expect(out).toMatchObject({ ok: false, status: 500 })
    expect((out as { message: string }).message).toContain('Send receipt again')
  })
})

describe('voidReceiptsOfEntry', () => {
  it('marks the receipts of that payment voided', async () => {
    const p = setup()
    await voidReceiptsOfEntry(p as never, 5, 'e1', new Date('2026-12-11T00:00:00Z'))
    expect(p.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'place-payment-receipts',
        data: { voided: true, voidedAt: '2026-12-11T00:00:00.000Z' },
      }),
    )
  })
})
