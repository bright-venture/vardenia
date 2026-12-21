import { describe, expect, it } from 'vitest'
import {
  changeBody,
  initialRows,
  isChanged,
  newTotalCents,
  previewChange,
  totalWords,
  type EditRow,
  type Spot,
} from './change-places-model'
import type { PanelPlace } from './payment-panel'
import type { SubmissionView } from './place-payment-rules'

const places: PanelPlace[] = [
  { id: 1, price: 500, listingNumber: 11 },
  { id: 2, price: 500, listingNumber: 12 },
]
const spot = (price: number, listingNumber = 40): Spot => ({
  issue: 3,
  issueTitle: 'Winter',
  governorate: 'beirut',
  city: null,
  layout: 'quarter-page',
  listingNumber,
  page: 'Page 4, position 1',
  price,
  downpaymentAmount: price / 2,
})
const view = (over: Partial<SubmissionView> = {}): SubmissionView => ({
  status: 'awaiting_downpayment',
  stage: 'none',
  published: false,
  entries: [],
  price: 1000,
  ...over,
})
const DOWN = {
  id: 'd1',
  type: 'downpayment' as const,
  amount: 500,
  currency: 'USD',
  method: 'whish' as const,
  voided: false,
}

describe('change places model', () => {
  it('warns staff about oversized text on a move or a copied placement', () => {
    const description = 'x'.repeat(81)
    const to = spot(500)
    const add: EditRow = {
      key: 'a',
      kind: 'add',
      to,
      description,
      writeDescription: false,
      photoFrom: null,
    }
    const move: EditRow = { key: 'm', kind: 'move', to, place: { ...places[0]!, description } }
    for (const row of [add, move])
      expect(previewChange([row], view())).toMatchObject({
        ok: false,
        message: expect.stringContaining('80'),
      })
    expect(previewChange([{ ...add, description: description.slice(1) }], view()).ok).toBe(true)
  })

  it('starts with every place kept and nothing changed', () => {
    const rows = initialRows(places)
    expect(isChanged(rows, places)).toBe(false)
    expect(newTotalCents(rows, 1000)).toBe(100000)
  })

  it('adds up removals, moves and additions', () => {
    const rows: EditRow[] = [
      { key: 'a', kind: 'remove', place: places[0]! },
      { key: 'b', kind: 'move', place: places[1]!, to: spot(250) },
      {
        key: 'c',
        kind: 'add',
        to: spot(1000, 41),
        description: '',
        writeDescription: false,
        photoFrom: null,
      },
    ]
    expect(newTotalCents(rows, 1000)).toBe(125000)
  })

  it('before any money anything is fine, as long as a place is left', () => {
    const rows: EditRow[] = [
      { key: 'a', kind: 'remove', place: places[0]! },
      { key: 'b', kind: 'keep', place: places[1]! },
    ]
    expect(previewChange(rows, view())).toMatchObject({ ok: true, newTotal: 500 })
    const none: EditRow[] = rows.map((r) => ({
      key: r.key,
      kind: 'remove',
      place: (r as never as { place: PanelPlace }).place,
    }))
    expect(previewChange(none, view())).toMatchObject({ ok: false })
  })

  it('after money a lower total is refused, the same or higher is allowed', () => {
    const paid = view({ status: 'pending', stage: 'downpayment_paid', entries: [DOWN] })
    const cheaper: EditRow[] = [
      { key: 'a', kind: 'keep', place: places[0]! },
      { key: 'b', kind: 'move', place: places[1]!, to: spot(250) },
    ]
    expect(previewChange(cheaper, paid)).toMatchObject({ ok: false })
    const same: EditRow[] = [
      { key: 'a', kind: 'keep', place: places[0]! },
      { key: 'b', kind: 'move', place: places[1]!, to: spot(500) },
    ]
    expect(previewChange(same, paid)).toMatchObject({ ok: true, status: 'pending' })
  })

  it('shows a fully paid form stepping back to accepted when the total rises', () => {
    const paid = view({
      status: 'paid',
      stage: 'fully_paid',
      entries: [{ ...DOWN, amount: 1000 }],
    })
    const rows: EditRow[] = [
      ...initialRows(places),
      {
        key: 'c',
        kind: 'add',
        to: spot(500, 41),
        description: '',
        writeDescription: false,
        photoFrom: null,
      },
    ]
    expect(previewChange(rows, paid)).toMatchObject({
      ok: true,
      status: 'accepted',
      steppedBack: true,
    })
  })

  it('builds the body in the list order, without removed places', () => {
    const rows: EditRow[] = [
      { key: 'a', kind: 'remove', place: places[0]! },
      { key: 'b', kind: 'move', place: places[1]!, to: spot(250) },
      {
        key: 'c',
        kind: 'add',
        to: spot(500, 41),
        description: ' Hi ',
        writeDescription: false,
        photoFrom: 2,
      },
    ]
    const body = changeBody({
      businessId: 7,
      rows,
      original: places,
      reason: ' Asked ',
      sendEmail: true,
    })
    expect(body).toMatchObject({ reason: 'Asked', baseIds: [1, 2], sendEmail: true })
    expect(body.places).toEqual([
      {
        move: 2,
        to: { issue: 3, governorate: 'beirut', layout: 'quarter-page', listingNumber: 40 },
      },
      {
        add: { issue: 3, governorate: 'beirut', layout: 'quarter-page', listingNumber: 41 },
        description: 'Hi',
        writeDescription: false,
        photoFrom: 2,
      },
    ])
  })

  it('words the total', () => {
    expect(totalWords(1000, 1250, 'USD')).toBe('$1000 -> $1250 (+$250)')
    expect(totalWords(1000, 1000, 'USD')).toBe('$1000 -> $1000 (same)')
    expect(totalWords(1000, 750, 'USD')).toBe('$1000 -> $750 (-$250)')
  })
})
