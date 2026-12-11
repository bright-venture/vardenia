/**
 * Give every published place a brand, once (lib/brand-backfill).
 *
 *   pnpm --filter @vardenia/web brands:backfill            # report only
 *   pnpm --filter @vardenia/web brands:backfill --apply    # write
 *
 * Reads DATABASE_URL from the repo-root .env (the dev database) unless
 * ENV_FILE names another file (e.g. .env.prod). Ask before running --apply on
 * any database. All writes in one transaction: all or nothing.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config as loadEnv } from 'dotenv'

const here = path.dirname(fileURLToPath(import.meta.url))
loadEnv({ path: path.resolve(here, '../../../../', process.env.ENV_FILE ?? '.env') })

const apply = process.argv.includes('--apply')

async function main() {
  const { getPayload, createLocalReq } = await import('payload')
  const { default: config } = await import('../payload.config')
  const { backfillPlaceBrands } = await import('../lib/brand-backfill')
  const payload = await getPayload({ config })
  const req = await createLocalReq({}, payload)
  const transactionID = apply ? await payload.db.beginTransaction() : null
  if (transactionID) req.transactionID = transactionID
  try {
    const report = await backfillPlaceBrands(req, { apply })
    if (transactionID) await payload.db.commitTransaction(transactionID)
    console.log(apply ? 'Applied.' : 'Report only (add --apply to write).')
    console.log(`New brands: ${report.created.length}`)
    for (const r of report.created) console.log(`  #${r.listingId} ${r.listing} -> ${r.brand}`)
    console.log(`Branches joining their source's brand: ${report.joined.length}`)
    for (const r of report.joined)
      console.log(`  #${r.listingId} ${r.listing} -> brand ${r.brandId}`)
    console.log(`Left for the team (a similar brand exists): ${report.similar.length}`)
    for (const r of report.similar)
      console.log(`  #${r.listingId} ${r.listing} ~ ${r.brands.join(', ')}`)
  } catch (error) {
    if (transactionID) await payload.db.rollbackTransaction(transactionID)
    throw error
  }
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
