import { describe, expect, it } from 'vitest'
import { fillWebsiteLocation } from './fillWebsiteLocation'

const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
  (fillWebsiteLocation as unknown as (a: unknown) => Record<string, unknown>)({
    data,
    originalDoc,
  })

describe('fillWebsiteLocation', () => {
  /** Nothing is copied from the magazine place (18 December 2026). */
  it('copies nothing from the magazine region and city', () => {
    expect(run({ governorate: 'matn', city: 'aley' })).toEqual({
      governorate: 'matn',
      city: 'aley',
    })
    expect(run({ name: 'x' }, { governorate: 'beirut', city: 'beirut' })).toEqual({ name: 'x' })
    expect(run({ _status: 'published' }, { region: 'beirut', governorate: 'beirut' })).toEqual({
      _status: 'published',
    })
  })

  it('leaves a listing with a website location alone', () => {
    const out = run(
      { name: 'x' },
      { region: 'nabatieh', town: 'Kfar Roummane', governorate: 'beirut' },
    )
    expect(out).toEqual({ name: 'x' })
  })

  it('makes a typed town one of our cities when it is one, with its Arabic', () => {
    expect(run({ town: 'bikfaiya' }, { region: 'mount-lebanon' })).toMatchObject({
      town: 'Bikfaya',
      townAr: 'بكفيا',
      townSlug: 'bikfaya',
    })
  })

  it('gives a typed town its slug and drops the old Arabic name', () => {
    expect(
      run({ town: 'Jal El Dib' }, { region: 'mount-lebanon', town: 'Dbayeh', townAr: 'ضبية' }),
    ).toMatchObject({ town: 'Jal El Dib', townAr: null, townSlug: 'jal-el-dib' })
  })

  it('keeps a typed Arabic name', () => {
    expect(
      run({ town: 'Jal El Dib', townAr: 'جل الديب' }, { region: 'mount-lebanon' }),
    ).toMatchObject({
      townAr: 'جل الديب',
    })
  })

  it('never takes the slug from the write', () => {
    expect(
      run({ townSlug: 'forged' }, { region: 'beirut', town: 'Beirut', townSlug: 'beirut' }),
    ).toMatchObject({ townSlug: 'beirut' })
  })

  it('leaves a listing with neither location empty', () => {
    expect(run({ name: 'x' })).toEqual({ name: 'x' })
  })
})
