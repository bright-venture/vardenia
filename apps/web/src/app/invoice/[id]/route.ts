import type { NextRequest } from 'next/server'
import { lineCounts, statementState } from '@vardenia/core'
import { statementGuestNames } from '../../../lib/statement-guests'
import { monthLabel } from '../../../lib/statement-format'
import {
  PAPER_CSS,
  dollars,
  escapeHtml,
  paidBy,
  paperDay,
  paperResponse,
  statementForReader,
  type StatementLine,
} from '../../../lib/statement-paper'

/**
 * A statement as a printable invoice.
 *
 *   /invoice/12
 *
 * One page, black on white, meant for the browser's "Save as PDF". Staff can
 * open any statement; a venue only its own, and only once sent - a draft is the
 * team's working copy.
 *
 * English, because an invoice is an accounting document and one language keeps
 * the numbers unambiguous; the statement page in the dashboard is in the
 * reader's own language.
 */

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await statementForReader(request.headers, id)
  if (!found) return new Response('Not found.', { status: 404 })
  const { payload, statement } = found

  const venue = typeof statement.business === 'object' ? statement.business : null
  const state = statementState(statement, new Date())
  // One environment variable, so line breaks are written as \n. See .env.example.
  const instructions = (process.env.BILLING_PAYMENT_INSTRUCTIONS ?? '').replace(/\\n/g, '\n').trim()
  const lines = statement.lines ?? []
  const guests = await statementGuestNames(
    payload,
    lines
      .map((line) => (typeof line.booking === 'object' ? line.booking?.id : line.booking))
      .filter((id): id is number | string => typeof id === 'number' || typeof id === 'string'),
  )
  const guestOf = (line: StatementLine) =>
    guests.get(String(typeof line.booking === 'object' ? line.booking?.id : line.booking)) ?? ''

  // How to pay, only while there is something to pay.
  const method = paidBy(statement.paymentMethod)
  const closing =
    state === 'paid'
      ? `<div class="box"><strong>Paid${statement.paidAt ? ` on ${escapeHtml(paperDay(statement.paidAt))}` : ''}</strong>${method ? ` by ${escapeHtml(method)}` : ''}. Nothing is left to pay.</div>`
      : state === 'void'
        ? '<div class="box"><strong>Void.</strong> Nothing is to be paid on this statement.</div>'
        : `<div class="box"><strong>How to pay</strong>
${escapeHtml(instructions || 'Payment details are sent with this statement. Please quote the statement number.')}</div>`

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>${escapeHtml(statement.number ?? 'Invoice')} - Vardenia</title>
<style>${PAPER_CSS}</style>
</head>
<body>
  <p class="print muted">To keep a copy, use your browser's Print and choose Save as PDF.</p>
  <div class="top">
    <div class="brand">Vardenia</div>
    <div class="n">
      <strong>${escapeHtml(statement.number ?? '')}</strong><br>
      ${statement.sentAt ? `Issued ${escapeHtml(paperDay(statement.sentAt))}<br>` : 'Draft, not issued<br>'}
      ${statement.dueAt ? `Due ${escapeHtml(paperDay(statement.dueAt))}` : ''}
    </div>
  </div>

  <h1>Commission, ${escapeHtml(monthLabel(statement.period ?? '', 'en'))}</h1>
  <p><strong>${escapeHtml(venue?.name ?? '')}</strong>${venue?.address ? `<br>${escapeHtml(venue.address)}` : ''}</p>
  <p class="muted">One line for each guest booking made through Vardenia that took place: the commission on what the guest spent. No-shows and cancellations are never charged.${state === 'paid' ? ' <strong>Paid.</strong>' : ''}${state === 'void' ? ' <strong>Void.</strong>' : ''}</p>

  <table>
    <thead><tr><th>Date</th><th>Booking</th><th>Guest</th><th class="n">Spent</th><th class="n">Rate</th><th class="n">Commission</th></tr></thead>
    <tbody>
      ${lines
        .map(
          (line) => `<tr${lineCounts(line) ? '' : ' class="off"'}>
        <td>${escapeHtml(line.day ?? '')}</td>
        <td>${escapeHtml(line.reference ?? '')}${line.disputeOutcome === 'open' ? ' (questioned)' : ''}${line.disputeOutcome === 'upheld' ? ' (removed)' : ''}</td>
        <td>${escapeHtml(guestOf(line))}</td>
        <td class="n">${dollars(Number(line.base ?? 0))}${line.baseFrom === 'receipt' ? '<br><span class="muted">guest receipt</span>' : ''}${line.baseFrom === 'guest' ? '<br><span class="muted">guest estimate</span>' : ''}</td>
        <td class="n">${Number(line.rate ?? 0)}%</td>
        <td class="n">${dollars(Number(line.amount ?? 0))}</td>
      </tr>`,
        )
        .join('\n      ')}
    </tbody>
  </table>

  <table class="totals">
    <tr><td></td><td class="n">Subtotal</td><td class="n" style="width:120px">${dollars(Number(statement.subtotal ?? 0))}</td></tr>
    ${Number(statement.vatRate ?? 0) > 0 ? `<tr><td></td><td class="n">VAT ${Number(statement.vatRate)}%</td><td class="n">${dollars(Number(statement.vat ?? 0))}</td></tr>` : ''}
    <tr><td></td><td class="n">Total</td><td class="n">${dollars(Number(statement.total ?? 0))}</td></tr>
  </table>

  ${closing}
</body>
</html>`

  return paperResponse(html)
}
