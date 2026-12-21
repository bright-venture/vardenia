/**
 * Access control across three kinds of account.
 *
 * Staff roles, unchanged:
 *  - admin : the founding team. Everything, including who else gets an account.
 *  - staff : everyone else on the Vardenia team. Creates and edits all content.
 *
 * There were four (editor, sales, advertiser) and they were mostly theatre: the
 * rules barely differed, and one documented difference was not enforced at all.
 * Roles that do not change behaviour are worse than no roles, because they read
 * as a guarantee nobody is checking. Split them again when two real people
 * genuinely need different powers.
 *
 * Since bookings, there are two further account types, and they are separate
 * collections rather than more roles here:
 *  - business-users : an owner or manager of listings we have onboarded. Manages
 *    bookings for their own businesses. Never edits how their listing appears -
 *    the team still curates that, which is the whole promise on the home page.
 *  - customers : the public. Books things.
 *
 * Separate collections because only `users` is bound to `admin.user`, so only
 * `users` can reach the admin panel at all. A role-check bug in one collection
 * is then a bug; a role-check bug in a shared collection would be advertiser
 * contract values in a stranger's hands.
 *
 * The division of labour:
 *  - staff own content: listings, articles, issues, media. They make and edit
 *    QR codes, run bookings and billing, and create and look after partner and
 *    customer accounts.
 *  - admin owns identity: the team itself, and the sign-in (email, password,
 *    verification) of partner and customer accounts - hooks/guardAccountIdentity.
 *    Admin owns what cannot be undone: deleting accounts, issues, bookings,
 *    statements and QR codes, and switching a printed code off. And the
 *    commercial flags - tier, verified, booking fee - on create as
 *    well as on update.
 *  - business-users read their own listings and, since Task 3 (20 November
 *    2026), edit the allow-listed public fields of them (core
 *    PARTNER_EDITABLE_FIELDS, enforced by hooks/guardPartnerListingWrite).
 */

import type { Access, FieldAccess, Where } from 'payload'
import { NOT_PUBLIC_CATEGORIES } from '@vardenia/core'

export type Role = 'admin' | 'staff'

/** The auth collection whose members may hold staff roles. */
export const STAFF_COLLECTION = 'users'
export const BUSINESS_USER_COLLECTION = 'business-users'
export const CUSTOMER_COLLECTION = 'customers'

interface UserWithRoles {
  id: string | number
  collection?: string
  roles?: Role[]
}

/** Which auth collection this request authenticated against, if any. */
const collectionOf = (user: unknown): string | null =>
  (user as UserWithRoles | null)?.collection ?? null

/**
 * Roles, but only from the staff collection.
 *
 * The collection check is the load-bearing part, and it is new. Payload puts
 * every authenticated user on `req.user` regardless of which collection they
 * came from, so a function that reads `user.roles` and nothing else cannot tell
 * a staff member from anyone else who happens to have a field of that name.
 * Give `business-users` or `customers` a `roles` field - now, or in a year, by
 * accident - and a customer could hold `roles: ['admin']` and pass `isAdmin`.
 * Not a theoretical escalation: a plausible one, arriving through a schema
 * change that looks harmless.
 *
 * `Array.isArray` rather than `?? []` alone, for the same reason as before.
 * Every check below calls `.some()` on the result. If `roles` were ever a bare
 * string or a number - a hand-edited row, a bad import, a future schema change -
 * that throws a TypeError instead of denying, which turns a permission question
 * into a 500. Denying is the answer we want for input we cannot read.
 */
const rolesOf = (user: unknown): Role[] => {
  if (collectionOf(user) !== STAFF_COLLECTION) return []
  const roles = (user as UserWithRoles | null)?.roles
  return Array.isArray(roles) ? roles : []
}

/**
 * Admin counts as staff. Every check below reads through this.
 *
 * Exported because the sort guard needs the same question answered outside an
 * `Access` function - it runs in `beforeOperation`, which has a `req` but no
 * access-function signature. Sharing the predicate keeps "who is staff" in one
 * place; a second definition there would be a second thing to keep in step with
 * the collection check that stops a customer with `roles: ['admin']` passing.
 */
export const isStaffUser = (user: unknown): boolean =>
  rolesOf(user).some((role) => role === 'admin' || role === 'staff')

export const isAdmin: Access = ({ req }) => rolesOf(req.user).includes('admin')

/** The same question as `isAdmin`, for code holding a user rather than a req. */
export const isAdminUser = (user: unknown): boolean => rolesOf(user).includes('admin')

export const isStaff: Access = ({ req }) => isStaffUser(req.user)

export const isAdminFieldLevel: FieldAccess = ({ req }) => rolesOf(req.user).includes('admin')

/**
 * Field-level staff check. Use this on any field that must not reach the public
 * API, and do NOT rely on `admin.condition` for that: a tab condition hides a
 * field in the admin UI only. The REST and GraphQL endpoints keep serialising
 * it, so a contract value hidden behind a condition is still one unauthenticated
 * request away.
 */
export const isStaffFieldLevel: FieldAccess = ({ req }) => isStaffUser(req.user)

/**
 * A field the venue may write and the customer may only read.
 *
 * Field-level, because the document itself is one a customer can legitimately
 * update - they may cancel their own booking - and the question here is narrower
 * than that: who gets to put words in a message we send on somebody's behalf.
 * The venue writes the reason a booking was turned down; the guest reads it in
 * the email and cannot edit it into their own record.
 */
export const isStaffOrOwnerFieldLevel: FieldAccess = ({ req }) =>
  isStaffUser(req.user) || collectionOf(req.user) === BUSINESS_USER_COLLECTION

/**
 * For a field set when a record is created and never again: whose booking it
 * is, which listing a review is about, a guest's star rating.
 *
 * As update access, it makes the field read-only in the admin once the record
 * exists, and an update from the API leaves it as it was. The admin offered a
 * booking's business and customer as editable pickers, and the server then
 * refused the save, so the form asked a question it would not accept an
 * answer to. Creation is untouched, and code that has to correct one passes
 * overrideAccess.
 */
export const fixedOnceCreated: FieldAccess = () => false

/**
 * Public reads are limited to published documents; staff also see drafts.
 *
 * Returns a query constraint rather than false, so Payload filters in the
 * database. An anonymous caller cannot page past the filter or count what is
 * hidden behind it.
 */
export const publishedOrStaff: Access = ({ req }) => {
  if (isStaffUser(req.user)) return true
  return { _status: { equals: 'published' } }
}

export const anyone: Access = () => true

// ---------------------------------------------------------------------------
// Ownership
// ---------------------------------------------------------------------------

/** True only for a request authenticated as a business owner or manager. */
export const isBusinessUser: Access = ({ req }) =>
  collectionOf(req.user) === BUSINESS_USER_COLLECTION

/** True only for a request authenticated as a member of the public. */
export const isCustomer: Access = ({ req }) => collectionOf(req.user) === CUSTOMER_COLLECTION

/**
 * The ids of the businesses this account manages.
 *
 * Read off `req.user`, which Payload has already loaded, so an ownership check
 * costs nothing. That is why the relationship lives on the user rather than on
 * the business: access control that needs a database round trip per check is
 * both slower and easier to get quietly wrong.
 *
 * Depth varies. At depth 0 the field is a list of ids; populated it is a list of
 * documents. Both shapes appear depending on how the request was made, so both
 * are handled - and anything else is dropped rather than guessed at.
 *
 * Returns empty for staff, for customers, and for anonymous callers. Emptiness
 * means "owns nothing", never "owns everything": every caller below turns an
 * empty list into a constraint that matches no rows.
 */
export function ownedBusinessIds(user: unknown): (string | number)[] {
  if (collectionOf(user) !== BUSINESS_USER_COLLECTION) return []

  const value = (user as { businesses?: unknown }).businesses
  if (!Array.isArray(value)) return []

  return value
    .map((entry) => {
      if (typeof entry === 'string' || typeof entry === 'number') return entry
      const id = (entry as { id?: unknown } | null)?.id
      return typeof id === 'string' || typeof id === 'number' ? id : null
    })
    .filter((id): id is string | number => id !== null)
}

/**
 * Listings: published to everyone, everything to staff, plus your own to you.
 *
 * The owner clause is what lets a partner dashboard show a listing that is still
 * a draft - which is exactly when an owner most wants to look at it, while the
 * team is still writing it up.
 *
 * An owner with no businesses attached falls through to the public rule rather
 * than being refused outright. Refusing would be a worse bug to diagnose: the
 * dashboard would look broken rather than empty.
 *
 * Coming soon (25 November 2026): a listing in a category that is not open yet
 * (core COMING_SOON_CATEGORIES: Weddings, Getting Around) is not public, even
 * when published. Staff and its own partner still see it. The same for a
 * section seen only by the team (core ADMIN_ONLY_CATEGORIES: Other).
 */
export const publishedStaffOrOwned: Access = ({ req }) => {
  if (isStaffUser(req.user)) return true

  // Annotated rather than inferred: TypeScript otherwise widens the two branches
  // into a union carrying `or?: undefined`, which does not satisfy Where's index
  // signature.
  const published: Where = {
    and: [
      { _status: { equals: 'published' } },
      // Payload leaves trashed rows out only when the request does not ask for
      // them, and the REST API takes `?trash=true` from anyone: a deleted
      // listing stays `published`, so it was readable that way (security
      // audit, 16 December 2026).
      { deletedAt: { exists: false } },
      { category: { not_in: [...NOT_PUBLIC_CATEGORIES] } },
    ],
  }

  const owned = ownedBusinessIds(req.user)
  if (owned.length === 0) return published

  return { or: [published, { id: { in: owned } }] }
}

/**
 * `publishedStaffOrOwned` for an anonymous reader, restated as SQL.
 *
 * lib/listings counts listings per governorate and per subcategory with a
 * `GROUP BY`, because Payload has no grouping and counting through it meant
 * fetching every row. Going to the database directly skips Payload's access
 * control, so the rule has to be written out again - and this is where, next
 * to the rule itself, so the two are read together.
 *
 * For somebody with no user the rule above is exactly `_status = 'published'`.
 * The test "is restated exactly for the SQL counts" in index.test pins that: if
 * the public clause ever gains a condition, it fails and says to change this.
 *
 * The second condition is the trash (17 November 2026). The rule above says it
 * too since 16 December 2026, because Payload drops it when asked for
 * `?trash=true`. The
 * third is the coming-soon categories, as in the rule above.
 *
 * Only counts come out of those queries, so getting this wrong would miscount
 * rather than leak. `b` is the alias the count queries give the listings table.
 */
export const PUBLISHED_SQL = `b._status = 'published' and b.deleted_at is null and b.category::text not in (${NOT_PUBLIC_CATEGORIES.map((c) => `'${c}'`).join(', ')})`

/**
 * Your own account in this collection, or any if you are staff.
 *
 * Without the `id` clause a logged-in customer could list every other customer,
 * which is a data breach dressed up as a feature.
 *
 * # The collection is part of "your own"
 *
 * This used to be one rule shared by Customers and Business users, returning
 * `{ id: req.user.id }` for whoever was signed in. But the two collections
 * number their rows separately, both from 1, so customer #8 and partner #8 are
 * different people with the same id - and the rule handed each the other's
 * account, to read and to update, email and password included. The same held
 * for the staff collection's update rule. Ids only mean "you" inside the
 * collection that issued them, so the rule now asks which one that was.
 */
export const selfOrStaff =
  (collection: string): Access =>
  ({ req }) => {
    if (isStaffUser(req.user)) return true
    if (!req.user || collectionOf(req.user) !== collection) return false
    return { id: { equals: req.user.id } }
  }

/**
 * Who may update a listing: staff, and a partner for the listings attached to
 * their account.
 *
 * A query constraint, never `true`, so Payload filters in the database and a
 * partner asking for somebody else's listing finds nothing to update. Which
 * fields they may send is the guard's business (hooks/guardPartnerListingWrite);
 * this only decides which rows. An owner with no listings, a customer and an
 * anonymous caller get `false`.
 */
export const staffOrOwnedListing: Access = ({ req }) => {
  if (isStaffUser(req.user)) return true
  const owned = ownedBusinessIds(req.user)
  if (owned.length === 0) return false
  return { id: { in: owned } }
}

/**
 * Who may read a media row.
 *
 * Staff see everything. Everyone else sees what the team uploaded (no
 * `uploadedBy`, and not `fromForm`: a photo from the public business form has
 * no uploader either) and anything already attached to a page (`attached`, set by
 * hooks/markMediaAttached when a listing, room type, article or issue is saved
 * pointing at it). A partner also sees their own uploads, so the dashboard can
 * show a photo before it is attached. What nobody but staff and the uploader
 * sees is a partner's upload that is not on any page yet - a menu draft, a
 * photo they changed their mind about.
 *
 * The files themselves are served straight from the public bucket under an
 * unguessable name (hooks/unguessableFilename); this keeps the name from being
 * listed through the API.
 */
export const mediaRead: Access = ({ req }) => {
  if (isStaffUser(req.user)) return true
  const visible: Where[] = [
    {
      and: [
        { uploadedBy: { exists: false } },
        // A business-form photo has no uploader either (security audit, 16
        // December 2026). Rows from before the column are null, hence `or`.
        { or: [{ fromForm: { equals: false } }, { fromForm: { exists: false } }] },
      ],
    },
    { attached: { equals: true } },
  ]
  if (collectionOf(req.user) === BUSINESS_USER_COLLECTION && req.user?.id != null) {
    visible.push({ uploadedBy: { equals: req.user.id } })
  }
  return { or: visible }
}
