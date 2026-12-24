import { headers as nextHeaders } from 'next/headers'
import { getPayload } from 'payload'
import {
  canDispute,
  statementState,
  type BaseSource,
  type DisputeOutcome,
  type StatementState,
  type StatementStatus,
} from '@vardenia/core'
import config from '../payload.config'
import { BUSINESS_USER_COLLECTION } from '../access/index'
import { statementGuestNames } from './statement-guests'

/**
 * A partner's own statements, for the dashboard.
 *
 * Read as the signed-in owner with access enforced, so the collection's rule is
 * the boundary: the businesses they manage, never a draft. Nothing here widens
 * that. The state and whether each line can still be questioned are worked out
 * here, on one clock, rather than in the page.
 */

export interface OwnerStatementLine {
  id: string
  day: string
  reference: string
  /** The guest as first name and last initial, "Rania H."; empty when unknown. */
  guest: string
  /** What the guest spent, which the rate is taken of. */
  base: number
  /** Whose figure that is; empty on lines from before receipts. */
  baseFrom: BaseSource | ''
  /** Percent. */
  rate: number
  amount: number
  disputeOutcome: DisputeOutcome
  /** What the venue wrote when it questioned the line, shown back to it. */
  disputeReason: string
  canDispute: boolean
}

export interface OwnerStatement {
  id: number
  number: string
  period: string
  venue: string
  state: StatementState
  subtotal: number
  vatRate: number
  vat: number
  total: number
  dueAt: string | null
  disputeUntil: string | null
  /** The seven days to question a line are over. */
  disputeClosed: boolean
  paidAt: string | null
  lines: OwnerStatementLine[]
}

interface Doc {
  id: number
  number?: string | null
  period?: string | null
  status: StatementStatus
  business?: { name?: string | null } | number | null
  subtotal?: number | null
  vatRate?: number | null
  vat?: number | null
  total?: number | null
  dueAt?: string | null
  disputeUntil?: string | null
  paidAt?: string | null
  lines?:
    | {
        id?: string | null
        booking?: { id?: number | string | null } | number | string | null
        day?: string | null
        reference?: string | null
        base?: number | null
        baseFrom?: BaseSource | null
        rate?: number | null
        amount?: number | null
        disputeOutcome?: DisputeOutcome | null
        disputeReason?: string | null
      }[]
    | null
}

const bookingIdOf = (line: NonNullable<Doc['lines']>[number]): string | null => {
  const booking = line.booking
  const id = typeof booking === 'object' && booking !== null ? booking.id : booking
  return typeof id === 'number' || typeof id === 'string' ? String(id) : null
}

const bookingIdsOf = (docs: Doc[]): string[] => [
  ...new Set(
    docs.flatMap((doc) => (doc.lines ?? []).map(bookingIdOf).filter((id): id is string => !!id)),
  ),
]

function shape(doc: Doc, now: Date, guests: Map<string, string>): OwnerStatement {
  return {
    id: doc.id,
    number: doc.number ?? '',
    period: doc.period ?? '',
    venue: typeof doc.business === 'object' && doc.business ? (doc.business.name ?? '') : '',
    state: statementState(doc, now),
    subtotal: Number(doc.subtotal ?? 0),
    vatRate: Number(doc.vatRate ?? 0),
    vat: Number(doc.vat ?? 0),
    total: Number(doc.total ?? 0),
    dueAt: doc.dueAt ?? null,
    disputeUntil: doc.disputeUntil ?? null,
    disputeClosed: !!doc.disputeUntil && new Date(doc.disputeUntil) < now,
    paidAt: doc.paidAt ?? null,
    lines: (doc.lines ?? []).map((line) => ({
      id: line.id ?? '',
      day: line.day ?? '',
      reference: line.reference ?? '',
      guest: guests.get(bookingIdOf(line) ?? '') ?? '',
      base: Number(line.base ?? 0),
      baseFrom: line.baseFrom ?? '',
      rate: Number(line.rate ?? 0),
      amount: Number(line.amount ?? 0),
      disputeOutcome: line.disputeOutcome ?? 'none',
      disputeReason: line.disputeReason ?? '',
      canDispute: canDispute(doc, line, now),
    })),
  }
}

async function ownerUser() {
  const payload = await getPayload({ config })
  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })
  const user = auth.user
  if (!user || user.collection !== BUSINESS_USER_COLLECTION) return null
  return { payload, user }
}

export async function ownerStatements(
  /** Only these listings (the dashboard's chosen place, lib/partner-place). */
  places?: readonly (string | number)[],
): Promise<OwnerStatement[]> {
  const session = await ownerUser()
  if (!session) return []

  const result = await session.payload.find({
    collection: 'statements',
    ...(places && places.length > 0 ? { where: { business: { in: [...places] } } } : {}),
    depth: 1,
    limit: 60,
    sort: '-period',
    overrideAccess: false,
    user: session.user,
  })
  const now = new Date()
  const docs = result.docs as unknown as Doc[]
  const guests = await statementGuestNames(session.payload, bookingIdsOf(docs))
  return docs.map((doc) => shape(doc, now, guests))
}

export async function ownerStatement(id: number): Promise<OwnerStatement | null> {
  if (!Number.isInteger(id)) return null
  const session = await ownerUser()
  if (!session) return null

  // findByID with access enforced throws on a statement the owner may not read,
  // which is the same answer as one that does not exist.
  const doc = await session.payload
    .findByID({ collection: 'statements', id, depth: 1, overrideAccess: false, user: session.user })
    .catch(() => null)
  if (!doc) return null
  const guests = await statementGuestNames(session.payload, bookingIdsOf([doc as unknown as Doc]))
  return shape(doc as unknown as Doc, new Date(), guests)
}

/**
 * Whether these listings have any statement the partner can see (not a draft),
 * 15 December 2026. Keeps the Statements tab for a place that can no longer
 * book but still has statements, so its history and anything left to pay stay
 * in reach (lib/partner-tabs).
 */
export async function ownerHasStatements(places: readonly (string | number)[]): Promise<boolean> {
  if (places.length === 0) return false
  const session = await ownerUser()
  if (!session) return false
  const { totalDocs } = await session.payload
    .count({
      collection: 'statements',
      where: { and: [{ business: { in: [...places] } }, { status: { not_equals: 'draft' } }] },
      overrideAccess: false,
      user: session.user,
    })
    .catch(() => ({ totalDocs: 0 }))
  return totalDocs > 0
}
