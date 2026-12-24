import { describe, expect, it } from 'vitest'
import { editionPieces, editionVersion, pieceNumber } from './edition-pieces'

const file = { id: 7, updatedAt: '2026-12-01T10:00:00.000Z', filesize: 5_000_000 }

describe('edition pieces', () => {
  it('gives a replaced PDF a new address', () => {
    const before = editionPieces('beirut-2026', file)!
    const after = editionPieces('beirut-2026', { ...file, updatedAt: '2026-12-02T10:00:00.000Z' })!
    expect(before.total).toBe(5_000_000)
    expect(before.base).toMatch(/^\/read\/issue\/beirut-2026\/pieces\/7-[a-z0-9]+$/)
    expect(after.base).not.toBe(before.base)
  })
  it('offers none when the file is not fully described, so the reader uses ranges', () => {
    expect(editionPieces('x', { ...file, filesize: null })).toBeNull()
    expect(editionPieces('x', { ...file, updatedAt: null })).toBeNull()
    expect(editionVersion({})).toBeNull()
  })
  it('reads only a plain piece number', () => {
    expect(pieceNumber('0.bin')).toBe(0)
    expect(pieceNumber('17.bin')).toBe(17)
    for (const bad of ['17', '-1.bin', '01.bin', '1.5.bin', '99999.bin', 'x.bin'])
      expect(pieceNumber(bad)).toBeNull()
  })
})
