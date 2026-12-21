import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * Business-form photos hidden until a published listing uses them (security
 * audit, 16 December 2026). The column must match the Media field, and the
 * backfill must never hide a photo already on a live listing.
 */
const NAME = '20261216_120000_media_from_form'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('adds the column the Media field reads, off by default', () => {
    expect(up).toContain(
      'ALTER TABLE "payload"."media" ADD COLUMN IF NOT EXISTS "from_form" boolean DEFAULT false',
    )
    expect(up).toContain("SET LOCAL lock_timeout = '5s'")
  })

  it('ticks only supplied photos with no partner uploader', () => {
    expect(up).toContain('m."uploaded_by_id" IS NULL')
    expect(up).toContain(`m."usage_rights" = 'supplied'`)
  })

  it('keeps photos on published, untrashed listings public', () => {
    expect(up).toContain('SET "attached" = true')
    expect(up).toContain(`b."_status" = 'published'`)
    expect(up).toContain('b."deleted_at" IS NULL')
  })

  it('drops only the column on the way down', () => {
    expect(down).toContain('DROP COLUMN IF EXISTS "from_form"')
    expect(down.split('sql`')[1]).not.toContain('attached')
  })
})
