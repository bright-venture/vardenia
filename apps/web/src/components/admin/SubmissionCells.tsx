import Link from 'next/link'
import { cache } from 'react'
import type { DefaultServerCellComponentProps, Payload } from 'payload'
import { PAGE_LAYOUT_LABELS, isPageLayout, slotLabel, type Slot } from '@vardenia/core'
import { PHOTO_STEP_STATUSES } from '../../hooks/recordSubmissionHistory'
import { formatMoney } from '../../lib/place-payment-rules'
import { formatSubmissionReference } from '../../lib/submission-reference'
import { isBranchListing, isFreeBranch } from '../../lib/branch-kind'
import {
  STAGE_LABELS,
  STATUS_LABELS,
  WEBSITE_STAGE_LABELS,
  WEBSITE_STATUS_LABELS,
  STATUS_TONE,
  deadlineText,
  nextDeadline,
  type SubmissionRow,
  type Tone,
} from '../../lib/submission-queues'

/**
 * The Magazine Places columns of the Listings list (Task 11a): reference,
 * issue and page, status, payment stage, money, deadline, submitted.
 *
 * Server components: Payload renders list cells on the server and hands them
 * the whole row (`rowData`, depth 0), so each cell reads what it needs from
 * the row and nothing is fetched per row. The one lookup, the issue titles, is
 * one query per page render (React `cache`), not one per row.
 *
 * Styles are the admin's existing pills (app/(payload)/custom.css).
 */

type Props = DefaultServerCellComponentProps

interface Row {
  logo?: unknown
  heroImage?: unknown
  issue?: number | string | { id?: number | string; title?: string | null } | null
  listingNumber?: number | null
  pageLayout?: string | null
  submission?:
    | (SubmissionRow & {
        reference?: string | null
        submittedAt?: string | null
        plan?: string | null
        payment?: SubmissionRow['payment'] & {
          currency?: string | null
          price?: number | null
          received?: number | null
          refunded?: number | null
          stillToPay?: number | null
        }
      })
    | null
}

const PILL: Record<Tone, string> = {
  ok: 'vd-pill vd-pill--ok',
  warn: 'vd-pill vd-pill--warn',
  bad: 'vd-pill vd-pill--bad',
  off: 'vd-pill vd-pill--off',
  plain: 'vd-pill',
}

const muted: React.CSSProperties = {
  display: 'block',
  fontSize: '0.8rem',
  color: 'var(--theme-elevation-600)',
}

const shortDate = (at: Date) =>
  at.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Beirut',
  })

interface IssueInfo {
  title: string
  slots: Slot[]
}

/**
 * Every issue's title and slots, once per render. Titles and the slot table
 * only (no prices); this is a staff list, and the slots field is staff-only.
 */
const issueInfo = cache(async (payload: Payload): Promise<Map<string, IssueInfo>> => {
  const result = await payload.find({
    collection: 'issues',
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { title: true, slots: true },
  })
  return new Map(
    (result.docs as { id: number | string; title?: string | null; slots?: unknown }[]).map(
      (doc) => [
        String(doc.id),
        {
          title: doc.title ?? `Issue ${doc.id}`,
          slots: Array.isArray(doc.slots) ? (doc.slots as Slot[]) : [],
        },
      ],
    ),
  )
})

const row = (props: Props) => (props.rowData ?? {}) as Row

/** A paid extra branch is paid like the website form, but is a branch. */
const EXTRA_BRANCH_STATUS_LABELS: Record<string, string> = {
  awaiting_downpayment: 'Extra branch: awaiting payment',
  pending: 'Extra branch: in review',
}

/** The form listing that paid for this one, if a magazine form made it. */
const paidWithId = (data: unknown): number | null => {
  const value = (data as { paidWith?: unknown } | null)?.paidWith
  const id = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  return typeof id === 'number' && Number.isInteger(id) ? id : null
}

/**
 * VD-123. As the list's first column it is also the link to the listing:
 * Payload links the first column only in its own default cell, and a custom
 * cell replaces that, which left every row with nothing to click (only the
 * bulk Edit, which opens a field picker). A listing with no reference (one not
 * made by the form) shows "Open" so it can still be opened.
 */
export function ReferenceCell(props: Props) {
  const data = row(props) as Row & { id?: number | string }
  const reference = data.submission?.reference
  // A location a magazine form made (11 December 2026): paid on that form.
  const paidWith = paidWithId(data)
  const branch = isBranchListing(data as never)
  const text = reference ? (
    <span>
      <span className="vd-num">{reference}</span>
      {/* A paid extra branch has a reference for its Whish payment. */}
      {branch ? <span style={muted}>Extra branch</span> : null}
    </span>
  ) : branch ? (
    // Added by its owner from the dashboard (11 December 2026): not a form.
    <span>Branch</span>
  ) : paidWith !== null ? (
    <span>
      Paid on <span className="vd-num">{formatSubmissionReference(paidWith)}</span>
    </span>
  ) : null
  if (!props.link || data.id === undefined || data.id === null) return text
  const href =
    props.linkURL ??
    `${props.payload.config.routes.admin}/collections/${props.collectionSlug}${
      props.viewType === 'trash' ? '/trash' : ''
    }/${encodeURIComponent(String(data.id))}`
  return <Link href={href}>{text ?? 'Open'}</Link>
}

interface PlaceInfo {
  issue: string
  number: number | null
  layout: string | null
  position: number
}

/**
 * Every business's magazine places (1 December 2026), once per render: the
 * issue, number and layout of each, in the form's order. A staff list.
 */
const placesByBusiness = cache(async (payload: Payload): Promise<Map<string, PlaceInfo[]>> => {
  const result = await payload.find({
    collection: 'magazine-places',
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: {
      business: true,
      issue: true,
      listingNumber: true,
      releasedNumber: true,
      pageLayout: true,
      position: true,
    },
  } as never)
  const map = new Map<string, PlaceInfo[]>()
  for (const doc of result.docs as unknown as {
    business?: unknown
    issue?: unknown
    listingNumber?: number | null
    releasedNumber?: number | null
    pageLayout?: string | null
    position?: number | null
  }[]) {
    const business = String(
      typeof doc.business === 'object' && doc.business
        ? (doc.business as { id?: unknown }).id
        : doc.business,
    )
    const list = map.get(business) ?? []
    list.push({
      issue: String(
        typeof doc.issue === 'object' && doc.issue ? (doc.issue as { id?: unknown }).id : doc.issue,
      ),
      number: doc.listingNumber ?? null,
      layout: isPageLayout(doc.pageLayout) ? PAGE_LAYOUT_LABELS[doc.pageLayout] : null,
      position: doc.position ?? 1,
    })
    map.set(
      business,
      list.sort((a, b) => a.position - b.position),
    )
  }
  return map
})

/**
 * "Winter 2026", then the layout and where the number sits ("Half page", "Page
 * 62, position 3"). A listing made before layouts shows a dash for the layout
 * and its number as the page, as before. A form with magazine places shows
 * each place ("All Lebanon 2026 · No. 362"), up to three, then how many more.
 */
export async function IssuePageCell(props: Props) {
  const data = row(props) as Row & { id?: number | string }
  const places =
    data.id !== undefined ? (await placesByBusiness(props.payload)).get(String(data.id)) : undefined
  if (places && places.length > 0) {
    const issues = await issueInfo(props.payload)
    const shown = places.slice(0, 3)
    return (
      <span>
        {places.length === 1 ? '1 place' : `${places.length} places`}
        {shown.map((place, i) => (
          <span key={i} style={muted}>
            {issues.get(place.issue)?.title ?? `Issue ${place.issue}`}
            {place.number !== null ? ` · No. ${place.number}` : ' · given back'}
            {place.layout ? ` · ${place.layout}` : ''}
          </span>
        ))}
        {places.length > shown.length ? (
          <span style={muted}>and {places.length - shown.length} more</span>
        ) : null}
      </span>
    )
  }
  const { issue, listingNumber, pageLayout } = data
  const id = issue && typeof issue === 'object' ? issue.id : issue
  if (!id && !listingNumber) return null
  const info = id ? (await issueInfo(props.payload)).get(String(id)) : undefined
  let title: string | null = null
  if (issue && typeof issue === 'object' && issue.title) title = issue.title
  else if (id) title = info?.title ?? `Issue ${id}`
  const layout = isPageLayout(pageLayout) ? PAGE_LAYOUT_LABELS[pageLayout] : null
  const slot = listingNumber ? info?.slots.find((s) => s.number === listingNumber) : undefined
  const where = slot ? slotLabel(slot) : listingNumber ? `Page ${listingNumber}` : null
  return (
    <span>
      {title}
      <span style={muted}>{layout ?? '-'}</span>
      {where ? <span style={muted}>{where}</span> : null}
    </span>
  )
}

export function StatusCell(props: Props) {
  const submission = row(props).submission
  const status = submission?.status
  const paidWith = paidWithId(row(props))
  if (!status && paidWith !== null) {
    return <span className={PILL.plain}>Part of {formatSubmissionReference(paidWith)}</span>
  }
  if (!status) return null
  const kind =
    status === 'rejected' && submission?.rejectionKind === 'unpaid'
      ? 'did not pay the rest'
      : status === 'rejected' && submission?.rejectionKind === 'not_accepted'
        ? 'not accepted'
        : null
  // Sent with "I'll add photos later" and a photo still missing (4 December 2026).
  const data = row(props)
  const empty = (value: unknown) => value === null || value === undefined || value === ''
  const photosMissing =
    PHOTO_STEP_STATUSES.has(status) && (empty(data.logo) || empty(data.heroImage))
  return (
    <span>
      <span className={PILL[STATUS_TONE[status] ?? 'plain']}>
        {(submission?.plan === 'website'
          ? isBranchListing(data as never)
            ? EXTRA_BRANCH_STATUS_LABELS[status]
            : WEBSITE_STATUS_LABELS[status]
          : undefined) ??
          STATUS_LABELS[status] ??
          status}
      </span>
      {kind ? <span style={muted}>{kind}</span> : null}
      {photosMissing ? (
        <span style={{ display: 'block', marginTop: '0.25rem' }}>
          <span className={PILL.warn}>Photos missing</span>
        </span>
      ) : null}
    </span>
  )
}

export function StageCell(props: Props) {
  const stage = row(props).submission?.payment?.stage
  // A branch within the free allowance owes nothing (11 December 2026); a
  // paid extra branch keeps its payment stage below.
  if (isFreeBranch(row(props) as never) && row(props).submission?.status) {
    return <span className={PILL.ok}>Free branch</span>
  }
  if (!stage || !row(props).submission?.status) return null
  const tone: Tone =
    stage === 'refund_due'
      ? 'bad'
      : stage === 'fully_paid'
        ? 'ok'
        : stage === 'none'
          ? 'off'
          : 'plain'
  const website = row(props).submission?.plan === 'website'
  return (
    <span className={PILL[tone]}>
      {(website ? WEBSITE_STAGE_LABELS[stage] : undefined) ?? STAGE_LABELS[stage] ?? stage}
    </span>
  )
}

/** "$500 received", then "$500 still to pay" or "$500 to refund". */
export function MoneyCell(props: Props) {
  const submission = row(props).submission
  const payment = submission?.payment
  if (!submission?.status || !payment) return null
  const currency = payment.currency || 'USD'
  const received = Number(payment.received ?? 0)
  const refunded = Number(payment.refunded ?? 0)
  const stillToPay = Number(payment.stillToPay ?? 0)
  const owesUs = ['awaiting_downpayment', 'pending', 'accepted'].includes(submission.status)
  const second =
    payment.stage === 'refund_due'
      ? `${formatMoney(Math.max(0, received - refunded), currency)} to refund`
      : owesUs && stillToPay > 0
        ? `${formatMoney(stillToPay, currency)} still to pay`
        : null
  if (!received && !second) return null
  return (
    <span className="vd-num">
      {formatMoney(received, currency)} received
      {second ? <span style={muted}>{second}</span> : null}
    </span>
  )
}

/** Days left to the deadline that is running, overdue in red. */
export function DeadlineCell(props: Props) {
  const deadline = nextDeadline(row(props).submission)
  if (!deadline) return null
  const { text, tone } = deadlineText(deadline.at, new Date())
  return (
    <span>
      <span className={PILL[tone]}>{text}</span>
      <span style={muted}>
        {deadline.which === 'balance'
          ? 'The rest'
          : row(props).submission?.plan === 'website'
            ? 'Full payment'
            : 'Downpayment'}
        , {shortDate(deadline.at)}
      </span>
    </span>
  )
}

/** When the form that paid for a location was sent, read once per request. */
const formSentAt = cache(async (payload: Payload, id: number): Promise<string | null> => {
  const doc = (await payload
    .findByID({
      collection: 'businesses',
      id,
      depth: 0,
      draft: true,
      overrideAccess: true,
      select: { submission: { submittedAt: true } } as never,
    })
    .catch(() => null)) as { submission?: { submittedAt?: unknown } } | null
  const at = doc?.submission?.submittedAt
  return typeof at === 'string' ? at : null
})

export async function SubmittedCell(props: Props) {
  // A location a magazine form made (11 December 2026) was sent with that
  // form: the form's date.
  const paidWith = paidWithId(row(props))
  const raw =
    row(props).submission?.submittedAt ??
    (paidWith !== null && props.payload ? await formSentAt(props.payload, paidWith) : null)
  if (!raw) return null
  const at = new Date(raw)
  return Number.isNaN(at.getTime()) ? null : <span>{shortDate(at)}</span>
}
