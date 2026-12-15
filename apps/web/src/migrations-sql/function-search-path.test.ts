import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const NAME = '20261215_100000_function_search_path'
const dir = join(__dirname, '../migrations')
const source = readFileSync(join(dir, `${NAME}.ts`), 'utf8')
/** `"payload".name` or `"payload"."name"`, as the migrations spell it both ways. */
const CREATE_FUNCTION = /CREATE\s+(?:OR REPLACE\s+)?FUNCTION\s+"payload"\."?(\w+)"?/gi

const [up = '', down = ''] = source.split('export async function down')

const FUNCTIONS = [
  '"enforce_booking_capacity"()',
  '"enforce_customer_booking_limit"()',
  '"enforce_room_inventory_for"(integer)',
  '"enforce_room_inventory_line"()',
  '"enforce_room_inventory_booking"()',
]

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('pins the search_path of every booking trigger function, and unpins them on the way down', () => {
    for (const fn of FUNCTIONS) {
      expect(up).toContain(`ALTER FUNCTION "payload".${fn} SET search_path = pg_catalog, payload;`)
      expect(down).toContain(`ALTER FUNCTION "payload".${fn} RESET search_path;`)
    }
  })

  it('does not change what any function does, only where it looks names up', () => {
    expect(up).not.toMatch(/CREATE\s+(OR REPLACE\s+)?FUNCTION/i)
    expect(up).not.toMatch(/DROP|DELETE|UPDATE|INSERT/i)
  })

  it('covers every payload function any earlier migration creates', () => {
    const created = new Set<string>()
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts') || file === 'index.ts' || file >= `${NAME}.ts`) continue
      const text = readFileSync(join(dir, file), 'utf8')
      for (const m of text.matchAll(CREATE_FUNCTION)) {
        created.add(m[1]!)
      }
    }
    expect([...created].sort()).toEqual(FUNCTIONS.map((fn) => fn.match(/"(\w+)"/)![1]!).sort())
  })

  it("is not undone by a later migration: CREATE OR REPLACE FUNCTION wipes a function's settings", () => {
    const pinned = new Set(FUNCTIONS.map((fn) => fn.match(/"(\w+)"/)![1]!))
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts') || file === 'index.ts' || file <= `${NAME}.ts`) continue
      const text = readFileSync(join(dir, file), 'utf8')
      for (const m of text.matchAll(CREATE_FUNCTION)) {
        if (!pinned.has(m[1]!)) continue
        const from = m.index ?? 0
        const definition = text.slice(from, text.indexOf('$$;', from) + 3 || undefined)
        expect(definition, `${file} redefines ${m[1]} without a search_path`).toMatch(
          /SET\s+search_path/i,
        )
      }
    }
  })
})
