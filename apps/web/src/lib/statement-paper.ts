import { getPayload, type Payload } from 'payload'
import type { StatementStatus } from '@vardenia/core'
import config from '../payload.config'
import { BUSINESS_USER_COLLECTION, ownedBusinessIds } from '../access/index'
import { OWNER_VISIBLE_STATUSES } from '../collections/Statements'
import { isStaffRequest } from './billing-auth'
import { beirutCalendarDayLabel, beirutDate } from './beirut'

/**
 * What the two printable papers of a statement share: the invoice
 * (/invoice/12) and, once it is paid, the receipt (/invoice/12/receipt).
 */

export interface StatementLine {
  booking?: { id?: number | string | null } | number | string | null
  reference?: string | null
  day?: string | null
  base?: number | null
  baseFrom?: 'receipt' | 'venue' | 'guest' | null
  rate?: number | null
  amount?: number | null
  disputeOutcome?: 'none' | 'open' | 'upheld' | 'rejected' | null
}

export interface StatementDoc {
  id: number
  number?: string | null
  period?: string | null
  status: StatementStatus
  business?: { id?: number; name?: string | null; address?: string | null } | number | null
  lines?: StatementLine[] | null
  subtotal?: number | null
  vatRate?: number | null
  vat?: number | null
  total?: number | null
  sentAt?: string | null
  dueAt?: string | null
  paidAt?: string | null
  paymentMethod?: string | null
  paymentReference?: string | null
}

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const dollars = (amount: number) =>
  `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const paperDay = (iso: string) => beirutCalendarDayLabel(beirutDate(new Date(iso)), 'en')

const PAID_BY: Record<string, string> = {
  whish: 'Whish',
  bank: 'Bank transfer',
  card: 'Card',
  cash: 'Cash',
}

/** "Whish", or empty when the team did not say how it was paid. */
export const paidBy = (method: string | null | undefined) => (method && PAID_BY[method]) || ''

/**
 * The statement, if whoever is asking may see it. Staff can open any; a venue
 * only its own, and only once sent. Null for someone else's, which must answer
 * exactly like one that does not exist.
 */
export async function statementForReader(
  headers: Headers,
  id: string,
): Promise<{ payload: Payload; statement: StatementDoc } | null> {
  const payload = await getPayload({ config })
  const statement = (await payload
    .findByID({ collection: 'statements', id: Number(id), depth: 1, overrideAccess: true })
    .catch(() => null)) as StatementDoc | null
  if (!statement) return null
  if (await isStaffRequest(payload, headers)) return { payload, statement }

  const { user } = await payload.auth({ headers }).catch(() => ({ user: null }))
  const businessId =
    typeof statement.business === 'object' ? statement.business?.id : statement.business
  const allowed =
    user?.collection === BUSINESS_USER_COLLECTION &&
    OWNER_VISIBLE_STATUSES.includes(String(statement.status)) &&
    ownedBusinessIds(user).map(String).includes(String(businessId))
  return allowed ? { payload, statement } : null
}

export const PAPER_CSS = `
  @page { size: A4; margin: 18mm; }
  body { font: 11pt/1.5 Georgia, 'Times New Roman', serif; color: #000; max-width: 800px; margin: 32px auto; padding: 0 20px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #000; padding-bottom: 12px; }
  .brand { letter-spacing: 4px; text-transform: uppercase; font-size: 13pt; }
  h1 { font-weight: normal; font-size: 20pt; margin: 20px 0 4px; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 10pt; }
  th, td { text-align: left; padding: 6px 4px; border-bottom: 1px solid #bbb; }
  th { border-bottom: 1.5px solid #000; }
  .n { text-align: right; white-space: nowrap; }
  .off td { color: #777; text-decoration: line-through; }
  .totals td { border: none; }
  .totals tr:last-child td { font-weight: bold; border-top: 1.5px solid #000; }
  .box { border: 1px solid #000; padding: 10px 14px; margin-top: 16px; white-space: pre-line; }
  .muted { color: #444; font-size: 9.5pt; }
  .print { margin: 12px 0; }
  @media print { .print { display: none; } body { margin: 0; } }
`

export const paperResponse = (html: string) =>
  new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  })
