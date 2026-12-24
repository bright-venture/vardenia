import type { NextRequest } from 'next/server'
import { monthLabel } from '../../../../lib/statement-format'
import {
  PAPER_CSS,
  dollars,
  escapeHtml,
  paidBy,
  paperDay,
  paperResponse,
  statementForReader,
} from '../../../../lib/statement-paper'

/**
 * The receipt for a paid statement, printable like its invoice.
 *
 *   /invoice/12/receipt
 *
 * The invoice says what is owed; this says it was received: how much, when, by
 * what means and under which transfer number, as staff recorded it. Only while
 * the statement is paid: a payment recorded by mistake and undone takes its
 * receipt with it. English, for the same reason as the invoice.
 */

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await statementForReader(request.headers, id)
  if (!found || found.statement.status !== 'paid') {
    return new Response('Not found.', { status: 404 })
  }
  const { statement } = found
  const venue = typeof statement.business === 'object' ? statement.business : null
  const number = statement.number ?? ''
  const vat = Number(statement.vat ?? 0)

  const facts: [string, string][] = [
    ['Paid on', statement.paidAt ? paperDay(statement.paidAt) : ''],
    ['Paid by', paidBy(statement.paymentMethod)],
    ['Payment reference', statement.paymentReference?.trim() ?? ''],
    ['For', `Commission, ${monthLabel(statement.period ?? '', 'en')}`],
    ['Statement', number],
    ...(vat > 0
      ? ([
          ['Subtotal', dollars(Number(statement.subtotal ?? 0))],
          [`VAT ${Number(statement.vatRate ?? 0)}%`, dollars(vat)],
        ] as [string, string][])
      : []),
  ]

  return paperResponse(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>Receipt ${escapeHtml(number)} - Vardenia</title>
<style>${PAPER_CSS}</style>
</head>
<body>
  <p class="print muted">To keep a copy, use your browser's Print and choose Save as PDF.</p>
  <div class="top">
    <div class="brand">Vardenia</div>
    <div class="n"><strong>${escapeHtml(number)}</strong></div>
  </div>

  <h1>Payment receipt</h1>
  <p>Received from <strong>${escapeHtml(venue?.name ?? '')}</strong>${venue?.address ? `<br>${escapeHtml(venue.address)}` : ''}</p>

  <table>
    <tbody>
      ${facts
        .filter(([, value]) => value)
        .map(
          ([label, value]) =>
            `<tr><td>${escapeHtml(label)}</td><td class="n">${escapeHtml(value)}</td></tr>`,
        )
        .join('\n      ')}
    </tbody>
  </table>

  <table class="totals">
    <tr><td></td><td class="n">Amount received</td><td class="n" style="width:120px">${dollars(Number(statement.total ?? 0))}</td></tr>
  </table>

  <p class="muted">This statement is paid in full.</p>
</body>
</html>`)
}
