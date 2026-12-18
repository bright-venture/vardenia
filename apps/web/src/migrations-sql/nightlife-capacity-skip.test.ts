import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Nightlife booking (18 December 2026): a nightlife venue has no capacity,
 * like a restaurant (owner's decision). Migration 20261218_100000_nightlife_booking
 * replaces "payload".enforce_booking_capacity() with the restaurant version
 * whose early-return condition also names 'nightlife', and nothing else.
 * `down` restores the restaurant version verbatim.
 */
const read = (name: string) =>
  readFileSync(new URL(`../migrations/${name}.ts`, import.meta.url), 'utf8')
const functionOf = (text: string, tail = '$$ LANGUAGE plpgsql;') => {
  const start = text.indexOf('CREATE OR REPLACE FUNCTION "payload".enforce_booking_capacity()')
  const end = text.indexOf(tail, start) + tail.length
  return start < 0 ? '' : text.slice(start, end)
}

const restaurant = read('20261205_100000_restaurant_booking')
const RESTAURANT_UP = functionOf(restaurant)
const PINNED = 'RETURNS TRIGGER\nLANGUAGE plpgsql\nSET search_path = pg_catalog, payload\nAS $$'
// The pinned form ends `$$;` (attributes in the header), the old one `$$ LANGUAGE plpgsql;`.
const unpinned = (fn: string) =>
  fn.replace(PINNED, () => 'RETURNS TRIGGER AS $$').replace(/\$\$;$/, () => '$$ LANGUAGE plpgsql;')
const source = read('20261218_100000_nightlife_booking')
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261218_100000_nightlife_booking: capacity trigger', () => {
  it('up is the restaurant function with only the condition and its comment widened', () => {
    const fn = functionOf(up, '$$;')
    expect(fn).not.toBe('')
    expect(fn).toContain("AND r.value::text IN ('restaurants', 'nightlife')")
    const undone = unpinned(fn)
      .replace(
        "AND r.value::text IN ('restaurants', 'nightlife')",
        "AND r.value::text = 'restaurants'",
      )
      .replace(
        '-- Restaurant booking (4 December 2026) and nightlife (18 December 2026): a\n  -- restaurant or a nightlife venue has no capacity;',
        '-- Restaurant booking (4 December 2026): a restaurant has no capacity;',
      )
    expect(undone).toBe(RESTAURANT_UP)
  })

  it('still keeps a guest house filed as nightlife on capacity 1', () => {
    expect(functionOf(up, '$$;')).toMatch(
      /AND NOT EXISTS \(\s*SELECT 1 FROM "payload"\."businesses_subcategories" w\s+WHERE w\.parent_id = NEW\.business_id\s+AND w\.value::text = 'getaways'\s*\) THEN\s+RETURN NEW;/,
    )
  })

  it('down restores the restaurant function verbatim, without nightlife', () => {
    const fn = functionOf(down, '$$;')
    expect(unpinned(fn)).toBe(RESTAURANT_UP)
    expect(fn).not.toContain("'nightlife'")
  })

  it('keeps the fixed search path in both versions, and sets the lock timeout first', () => {
    for (const part of [up, down]) {
      const at = part.lastIndexOf('CREATE OR REPLACE FUNCTION')
      expect(functionOf(part, '$$;')).toContain(PINNED)
      expect(part.slice(0, at)).toContain("SET LOCAL lock_timeout = '5s'")
    }
  })

  it('leaves the trigger itself alone', () => {
    expect(source).not.toMatch(/DROP TRIGGER|CREATE TRIGGER/)
  })
})
