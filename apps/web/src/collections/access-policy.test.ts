import { describe, expect, it } from 'vitest'
import type { Access, CollectionConfig, Field, FieldAccess } from 'payload'
import { PARTNER_EDITABLE_BOOKING_KEYS } from '@vardenia/core'
import { Businesses } from './Businesses'
import { Articles } from './Articles'
import { Issues } from './Issues'
import { Media } from './Media'
import { Users } from './Users'
import { QrCodes } from './QrCodes'
import { ScanEvents } from './ScanEvents'
import { BusinessUsers } from './BusinessUsers'
import { Customers } from './Customers'
import { Bookings } from './Bookings'
import { Reviews } from './Reviews'
import { Closures } from './Closures'

/**
 * The access *policy*, as opposed to the access *helpers*.
 *
 * access/index.test.ts proves isStaff and friends answer correctly. It cannot
 * prove a collection wires the right one in the right place, and that is where
 * the damage actually comes from: a field added to the Commercial tab without
 * field-level read access is serialised into every anonymous /api/businesses
 * response, and nothing about the admin UI would look wrong.
 *
 * These read the real exported configs, so they fail when someone changes the
 * policy rather than when someone changes an implementation detail.
 *
 * What this does NOT do is issue a real HTTP request against a running Payload
 * with a database behind it. That is the only way to prove the serialiser
 * honours these settings end to end, and it needs a test database. Until then
 * this asserts the configuration is what we believe it is.
 */

const admin = { id: 1, collection: 'users', roles: ['admin'] }
const staff = { id: 2, collection: 'users', roles: ['staff'] }

const ctx = (user: unknown, extra: Record<string, unknown> = {}) =>
  ({ req: { user }, ...extra }) as unknown as Parameters<Access>[0]

const fieldCtx = (user: unknown) => ctx(user) as unknown as Parameters<FieldAccess>[0]

const nameOf = (field: Field): string | undefined => ('name' in field ? field.name : undefined)

/** Pull the named tab out of a tabbed collection, or fail loudly. */
function tabFields(config: CollectionConfig, label: string): Field[] {
  for (const field of config.fields) {
    if (field.type !== 'tabs') continue
    const tab = field.tabs.find((candidate) => 'label' in candidate && candidate.label === label)
    if (tab) return tab.fields
  }
  throw new Error(`No "${label}" tab found in ${config.slug}`)
}

function fieldNamed(fields: Field[], name: string): Field {
  const found = fields.find((field) => nameOf(field) === name)
  if (!found) throw new Error(`No field named "${name}"`)
  return found
}

// ---------------------------------------------------------------------------

/**
 * The one that matters most.
 *
 * Anything in this tab is commercial. Two fields are deliberately public - the
 * site renders a tier badge and a verified tick, and the tier is what the home
 * page band queries and every listing grid sorts on, as an anonymous visitor -
 * and everything else must carry
 * field-level read access. Adding a field here without one is the exact mistake
 * this exists to catch, so the allowlist is explicit: a new field fails this
 * test until someone decides, in writing, which side it belongs on.
 */
describe('Businesses: the Commercial tab', () => {
  const PUBLICLY_READABLE = new Set(['tier', 'verified'])

  const fields = tabFields(Businesses, 'Commercial')

  it('has fields to check, so a rename cannot silently empty this suite', () => {
    expect(fields.length).toBeGreaterThanOrEqual(6)
  })

  it.each(fields.map((f) => nameOf(f) ?? '<unnamed>'))(
    '%s is either on the public allowlist or unreadable by the public',
    (name) => {
      if (PUBLICLY_READABLE.has(name)) return

      const field = fieldNamed(fields, name)
      const read = 'access' in field ? field.access?.read : undefined

      expect(read, `${name} is in the Commercial tab with no field-level read rule`).toBeDefined()
      expect(read!(fieldCtx(null))).toBe(false)
      expect(read!(fieldCtx(staff))).toBe(true)
    },
  )

  /**
   * The tab carries `admin.condition`, which hides it in the UI. That is
   * cosmetic: REST and GraphQL keep serialising the fields regardless. If the
   * condition were ever mistaken for the protection, deleting the field-level
   * rules would look harmless.
   */
  it('does not rely on admin.condition to keep contract data private', () => {
    const notes = fieldNamed(fields, 'internalNotes')
    const read = 'access' in notes ? notes.access?.read : undefined

    expect(read).toBeDefined()
    expect(read!(fieldCtx(null))).toBe(false)
  })

  it('lets only an admin change tier and verified', () => {
    for (const name of ['tier', 'verified']) {
      const field = fieldNamed(fields, name)
      const update = 'access' in field ? field.access?.update : undefined

      expect(update, `${name} should be admin-only to update`).toBeDefined()
      expect(update!(fieldCtx(staff))).toBe(false)
      expect(update!(fieldCtx(admin))).toBe(true)
    }
  })
})

/**
 * Locked on edit and not on create was a way round the lock: a staff member
 * could make a listing that started out gold, verified or on a booking fee,
 * or duplicate one that was. Denied on create, each falls back to its default.
 */
describe('Businesses: commercial values on a new listing', () => {
  const fields = tabFields(Businesses, 'Commercial')

  it.each(['tier', 'verified', 'commission'])('%s is admin-only on create', (name) => {
    const field = fieldNamed(fields, name)
    const create = 'access' in field ? field.access?.create : undefined

    expect(create, `${name} should be admin-only on create`).toBeDefined()
    expect(create!(fieldCtx(staff))).toBe(false)
    expect(create!(fieldCtx(admin))).toBe(true)
  })
})

/**
 * Staff make and edit codes. Switching one off once it is printed sends every
 * reader holding that paper to the "moved" page, so that part is the admin's.
 */
describe('QrCodes: switching a code off', () => {
  const active = fieldNamed(QrCodes.fields, 'active')
  const update = ('access' in active ? active.access?.update : undefined)!
  const withDoc = (user: unknown, doc: Record<string, unknown>) =>
    ({ req: { user }, doc }) as unknown as Parameters<FieldAccess>[0]

  it('is open to staff before the code is printed', () => {
    expect(update(withDoc(staff, { scanCount: 0, issue: null }))).toBe(true)
  })

  it('is for an admin once the code is scanned or given an issue', () => {
    expect(update(withDoc(staff, { scanCount: 3, issue: null }))).toBe(false)
    expect(update(withDoc(staff, { scanCount: 0, issue: 1 }))).toBe(false)
    expect(update(withDoc(admin, { scanCount: 3, issue: 1 }))).toBe(true)
  })
})

// ---------------------------------------------------------------------------

/**
 * The public rule for listings: published and not in a coming-soon category
 * (core COMING_SOON_CATEGORIES, 25 November 2026).
 */
const PUBLIC_LISTINGS = {
  and: [
    { _status: { equals: 'published' } },
    { deletedAt: { exists: false } },
    { category: { not_in: ['transportation', 'weddings', 'other'] } },
  ],
}

describe('collection read access', () => {
  it('hides unpublished listings and articles from the public', () => {
    for (const config of [Businesses, Articles]) {
      const read = config.access?.read
      expect(read, `${config.slug} has no read rule`).toBeDefined()
      expect(read!(ctx(null)), `${config.slug} should constrain anonymous reads`).toEqual(
        config === Businesses ? PUBLIC_LISTINGS : { _status: { equals: 'published' } },
      )
      expect(read!(ctx(staff))).toBe(true)
    }
  })

  it('keeps issues public, which the printed magazine depends on', () => {
    expect(Issues.access?.read!(ctx(null))).toBe(true)
  })

  /**
   * Media stays public for everything the team uploaded and everything a page
   * uses. Only a partner's upload that is on no page yet is held back (Task 3).
   */
  it('keeps team media and attached media public, business-form photos not', () => {
    expect(Media.access?.read!(ctx(null))).toEqual({
      or: [
        {
          and: [
            { uploadedBy: { exists: false } },
            { or: [{ fromForm: { equals: false } }, { fromForm: { exists: false } }] },
          ],
        },
        { attached: { equals: true } },
      ],
    })
    expect(Media.access?.read!(ctx(staff))).toBe(true)
  })

  it('keeps QR codes, scan events and users staff-only', () => {
    for (const config of [QrCodes, ScanEvents, Users]) {
      const read = config.access?.read
      expect(read!(ctx(null)), `${config.slug} must not be publicly readable`).toBe(false)
      expect(read!(ctx(staff))).toBe(true)
    }
  })
})

describe('collection write access', () => {
  it('refuses every anonymous write across every collection', () => {
    const all = [
      Businesses,
      Articles,
      Issues,
      Media,
      Users,
      BusinessUsers,
      Customers,
      QrCodes,
      ScanEvents,
    ]

    for (const config of all) {
      for (const action of ['create', 'update', 'delete'] as const) {
        const rule = config.access?.[action]
        expect(rule, `${config.slug}.${action} has no rule`).toBeDefined()
        expect(rule!(ctx(null, { id: 1 })), `${config.slug}.${action} allowed anonymously`).toBe(
          false,
        )
      }
    }
  })

  it('reserves deleting an issue or a QR code for an admin', () => {
    for (const config of [Issues, QrCodes]) {
      expect(config.access?.delete!(ctx(staff))).toBe(false)
      expect(config.access?.delete!(ctx(admin))).toBe(true)
    }
  })
})

/**
 * Scan counts are the evidence behind a renewal conversation. The app writes
 * them through the local API, which bypasses access control by design; nothing
 * arriving over HTTP should be able to add or edit one, including an admin.
 */
describe('ScanEvents are append-only from the outside', () => {
  it.each([null, staff, admin])('refuses create and update for %o', (user) => {
    expect(ScanEvents.access?.create!(ctx(user))).toBe(false)
    expect(ScanEvents.access?.update!(ctx(user))).toBe(false)
  })

  it('still lets an admin delete, for corrections and test data', () => {
    expect(ScanEvents.access?.delete!(ctx(admin))).toBe(true)
    expect(ScanEvents.access?.delete!(ctx(staff))).toBe(false)
  })
})

/**
 * Nobody promotes themselves. `roles` is the field that decides everything else
 * in this file, so it is admin-only at the field level - a staff user editing
 * their own profile can change their phone number, not their powers.
 */
describe('Users', () => {
  const roles = fieldNamed(Users.fields, 'roles')
  const rolesAccess = 'access' in roles ? roles.access : undefined

  it('lets only an admin grant a role', () => {
    expect(rolesAccess?.update).toBeDefined()
    expect(rolesAccess!.update!(fieldCtx(staff))).toBe(false)
    expect(rolesAccess!.update!(fieldCtx(admin))).toBe(true)
  })

  it('lets only an admin set roles at creation', () => {
    expect(rolesAccess?.create).toBeDefined()
    expect(rolesAccess!.create!(fieldCtx(staff))).toBe(false)
    expect(rolesAccess!.create!(fieldCtx(admin))).toBe(true)
  })

  it('lets a staff user edit their own profile and nobody elses', () => {
    const update = Users.access!.update!

    expect(update(ctx(staff, { id: staff.id }))).toBe(true)
    expect(update(ctx(staff, { id: 999 }))).toBe(false)
    expect(update(ctx(admin, { id: 999 }))).toBe(true)
    expect(update(ctx(null, { id: 999 }))).toBe(false)
  })

  it('never lets a customer or a partner edit the team member who shares their id', () => {
    const update = Users.access!.update!

    expect(update(ctx({ id: staff.id, collection: 'customers' }, { id: staff.id }))).toBe(false)
    expect(
      update(
        ctx({ id: admin.id, collection: 'business-users', businesses: [7] }, { id: admin.id }),
      ),
    ).toBe(false)
  })

  it('has no default role, so an account cannot be created with implicit powers', () => {
    expect('defaultValue' in roles ? roles.defaultValue : undefined).toBeUndefined()
  })
})

/**
 * Print run is how many copies were printed. It is the denominator in scans per
 * thousand copies, and it is commercially sensitive.
 */
describe('Issues', () => {
  it('keeps the print run away from the public API', () => {
    const printRun = fieldNamed(Issues.fields, 'printRun')
    const read = 'access' in printRun ? printRun.access?.read : undefined

    expect(read).toBeDefined()
    expect(read!(fieldCtx(null))).toBe(false)
    expect(read!(fieldCtx(staff))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// The account collections
// ---------------------------------------------------------------------------

/**
 * Two auth collections beyond staff, and the risk they introduce is the same in
 * both: a rule that says "any logged-in user" instead of "this user". That reads
 * as a permission check and behaves as a directory listing.
 */
describe('account collections', () => {
  const owner = { id: 20, collection: 'business-users', businesses: [7] }
  const customer = { id: 21, collection: 'customers' }

  it.each([
    ['business-users', BusinessUsers],
    ['customers', Customers],
  ])('%s is never readable anonymously', (_slug, config) => {
    expect(config.access?.read!(ctx(null))).toBe(false)
  })

  it.each([
    ['business-users', BusinessUsers, { id: 20, collection: 'business-users', businesses: [7] }],
    ['customers', Customers, { id: 21, collection: 'customers' }],
  ])('%s constrains a signed-in account to its own row', (_slug, config, user) => {
    expect(config.access?.read!(ctx(user))).toEqual({ id: { equals: user.id } })
  })

  /**
   * Customers and partners are numbered separately from 1. A customer whose id
   * matches a partner's must get nothing from the partner collection, and the
   * other way round, on read and on update.
   */
  it.each([
    ['business-users', BusinessUsers, { id: 20, collection: 'customers' }],
    ['customers', Customers, { id: 21, collection: 'business-users', businesses: [7] }],
  ])(
    '%s gives nothing to an account from the other collection with the same id',
    (_slug, config, user) => {
      expect(config.access?.read!(ctx(user))).toBe(false)
      expect(config.access?.update!(ctx(user))).toBe(false)
    },
  )

  /**
   * Neither account type may create its own login. Owners are made by staff
   * during onboarding, and customer sign-up stays closed until verification,
   * a shared rate limiter and CSRF exist. See the note in Customers.ts.
   */
  it.each([
    ['business-users', BusinessUsers],
    ['customers', Customers],
  ])('%s cannot be created by the public or by account holders', (_slug, config) => {
    const create = config.access?.create
    expect(create!(ctx(null))).toBe(false)
    expect(create!(ctx(owner))).toBe(false)
    expect(create!(ctx(customer))).toBe(false)
    expect(create!(ctx(staff))).toBe(true)
  })

  /**
   * The field that decides everything else.
   *
   * `businesses` is what every ownership check reads, so write access to it is
   * write access to every listing on the site. An owner can update their own
   * record - name, password - and that same endpoint must not let them append a
   * business they have never seen.
   */
  it('lets only staff write the businesses relationship', () => {
    /**
     * Narrowed by hand rather than with `Extract<Field, { name: string }>`,
     * which still admits UIField - a field type that has a name and no access
     * rules at all, so the union has no `access` property to read.
     */
    const field = BusinessUsers.fields.find((f) => 'name' in f && f.name === 'businesses') as
      { access?: { create?: FieldAccess; update?: FieldAccess } } | undefined

    expect(field, 'businesses field is missing').toBeDefined()

    for (const action of ['create', 'update'] as const) {
      const rule = field!.access?.[action]
      expect(rule, `businesses.${action} has no rule`).toBeDefined()
      expect(rule!(fieldCtx(owner)), `an owner must not ${action} their own businesses`).toBe(false)
      expect(rule!(fieldCtx(customer))).toBe(false)
      expect(rule!(fieldCtx(null))).toBe(false)
      expect(rule!(fieldCtx(staff))).toBe(true)
    }
  })
})

/**
 * Listings gained an owner clause. The public rule must be unchanged by it -
 * this is the read path every anonymous visitor takes.
 */
describe('Businesses read access with owners in play', () => {
  it('still constrains the public to published listings', () => {
    expect(Businesses.access?.read!(ctx(null))).toEqual(PUBLIC_LISTINGS)
  })

  it('gives an owner their own listings on top of the published ones', () => {
    const owner = { id: 20, collection: 'business-users', businesses: [7] }
    expect(Businesses.access?.read!(ctx(owner))).toEqual({
      or: [PUBLIC_LISTINGS, { id: { in: [7] } }],
    })
  })

  /**
   * Since Task 3 an owner updates their own listings - only those rows, as a
   * query, and only the allow-listed fields (hooks/guardPartnerListingWrite).
   * Creating and deleting a listing stay with the team.
   */
  it('gives owners update on their own rows only, and no create or delete', () => {
    const owner = { id: 20, collection: 'business-users', businesses: [7] }
    expect(Businesses.access?.update!(ctx(owner))).toEqual({ id: { in: [7] } })
    for (const action of ['create', 'delete'] as const) {
      expect(Businesses.access?.[action]!(ctx(owner)), `owner should not ${action}`).toBe(false)
    }
  })
})

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

/**
 * Three parties see a booking and each must see a different slice of them. The
 * failure mode is not a crash: it is a restaurant reading another restaurant's
 * covers, or a customer listing strangers' reservations.
 *
 * Every rule below returns a query constraint rather than a boolean, which is
 * the part that matters. A boolean would let a customer call /api/bookings and
 * learn how many bookings exist from the total count while seeing none.
 */
describe('Bookings access', () => {
  const owner = { id: 20, collection: 'business-users', businesses: [7, 9] }
  const otherOwner = { id: 21, collection: 'business-users', businesses: [8] }
  const customer = { id: 30, collection: 'customers' }

  it('is never readable anonymously', () => {
    expect(Bookings.access?.read!(ctx(null))).toBe(false)
  })

  it('gives staff everything', () => {
    expect(Bookings.access?.read!(ctx(staff))).toBe(true)
  })

  it('scopes an owner to the businesses they manage', () => {
    expect(Bookings.access?.read!(ctx(owner))).toEqual({ business: { in: [7, 9] } })
    expect(Bookings.access?.read!(ctx(otherOwner))).toEqual({ business: { in: [8] } })
  })

  it('scopes a customer to their own bookings', () => {
    expect(Bookings.access?.read!(ctx(customer))).toEqual({ customer: { equals: 30 } })
  })

  /**
   * An owner attached to no business sees nothing, rather than everything. This
   * is the direction an empty list has to fail in - `{ business: { in: [] } }`
   * would be a constraint matching nothing too, but returning false is
   * unambiguous.
   */
  it('shows nothing to an owner with no businesses', () => {
    const unattached = { id: 22, collection: 'business-users', businesses: [] }
    expect(Bookings.access?.read!(ctx(unattached))).toBe(false)
  })

  /** A customer with a forged businesses array is still just a customer. */
  it('does not let a customer inherit an owner scope', () => {
    const forged = { id: 31, collection: 'customers', businesses: [7] }
    expect(Bookings.access?.read!(ctx(forged))).toEqual({ customer: { equals: 31 } })
  })

  it('applies the same scoping to updates', () => {
    expect(Bookings.access?.update!(ctx(owner))).toEqual({ business: { in: [7, 9] } })
    expect(Bookings.access?.update!(ctx(customer))).toEqual({ customer: { equals: 30 } })
    expect(Bookings.access?.update!(ctx(null))).toBe(false)
  })

  /**
   * Creating is staff-only until there is an endpoint that checks availability
   * and inserts capacity-safely as one unit. A create through the REST API
   * carries whatever fields the caller sends.
   */
  it('lets only staff create', () => {
    expect(Bookings.access?.create!(ctx(staff))).toBe(true)
    expect(Bookings.access?.create!(ctx(owner))).toBe(false)
    expect(Bookings.access?.create!(ctx(customer))).toBe(false)
    expect(Bookings.access?.create!(ctx(null))).toBe(false)
  })

  /**
   * A cancelled booking is part of the record - it is what a dispute about a
   * no-show fee is argued from - so cancelling sets a status rather than
   * removing a row.
   */
  it('reserves deletion for an admin', () => {
    expect(Bookings.access?.delete!(ctx(admin))).toBe(true)
    expect(Bookings.access?.delete!(ctx(staff))).toBe(false)
    expect(Bookings.access?.delete!(ctx(owner))).toBe(false)
    expect(Bookings.access?.delete!(ctx(customer))).toBe(false)
  })

  /** The customer must never read what the business wrote about them. */
  it('keeps internal notes away from customers and owners', () => {
    const field = Bookings.fields.find((f) => 'name' in f && f.name === 'internalNotes') as
      { access?: { read?: FieldAccess } } | undefined

    expect(field?.access?.read).toBeDefined()
    expect(field!.access!.read!(fieldCtx(customer))).toBe(false)
    expect(field!.access!.read!(fieldCtx(owner))).toBe(false)
    expect(field!.access!.read!(fieldCtx(null))).toBe(false)
    expect(field!.access!.read!(fieldCtx(staff))).toBe(true)
  })
})

/**
 * Booking rules belong to us, not to the business. Capacity is the number both
 * the availability check and the database trigger read, so an owner able to
 * raise it could accept more covers than the room holds.
 *
 * Restaurant booking (4 December 2026): the owner may switch booking on or off
 * and set the two restaurant settings (core PARTNER_EDITABLE_BOOKING_KEYS).
 * Every other key, auto-confirm and capacity above all, stays staff-only.
 */
describe('Businesses: the booking rules group', () => {
  const group = Businesses.fields
    .flatMap((f) => (f.type === 'tabs' ? f.tabs.flatMap((t) => t.fields) : [f]))
    .find((f) => 'name' in f && f.name === 'booking') as { fields: Field[] } | undefined
  // Named fields, looking through rows.
  const flat = (fields: Field[]): Field[] =>
    fields.flatMap((f) => ('name' in f ? [f] : 'fields' in f ? flat(f.fields as Field[]) : []))
  const subFields = () =>
    flat(group!.fields) as (Field & {
      name: string
      access?: { create?: FieldAccess; update?: FieldAccess }
    })[]
  const owner = { id: 20, collection: 'business-users', businesses: [7] }

  it('exists', () => {
    expect(group, 'booking rules group is missing').toBeDefined()
  })

  it('keeps every rule but the owner keys writable only by staff', () => {
    const staffOnly = subFields().filter(
      (f) => !(PARTNER_EDITABLE_BOOKING_KEYS as readonly string[]).includes(f.name),
    )
    expect(staffOnly.map((f) => f.name)).toEqual(
      expect.arrayContaining(['capacity', 'minDurationMinutes', 'cancellationPolicy']),
    )
    for (const field of staffOnly) {
      for (const action of ['create', 'update'] as const) {
        const rule = field.access?.[action]
        expect(rule, `booking.${field.name}.${action} has no rule`).toBeDefined()
        expect(rule!(fieldCtx(owner)), field.name).toBe(false)
        expect(rule!(fieldCtx(null)), field.name).toBe(false)
        expect(rule!(fieldCtx(staff)), field.name).toBe(true)
      }
    }
  })

  it('lets staff and the owner change the owner keys, and nobody else', () => {
    for (const name of PARTNER_EDITABLE_BOOKING_KEYS) {
      const field = subFields().find((f) => f.name === name)
      expect(field, `booking.${name} is missing`).toBeDefined()
      const rule = field!.access?.update
      expect(rule, `booking.${name}.update has no rule`).toBeDefined()
      expect(rule!(fieldCtx(owner)), name).toBe(true)
      expect(rule!(fieldCtx(staff)), name).toBe(true)
      expect(rule!(fieldCtx(null)), name).toBe(false)
    }
  })
})

/**
 * Fields set when a record is made and never after. The admin offered a
 * booking's business and customer as pickers and the server then refused the
 * save; a review's listing and rating could be changed outright.
 */
describe('fields fixed once a record exists', () => {
  const updateOf = (config: CollectionConfig, name: string) => {
    const walk = (fields: Field[]): Field[] =>
      fields.flatMap((f) => ('fields' in f ? [f, ...walk(f.fields as Field[])] : [f]))
    const field = walk(config.fields).find((f) => nameOf(f) === name) as
      { access?: { update?: FieldAccess } } | undefined
    if (!field) throw new Error(`No field named "${name}" in ${config.slug}`)
    return field.access?.update
  }

  it.each([
    [Bookings, 'business'],
    [Bookings, 'customer'],
    [Bookings, 'notes'],
    [Reviews, 'business'],
    [Reviews, 'rating'],
    [Reviews, 'authorName'],
    [Reviews, 'customer'],
    [Reviews, 'booking'],
    [Closures, 'business'],
  ])('%s.%s cannot be changed, even by an admin', (config, name) => {
    expect(updateOf(config as CollectionConfig, name as string)?.(fieldCtx(admin))).toBe(false)
  })

  it.each(['start', 'end', 'partySize', 'roomType', 'locale'])(
    'a booking %s is changed by staff only, never by the guest or the venue',
    (name) => {
      const update = updateOf(Bookings, name)!
      expect(update(fieldCtx(staff))).toBe(true)
      expect(update(fieldCtx({ id: 5, collection: 'customers' }))).toBe(false)
      expect(update(fieldCtx({ id: 7, collection: 'business-users', businesses: [10] }))).toBe(
        false,
      )
    },
  )
})

/**
 * A printed code keeps its destination. Printed means given an issue or
 * scanned, which is what the delete guard already means by it.
 */
describe('QR codes: a printed code keeps its destination', () => {
  const updateOf = (name: string) =>
    (QrCodes.fields.find((f) => nameOf(f) === name) as { access?: { update?: FieldAccess } })
      .access!.update!
  const on = (doc?: Record<string, unknown>) =>
    ({ req: { user: admin }, doc }) as unknown as Parameters<FieldAccess>[0]

  it.each(['targetType', 'business', 'article', 'category', 'externalUrl'])(
    '%s can be set while the code is unprinted',
    (name) => {
      expect(updateOf(name)(on({ scanCount: 0, issue: null, business: 7 }))).toBe(true)
      expect(updateOf(name)(on(undefined))).toBe(true)
    },
  )

  it.each(['targetType', 'business', 'article', 'category', 'externalUrl'])(
    '%s is fixed once the code is in an issue or has been scanned',
    (name) => {
      expect(updateOf(name)(on({ scanCount: 0, issue: 2, business: 7 }))).toBe(false)
      expect(updateOf(name)(on({ scanCount: 5, issue: null, business: 7 }))).toBe(false)
    },
  )

  it('still lets a printed code with no listing be given one, which is how an orphan is relinked', () => {
    expect(updateOf('business')(on({ scanCount: 5, issue: 2, business: null }))).toBe(true)
  })
})

/**
 * What keeps a printed code where it was printed. A code is locked once it has
 * an issue or a scan (committedReason), so those two must not be undoable by
 * staff, and only an admin may send a code to another website.
 */
describe('QR codes: the printed-code locks', () => {
  type Access = { create?: FieldAccess; update?: FieldAccess }
  const access = (name: string) => (fieldNamed(QrCodes.fields, name) as { access?: Access }).access!
  const withDoc = (user: unknown, doc: Record<string, unknown>) =>
    ({ req: { user }, doc }) as unknown as Parameters<FieldAccess>[0]

  it('never lets anyone write the scan count through the API', () => {
    expect(access('scanCount').update!(fieldCtx(admin))).toBe(false)
    expect(access('scanCount').create!(fieldCtx(admin))).toBe(false)
  })

  it('lets staff give a code its issue, but only an admin change or clear one', () => {
    expect(access('issue').update!(withDoc(staff, { issue: null }))).toBe(true)
    expect(access('issue').update!(withDoc(staff, { issue: 3 }))).toBe(false)
    expect(access('issue').update!(withDoc(admin, { issue: 3 }))).toBe(true)
  })

  it('keeps the external web address to admins', () => {
    expect(access('externalUrl').create!(fieldCtx(staff))).toBe(false)
    expect(access('externalUrl').create!(fieldCtx(admin))).toBe(true)
    expect(access('externalUrl').update!(withDoc(staff, {}))).toBe(false)
    expect(access('externalUrl').update!(withDoc(admin, {}))).toBe(true)
  })

  it('refuses the external target type from staff', () => {
    const validate = (
      fieldNamed(QrCodes.fields, 'targetType') as {
        validate: (value: unknown, options: unknown) => true | string
      }
    ).validate
    expect(validate('external', { req: { user: staff } })).toMatch(/Only an admin/)
    expect(validate('external', { req: { user: admin } })).toBe(true)
    expect(validate('business', { req: { user: staff } })).toBe(true)
  })
})

/**
 * Visit confirmation (8 December 2026, plan Task 2): three server-written
 * fields, and the amount stays the owner's to correct until the booking is
 * completed (it was one entry only).
 */
describe('Bookings: visit confirmation fields and the amount', () => {
  const owner = { id: 20, collection: 'business-users', businesses: [7, 9] }
  const customer = { id: 30, collection: 'customers' }
  type Access = { read?: FieldAccess; create?: FieldAccess; update?: FieldAccess }
  const find = (fields: Field[], name: string): { access?: Access } | undefined => {
    for (const f of fields) {
      if (nameOf(f) === name) return f as { access?: Access }
      if (f.type === 'collapsible') {
        const inner = find(f.fields, name)
        if (inner) return inner
      }
    }
    return undefined
  }
  const field = (name: string) => find(Bookings.fields, name)

  it('writes visitConfirmedAt, visitConfirmedBy and problemReportedAt from the server only', () => {
    for (const name of ['visitConfirmedAt', 'visitConfirmedBy', 'problemReportedAt']) {
      const f = field(name)
      expect(f, name).toBeDefined()
      for (const user of [admin, staff, owner, customer, null]) {
        expect(f!.access!.create!(fieldCtx(user)), name).toBe(false)
        expect(f!.access!.update!(fieldCtx(user)), name).toBe(false)
      }
    }
  })

  it('visitConfirmedBy is scan or auto', () => {
    const f = field('visitConfirmedBy') as unknown as { type: string; options: { value: string }[] }
    expect(f.type).toBe('select')
    expect(f.options.map((o) => o.value)).toEqual(['scan', 'auto'])
  })

  it('visitConfirmedAt and visitConfirmedBy are readable by the guest, the owner and staff (like guestAnsweredAt)', () => {
    for (const name of ['visitConfirmedAt', 'visitConfirmedBy']) {
      expect(field(name)!.access!.read, name).toBeUndefined()
    }
  })

  it('problemReportedAt is read by staff and the owner of the listing, not the guest', () => {
    const read = field('problemReportedAt')!.access!.read!
    expect(read(ctx(staff, { doc: {} }) as never)).toBe(true)
    expect(read(ctx(owner, { doc: {} }) as never)).toBe(true)
    expect(read(ctx(customer, { doc: {} }) as never)).toBe(false)
    expect(read(ctx(null, { doc: {} }) as never)).toBe(false)
  })

  describe('amount: the owner may edit it until the booking is completed', () => {
    const update = () => field('amount')!.access!.update!
    const as = (user: unknown, doc: Record<string, unknown>) =>
      update()(ctx(user, { doc }) as never)

    it('lets an owner enter and correct it on a confirmed booking', () => {
      expect(as(owner, { status: 'confirmed', amount: null })).toBe(true)
      expect(as(owner, { status: 'confirmed', amount: 90 })).toBe(true)
    })

    it('refuses an owner once the booking is completed', () => {
      expect(as(owner, { status: 'completed', amount: 90 })).toBe(false)
      expect(as(owner, { status: 'completed', amount: null })).toBe(false)
    })

    it('lets staff always, and refuses guests and the signed out', () => {
      expect(as(staff, { status: 'completed', amount: 90 })).toBe(true)
      expect(as(customer, { status: 'confirmed', amount: null })).toBe(false)
      expect(as(null, { status: 'confirmed', amount: null })).toBe(false)
    })
  })
})
