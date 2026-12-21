import { describe, expect, it } from 'vitest'
import { isMagazineListing, magazineNote } from './website-location-note'

const jounieh = { governorate: 'keserwan', city: 'jounieh' }

describe('magazineNote', () => {
  it('says nothing for a listing with no magazine place', () => {
    expect(
      magazineNote({ magazine: null, region: 'mount-lebanon', town: 'Dbayeh', locale: 'en' }),
    ).toBeNull()
    expect(
      magazineNote({
        magazine: { governorate: null, city: null },
        region: 'beirut',
        town: 'Beirut',
        locale: 'en',
      }),
    ).toBeNull()
  })

  it('says nothing when the pin is in the magazine city', () => {
    expect(
      magazineNote({ magazine: jounieh, region: 'keserwan-jbeil', town: 'Jounieh', locale: 'en' }),
    ).toBeNull()
  })

  it('names both places when the pin is in another city (Jounieh, Dbayeh)', () => {
    expect(
      magazineNote({ magazine: jounieh, region: 'mount-lebanon', town: 'Dbayeh', locale: 'en' }),
    ).toEqual({ magazine: 'Jounieh', pin: 'Dbayeh' })
  })

  it('notes a town of the same region that is not the magazine city', () => {
    expect(
      magazineNote({
        magazine: jounieh,
        region: 'keserwan-jbeil',
        town: 'Zouk Mosbeh',
        locale: 'en',
      }),
    ).toEqual({ magazine: 'Jounieh', pin: 'Zouk Mosbeh' })
  })

  it('notes another region when the magazine place names no city', () => {
    expect(
      magazineNote({
        magazine: { governorate: 'keserwan', city: null },
        region: 'mount-lebanon',
        town: 'Jal El Dib',
        locale: 'en',
      }),
    ).toEqual({ magazine: 'Keserwan', pin: 'Jal El Dib' })
    expect(
      magazineNote({
        magazine: { governorate: 'keserwan', city: null },
        region: 'keserwan-jbeil',
        town: 'Bqaatouta',
        locale: 'en',
      }),
    ).toBeNull()
  })

  it("uses the picked place's magazine region and city when given", () => {
    expect(
      magazineNote({
        magazine: { governorate: 'matn', city: null },
        region: 'mount-lebanon',
        town: 'Kfar Him',
        locale: 'en',
        pin: { governorate: 'chouf', city: null },
      }),
    ).toEqual({ magazine: 'Matn', pin: 'Kfar Him' })
  })

  it('asks for the town when Google gave none in the same region (21 December 2026)', () => {
    const broummana = { governorate: 'matn', city: 'broummana' }
    expect(
      magazineNote({
        magazine: broummana,
        region: 'mount-lebanon',
        town: '',
        locale: 'en',
        pin: { governorate: 'matn', city: null },
      }),
    ).toEqual({ magazine: 'Broummana', pin: '', noTown: true })
    expect(
      magazineNote({
        magazine: broummana,
        region: 'beqaa',
        town: '',
        locale: 'en',
        pin: { governorate: 'beqaa', city: null },
      }),
    ).toEqual({ magazine: 'Broummana', pin: 'Bekaa' })
  })

  it('speaks Arabic', () => {
    expect(
      magazineNote({
        magazine: jounieh,
        region: 'mount-lebanon',
        town: 'Jal El Dib',
        townAr: 'جل الديب',
        locale: 'ar',
      }),
    ).toEqual({ magazine: 'جونية', pin: 'جل الديب' })
  })
})

describe('isMagazineListing', () => {
  it('is a magazine form or a branch split from one, never a website-only listing', () => {
    expect(isMagazineListing({ submission: { status: 'draft', plan: 'magazine' } })).toBe(true)
    expect(isMagazineListing({ submission: { status: 'draft' } })).toBe(true)
    expect(isMagazineListing({ paidWith: 12 })).toBe(true)
    expect(isMagazineListing({ submission: { status: 'draft', plan: 'website' } })).toBe(false)
    expect(isMagazineListing({ submission: null })).toBe(false)
  })
})
