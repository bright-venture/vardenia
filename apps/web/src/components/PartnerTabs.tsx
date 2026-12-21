'use client'

import { usePathname } from 'next/navigation'
import { Link } from '../i18n/routing'
import {
  CalendarDays,
  Store,
  SquarePen,
  ScanLine,
  ReceiptText,
  BedDouble,
  MapPin,
  Blocks,
} from 'lucide-react'
import styles from './PartnerTabs.module.css'

/**
 * The sections of the dashboard.
 *
 * # Why this is a client component when almost nothing here is
 *
 * Only to know which tab is current. A server layout cannot read the pathname,
 * and the alternative - passing it down from each page - means every new page
 * has to remember to, which is the kind of thing that gets forgotten and shows
 * up as no tab looking selected.
 *
 * On narrow screens all four destinations stay visible in a two-column grid.
 * A horizontally scrolling row hid the current section when arriving directly
 * on Statements. Desktop keeps the familiar single row without moving focus
 * or scrolling the page on hydration.
 */

export function PartnerTabs({
  bookings,
  listing,
  scans,
  statements,
  rooms,
  branches,
  addOns,
  details,
}: {
  /**
   * Bookings and Statements are left out for an owner whose every listing is a
   * restaurant with booking off (Task 6, lib/partner-tabs); otherwise passed
   * as before.
   */
  bookings?: string
  listing: string
  scans: string
  statements?: string
  /** Shown only to a partner with a hotel. */
  rooms?: string
  /** Shown to a partner with a listing that can have branches (core canHaveBrand). */
  branches?: string
  /** Restaurant owners: what they can add (brands and branches PRD, 11 Dec 2026). */
  addOns?: string
  /** Edit listing details, under the listing path; shown to a partner with a listing. */
  details?: string
}) {
  const pathname = usePathname()

  /**
   * Matched on the ending rather than on equality, because the locale prefix is
   * `as-needed`: the same tab is `/partner/listing` in English and
   * `/ar/partner/listing` in Arabic. Comparing whole paths would leave the
   * Arabic dashboard with nothing highlighted.
   */
  const onDetails = /\/partner\/listing\/details(\/|$)/.test(pathname)
  const onListing = /\/partner\/listing(\/|$)/.test(pathname) && !onDetails
  const onScans = /\/partner\/scans(\/|$)/.test(pathname)
  // Includes a single statement, /partner/statements/12, so the tab stays lit there.
  const onStatements = /\/partner\/statements(\/|$)/.test(pathname)
  const onRooms = /\/partner\/rooms(\/|$)/.test(pathname)
  const onBranches = /\/partner\/branches(\/|$)/.test(pathname)
  const onAddOns = /\/partner\/add-ons(\/|$)/.test(pathname)

  return (
    <nav className={`${styles.navigation} partner-links`} aria-label={bookings ?? listing}>
      {bookings ? (
        <Tab
          href="/partner"
          active={
            !onListing &&
            !onDetails &&
            !onScans &&
            !onStatements &&
            !onRooms &&
            !onBranches &&
            !onAddOns
          }
        >
          {bookings}
        </Tab>
      ) : null}
      <Tab href="/partner/listing" active={onListing}>
        {listing}
      </Tab>
      {details ? (
        <Tab href="/partner/listing/details" active={onDetails}>
          {details}
        </Tab>
      ) : null}
      <Tab href="/partner/scans" active={onScans}>
        {scans}
      </Tab>
      {statements ? (
        <Tab href="/partner/statements" active={onStatements}>
          {statements}
        </Tab>
      ) : null}
      {rooms ? (
        <Tab href="/partner/rooms" active={onRooms}>
          {rooms}
        </Tab>
      ) : null}
      {branches ? (
        <Tab href="/partner/branches" active={onBranches}>
          {branches}
        </Tab>
      ) : null}
      {addOns ? (
        <Tab href="/partner/add-ons" active={onAddOns}>
          {addOns}
        </Tab>
      ) : null}
    </nav>
  )
}

const icons: Record<string, typeof Store> = {
  '/partner': CalendarDays,
  '/partner/listing': Store,
  '/partner/listing/details': SquarePen,
  '/partner/scans': ScanLine,
  '/partner/statements': ReceiptText,
  '/partner/rooms': BedDouble,
  '/partner/branches': MapPin,
  '/partner/add-ons': Blocks,
}

function Tab({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: React.ReactNode
}) {
  const Icon = icons[href] ?? Store
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className="focus-visible:outline-gold-500 inline-flex min-h-11 items-center gap-3 text-sm focus-visible:outline"
    >
      <Icon size={18} strokeWidth={1.65} aria-hidden />
      {children}
    </Link>
  )
}
