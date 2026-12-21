import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'
import { Articles } from '../collections/Articles'

const NAME = '20261215_120000_drop_article_versions'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered, after the one that dropped the listing versions', () => {
    const names = migrations.map((m) => m.name)
    expect(names).toContain(NAME)
    expect(names.indexOf(NAME)).toBeGreaterThan(
      names.indexOf('20261117_100312_drop_business_versions'),
    )
  })

  it('refuses to drop versions that hold an unpublished edit or would leave an empty required value, before dropping anything', () => {
    expect(up.match(/RAISE EXCEPTION/g)?.length).toBe(2)
    expect(up.lastIndexOf('RAISE EXCEPTION')).toBeLessThan(up.indexOf('DROP TABLE'))
    expect(up).toContain("a._status = 'published' AND v.version__status = 'draft'")
    expect(up).toContain('slug IS NULL OR hero_image_id IS NULL OR kind IS NULL')
    expect(up).toContain('title IS NULL')
  })

  it('makes a missing status a draft before it becomes NOT NULL, and keeps the column', () => {
    expect(up.indexOf(`UPDATE "payload"."articles" SET "_status" = 'draft'`)).toBeGreaterThan(-1)
    expect(up.indexOf(`UPDATE "payload"."articles" SET "_status"`)).toBeLessThan(
      up.indexOf('ALTER COLUMN "_status" SET NOT NULL'),
    )
    expect(up).not.toMatch(/DROP COLUMN/i)
  })

  it('drops only the three version tables and their enum types, idempotently', () => {
    const dropped = [...up.matchAll(/DROP TABLE IF EXISTS "payload"\."(\w+)"/g)].map((m) => m[1])
    expect(dropped.sort()).toEqual(['_articles_v', '_articles_v_locales', '_articles_v_rels'])
    expect(up).not.toMatch(/DROP TABLE(?! IF EXISTS)/)
    // The live enums (enum_articles_*) stay: only the _v ones go.
    expect(up).not.toMatch(/DROP TYPE[^;]*"enum_articles_/)
    expect(up.match(/DROP TYPE IF EXISTS "payload"\."enum__articles_v_/g)?.length).toBe(5)
  })

  it('can come back, empty, with the three tables and the enum types', () => {
    for (const table of ['_articles_v', '_articles_v_locales', '_articles_v_rels']) {
      expect(down).toContain(`CREATE TABLE IF NOT EXISTS "payload"."${table}"`)
    }
    for (const type of [
      'version_kind',
      'version_category',
      'version_governorate',
      'version_status',
      'published_locale',
    ]) {
      expect(down).toContain(`"payload"."enum__articles_v_${type}"`)
    }
    expect(down).toContain('ALTER COLUMN "title" DROP NOT NULL')
  })

  it('has the collection keep no versions, with a plain required status that starts as a draft', () => {
    expect((Articles as { versions?: unknown }).versions).toBeUndefined()
    const status = (
      Articles.fields as {
        name?: string
        type?: string
        required?: boolean
        defaultValue?: string
      }[]
    ).find((f) => f.name === '_status')
    expect(status).toMatchObject({ type: 'select', required: true, defaultValue: 'draft' })
  })
})
