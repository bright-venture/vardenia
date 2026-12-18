import { describe, expect, it } from 'vitest'
import { fillWebsiteLocation } from './fillWebsiteLocation'

const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
  (fillWebsiteLocation as unknown as (a: unknown) => Record<string, unknown>)({
    data,
    originalDoc,
  })

describe('fillWebsiteLocation', () => {
  it('starts a listing with no website location from its magazine one', () => {
    expect(run({ governorate: 'matn', city: 'aley' })).toMatchObject({
      region: 'mount-lebanon',
      town: 'Aley',
      townAr: 'عاليه',
      townSlug: 'aley',
    })
  })

  it('reads the magazine location from the saved listing when the write leaves it out', () => {
    expect(run({ name: 'x' }, { governorate: 'beqaa', city: 'baalbek' })).toMatchObject({
      region: 'baalbek-hermel',
      town: 'Baalbek',
    })
  })

  /** The magazine form leaves the city out for an All Lebanon place (baba, 18 December 2026). */
  it('gives a magazine Beirut listing with no city the town Beirut', () => {
    expect(run({ governorate: 'beirut' })).toMatchObject({
      region: 'beirut',
      town: 'Beirut',
      townSlug: 'beirut',
    })
  })

  it('fills a missing town from the magazine city in the same region', () => {
    expect(
      run({ _status: 'published' }, { region: 'beirut', governorate: 'beirut' }),
    ).toMatchObject({ town: 'Beirut', townSlug: 'beirut' })
    expect(
      run({ name: 'x' }, { region: 'keserwan-jbeil', governorate: 'keserwan', city: 'jounieh' }),
    ).toMatchObject({ town: 'Jounieh' })
  })

  it('takes no town from a magazine city in another region', () => {
    const out = run({ name: 'x' }, { region: 'nabatieh', governorate: 'matn', city: 'aley' })
    expect(out.town).toBeUndefined()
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
