import 'server-only'
import { getPayload } from 'payload'
import config from '../payload.config'
import { canHaveBrand } from '@vardenia/core'
import type { Locale } from '@vardenia/i18n'
import { currentOwner } from './session'
import { getPlaceSettings } from './place-settings'
import { allowanceFor, familyKey, idOf, type OwnedListing } from './branch-allowance'
import { isPaidBranch } from './branch-kind'

/**
 * What a restaurant owner has used of their add-ons (brands and branches PRD,
 * step 2, 11 December 2026), for the dashboard's Branches and Add-ons pages.
 * Read with access overridden, but only for the signed-in owner's own
 * listings. Never carries a price: owners see what they have and can add,
 * and the team tells them the cost.
 */

export interface AddOnBranch {
  id: number
  name: string
  published: boolean
  paid: boolean
  /** In review, waiting for payment, or live. */
  state: 'waiting-payment' | 'in-review' | 'live'
  /** A paid branch's renewal date (its contract end), ISO. */
  renewsAt: string | null
}

export interface AddOnFamily {
  key: string
  /** The brand's name, or the restaurant's when it has no brand yet. */
  name: string
  /** Restaurants of this brand the owner can add a branch from. */
  sourceIds: number[]
  free: number
  freeUsed: number
  extra: number
  nextIsPaid: boolean
  branches: AddOnBranch[]
}

export interface OwnerAddOns {
  /** Whether extra branches can be requested at all (a price is set). */
  extraOpen: boolean
  free: number
  families: AddOnFamily[]
}

interface Row extends OwnedListing {
  subcategories?: string[] | null
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

export async function ownerAddOns(locale: Locale): Promise<OwnerAddOns | null> {
  const owner = await currentOwner()
  if (!owner) return null
  const payload = await getPayload({ config })
  const settings = await getPlaceSettings(payload)
  const ids = owner.businessIds
  if (ids.length === 0)
    return {
      extraOpen: settings.extraBranchPrice !== null,
      free: settings.freeBranches,
      families: [],
    }

  const found = await payload.find({
    collection: 'businesses',
    where: { id: { in: ids } },
    select: {
      name: true,
      brand: true,
      branchOf: true,
      subcategories: true,
      _status: true,
      contractEndsAt: true,
      submission: true,
    },
    limit: 1000,
    pagination: false,
    depth: 1,
    locale,
    overrideAccess: true,
  })
  const rows = found.docs as unknown as Row[]
  const restaurants = rows.filter((row) => canHaveBrand(row.subcategories ?? []))
  const byId = new Map(restaurants.map((row) => [String(row.id), row as OwnedListing]))

  const order: string[] = []
  const names = new Map<string, string>()
  const sources = new Map<string, number[]>()
  for (const row of restaurants) {
    const key = familyKey(row, byId)
    if (!order.includes(key)) order.push(key)
    const brand =
      row.brand && typeof row.brand === 'object' ? (row.brand as { name?: unknown }) : null
    if (brand && text(brand.name)) names.set(key, text(brand.name))
    else if (!names.has(key) && idOf(row.branchOf) === null) names.set(key, text(row.name))
    const status = row.submission?.status
    const closed = status === 'rejected' || status === 'lapsed' || status === 'abandoned'
    if (row._status === 'published' && !closed) {
      sources.set(key, [...(sources.get(key) ?? []), Number(row.id)])
    }
  }

  const families: AddOnFamily[] = order.map((key) => {
    const allowance = allowanceFor(restaurants, key, settings.freeBranches)
    const branches: AddOnBranch[] = allowance.branches.map((row) => {
      const status = row.submission?.status
      const published = row._status === 'published'
      return {
        id: Number(row.id),
        name: text(row.name),
        published,
        paid: isPaidBranch(row as never),
        state: published
          ? 'live'
          : status === 'awaiting_downpayment'
            ? 'waiting-payment'
            : 'in-review',
        renewsAt:
          isPaidBranch(row as never) && typeof row.contractEndsAt === 'string'
            ? row.contractEndsAt
            : null,
      }
    })
    return {
      key,
      name: names.get(key) ?? branches[0]?.name ?? '',
      sourceIds: sources.get(key) ?? [],
      free: allowance.free,
      freeUsed: allowance.freeUsed,
      extra: allowance.extra,
      nextIsPaid: allowance.nextIsPaid,
      branches,
    }
  })

  return {
    extraOpen: settings.extraBranchPrice !== null,
    free: settings.freeBranches,
    families: families.filter(
      (family) => family.sourceIds.length > 0 || family.branches.length > 0,
    ),
  }
}
