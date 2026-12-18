import { describe, expect, it } from 'vitest'
import { MagazinePlaces } from './MagazinePlaces'

async function save(data: Record<string, unknown>, originalDoc?: Record<string, unknown>) {
  for (const hook of MagazinePlaces.hooks?.beforeChange ?? []) {
    await hook({ data, originalDoc, operation: originalDoc ? 'update' : 'create' } as never)
  }
}

describe('printed description in the staff editor', () => {
  it('uses the saved size for a partial update and the submitted size for a new place', async () => {
    const quarter = { pageLayout: 'quarter-page' }
    const over = { description: 'x'.repeat(81) }
    await expect(save({ ...quarter, ...over })).rejects.toThrow('80 characters')
    await expect(save(over, quarter)).rejects.toThrow('80 characters')
    await expect(save({ description: 'x'.repeat(80) }, quarter)).resolves.toBeUndefined()
  })

  it('allows staff to update a photo without changing previously accepted copy', async () => {
    const original = { pageLayout: 'quarter-page', description: 'x'.repeat(400) }
    await expect(save({ photo: 21 }, original)).resolves.toBeUndefined()
    await expect(save({ ...original, photo: 21 }, original)).resolves.toBeUndefined()
  })
})
