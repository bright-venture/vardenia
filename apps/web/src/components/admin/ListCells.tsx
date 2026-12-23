'use client'

import Link from 'next/link'
import type { DefaultCellComponentProps } from 'payload'

/**
 * Cells for the admin lists, where Payload's defaults print the raw value.
 *
 * A tick box printed "true", a fee printed "64", a rating printed "5", and the
 * tier printed its whole explanation, "Silver (magazine page, website
 * included)", on two lines in every row. Each of these says the same thing the
 * way a person reads it. Styles are in app/(payload)/custom.css.
 */

type Props = DefaultCellComponentProps

/** "Platinum", "Gold", "Silver" or "Bronze", the higher rungs marked out. */
export function TierCell({ cellData }: Props) {
  const tier = String(cellData ?? '')
  if (!tier) return null
  const name = tier.charAt(0).toUpperCase() + tier.slice(1)
  const pill =
    tier === 'platinum' || tier === 'gold'
      ? 'vd-pill vd-pill--warn'
      : tier === 'silver'
        ? 'vd-pill vd-pill--ok'
        : 'vd-pill'
  return (
    <span className="vd-cell-pills">
      <span className={pill}>{name}</span>
    </span>
  )
}

/** "$64.00". */
export function MoneyCell({ cellData }: Props) {
  if (cellData === null || cellData === undefined || cellData === '') return null
  const amount = Number(cellData)
  if (!Number.isFinite(amount)) return null
  return (
    <span className="vd-num">
      ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </span>
  )
}

/** A QR code that still works, or one retired from service. */
export function ActiveCell({ cellData }: Props) {
  return cellData === false ? (
    <span className="vd-pill vd-pill--off">Retired</span>
  ) : (
    <span className="vd-pill vd-pill--ok">Active</span>
  )
}

/**
 * A booking the team has to settle (9 December 2026): the guest and the venue
 * disagree, or the guest reported a problem with the bill. Nothing at all when
 * there is no dispute, so the rows that need someone stand out.
 */
export function DisputedCell({ cellData }: Props) {
  return cellData === true ? <span className="vd-pill vd-pill--warn">Needs review</span> : null
}

/** An error someone has dealt with, or one still open. */
export function ResolvedCell({ cellData }: Props) {
  return cellData === true ? (
    <span className="vd-pill vd-pill--ok">Fixed</span>
  ) : (
    <span className="vd-pill vd-pill--bad">Open</span>
  )
}

/**
 * "★★★★☆", with the number for a screen reader. Inside a listing's folder the
 * Listing column is hidden, so this one comes first and has to be the link to
 * the review: Payload draws that link only in its own cell. Without it a review
 * could not be opened, so not approved (23 December 2026).
 */
export function StarsCell({ cellData, link, linkURL, collectionSlug, rowData }: Props) {
  const stars = Math.max(0, Math.min(5, Math.round(Number(cellData) || 0)))
  const text = (
    <span role="img" className="vd-review__stars vd-cell-stars" aria-label={`${stars} out of 5`}>
      {'★'.repeat(stars)}
      <span className="vd-review__stars-off">{'★'.repeat(5 - stars)}</span>
    </span>
  )
  const id = (rowData as { id?: number | string } | undefined)?.id
  if (!link || id === undefined || id === null) return text
  const href = linkURL ?? `/admin/collections/${collectionSlug}/${encodeURIComponent(String(id))}`
  return <Link href={href}>{text}</Link>
}
