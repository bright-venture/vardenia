/**
 * Where a listing is on the website, kept apart from where the magazine prints
 * it (18 December 2026).
 *
 * # Two locations
 *
 * The magazine's region and city (./regions: seven regions, thirty-nine
 * cities) are what a magazine form sells and what is printed: listing numbers,
 * QR sheets and magazine pages use them, and they never change here.
 *
 * The website's location is Lebanon's own map: one of the nine official
 * governorates and the town Google names for the listing's pin. The directory
 * filters, listing cards, nearby suggestions and brand branch towns read it.
 * A listing without a pin starts from its magazine location
 * (websiteFromMagazine), so nothing leaves the filters.
 *
 * # Slugs
 *
 * North and South keep the magazine's slugs (north-lebanon, south-lebanon) and
 * Beirut and Beqaa theirs, so links shared before still work. The magazine's
 * Matn and Chouf are both Mount Lebanon, and its Keserwan is Keserwan-Jbeil;
 * readWebsiteRegion turns those old filter links into the new regions.
 *
 * # Towns
 *
 * A town is Google's own name, so it can be any village. When it is one of our
 * thirty-nine cities, written Google's way or ours (Bikfaiya, Beit ed-Dine),
 * it takes our city's English and Arabic names and slug, so a pinned listing
 * and an unpinned one in the same town filter together. Areas we fold into a
 * magazine city (Zouk into Jounieh, Antelias into Dbayeh) stay their own towns
 * here: the website follows the pin.
 */

import { GOVERNORATES, placeKey } from './regions'

export const WEBSITE_REGIONS = [
  { slug: 'beirut', en: 'Beirut', ar: 'بيروت' },
  { slug: 'mount-lebanon', en: 'Mount Lebanon', ar: 'جبل لبنان' },
  { slug: 'keserwan-jbeil', en: 'Keserwan-Jbeil', ar: 'كسروان - جبيل' },
  { slug: 'north-lebanon', en: 'North', ar: 'الشمال' },
  { slug: 'akkar', en: 'Akkar', ar: 'عكار' },
  { slug: 'beqaa', en: 'Bekaa', ar: 'البقاع' },
  { slug: 'baalbek-hermel', en: 'Baalbek-Hermel', ar: 'بعلبك - الهرمل' },
  { slug: 'south-lebanon', en: 'South', ar: 'الجنوب' },
  { slug: 'nabatieh', en: 'Nabatieh', ar: 'النبطية' },
] as const

export type WebsiteRegionSlug = (typeof WEBSITE_REGIONS)[number]['slug']

export const WEBSITE_REGION_SLUGS: readonly WebsiteRegionSlug[] = WEBSITE_REGIONS.map((r) => r.slug)

export function isWebsiteRegion(value: unknown): value is WebsiteRegionSlug {
  return typeof value === 'string' && (WEBSITE_REGION_SLUGS as readonly string[]).includes(value)
}

/** The magazine's own region slugs that are not website regions, as old links carry them. */
const OLD_REGION_LINKS: Readonly<Record<string, WebsiteRegionSlug>> = {
  matn: 'mount-lebanon',
  chouf: 'mount-lebanon',
  keserwan: 'keserwan-jbeil',
}

/** A region from a filter link: a website region, or an old magazine one (?where=matn). */
export function readWebsiteRegion(value: string | null | undefined): WebsiteRegionSlug | undefined {
  if (!value) return undefined
  if (isWebsiteRegion(value)) return value
  return OLD_REGION_LINKS[value]
}

/** Our cities that sit in a different governorate from their magazine region's usual one. */
const REGION_BY_CITY: Readonly<Record<string, WebsiteRegionSlug>> = {
  akkar: 'akkar',
  baalbek: 'baalbek-hermel',
  hermel: 'baalbek-hermel',
}

const REGION_BY_MAGAZINE: Readonly<Record<string, WebsiteRegionSlug>> = {
  beirut: 'beirut',
  matn: 'mount-lebanon',
  chouf: 'mount-lebanon',
  keserwan: 'keserwan-jbeil',
  'north-lebanon': 'north-lebanon',
  beqaa: 'beqaa',
  'south-lebanon': 'south-lebanon',
}

export interface WebsiteLocation {
  region: WebsiteRegionSlug | null
  town: string | null
  townAr: string | null
  townSlug: string | null
}

/**
 * The website region and town a magazine place lies in. Not copied onto
 * listings (18 December 2026); used for links from magazine places to the
 * directory and for the note when a pin is away from the magazine place.
 */
export function websiteFromMagazine(
  governorate: string | null | undefined,
  city: string | null | undefined,
): WebsiteLocation {
  const found = city ? cityBySlug(city) : null
  const region =
    (city ? REGION_BY_CITY[city] : undefined) ??
    (governorate ? REGION_BY_MAGAZINE[governorate] : undefined) ??
    null
  return {
    region,
    town: found?.en ?? null,
    townAr: found?.ar ?? null,
    townSlug: found?.slug ?? null,
  }
}

function cityBySlug(slug: string) {
  for (const g of GOVERNORATES) {
    const city = g.cities.find((c) => c.slug === slug)
    if (city) return city
  }
  return null
}

/**
 * Other spellings of our cities' own names. Only spellings: an area folded into
 * a city for the magazine (zouk, antelias) is not here, so it stays its own town.
 */
const CITY_SPELLINGS: Readonly<Record<string, string>> = {
  byblos: 'jbeil',
  jbail: 'jbeil',
  jbeil: 'jbeil',
  jounie: 'jounieh',
  junieh: 'jounieh',
  dbaye: 'dbayeh',
  dbayye: 'dbayeh',
  dbayeh: 'dbayeh',
  brummana: 'broummana',
  brumana: 'broummana',
  bikfaiya: 'bikfaya',
  'beit ed dine': 'beiteddine',
  'beit eddine': 'beiteddine',
  'beit el din': 'beiteddine',
  baakleen: 'baakline',
  aakkar: 'akkar',
  aalay: 'aley',
  baissour: 'bassour',
  baisour: 'bassour',
  bcharre: 'bsharri',
  bsharre: 'bsharri',
  becharre: 'bsharri',
  chtaura: 'chtoura',
  zahleh: 'zahle',
  saida: 'sidon',
  sour: 'tyre',
  trablous: 'tripoli',
  faraya: 'faqra-faraya',
  faqra: 'faqra-faraya',
  fakra: 'faqra-faraya',
}

/** "Bsous Municipality", "Koura District": the name a reader uses. */
export function cleanTownName(name: string): string {
  return name
    .replace(/\s+(municipality|district|governorate|caza|qada)$/i, '')
    .replace(/^(municipality of|district of)\s+/i, '')
    .trim()
}

/** A URL-safe slug for a town: lowercase ASCII words joined by hyphens. */
export function townSlugOf(name: string): string {
  return placeKey(cleanTownName(name)).replace(/ /g, '-').slice(0, 80)
}

/** One of our cities when a town name is that city, spelled either way; else null. */
export function ourCityForTown(name: string): { slug: string; en: string; ar: string } | null {
  const key = placeKey(cleanTownName(name))
  if (!key) return null
  for (const g of GOVERNORATES) {
    for (const city of g.cities) {
      const names = [city.slug.replace(/-/g, ' '), ...city.en.split('/')].map(placeKey)
      if (names.includes(key)) return city
    }
  }
  const alias = CITY_SPELLINGS[key]
  return alias ? cityBySlug(alias) : null
}

/**
 * A town as stored: Google's (or a typed) name, made one of our cities' names
 * when it is one, with a slug. The Arabic is ours for our cities, else the
 * Arabic given (Google's), else null.
 */
export function websiteTown(
  name: string | null | undefined,
  arabic?: string | null,
): Pick<WebsiteLocation, 'town' | 'townAr' | 'townSlug'> {
  const clean = name ? cleanTownName(name) : ''
  if (!clean) return { town: null, townAr: null, townSlug: null }
  const ours = ourCityForTown(clean)
  if (ours) return { town: ours.en, townAr: ours.ar, townSlug: ours.slug }
  const slug = townSlugOf(clean)
  const ar = arabic ? cleanTownName(arabic).replace(/^(بلدية|قضاء|محافظة)\s+/, '') : ''
  return { town: clean, townAr: ar || null, townSlug: slug || null }
}

/**
 * Google's districts (administrative_area_level_2), as plain lowercase names,
 * and their governorate. The district decides before Google's region, because
 * Google still calls Keserwan and Jbeil "Mount Lebanon", which they left in 2017.
 */
const REGION_BY_DISTRICT: Readonly<Record<string, WebsiteRegionSlug>> = {
  beirut: 'beirut',
  matn: 'mount-lebanon',
  metn: 'mount-lebanon',
  'el metn': 'mount-lebanon',
  baabda: 'mount-lebanon',
  aley: 'mount-lebanon',
  aalay: 'mount-lebanon',
  chouf: 'mount-lebanon',
  shouf: 'mount-lebanon',
  keserwan: 'keserwan-jbeil',
  kesrouan: 'keserwan-jbeil',
  kesrwan: 'keserwan-jbeil',
  jbeil: 'keserwan-jbeil',
  byblos: 'keserwan-jbeil',
  tripoli: 'north-lebanon',
  batroun: 'north-lebanon',
  koura: 'north-lebanon',
  zgharta: 'north-lebanon',
  bsharri: 'north-lebanon',
  bcharre: 'north-lebanon',
  becharre: 'north-lebanon',
  'miniyeh danniyeh': 'north-lebanon',
  'minieh danniyeh': 'north-lebanon',
  'minieh dinnieh': 'north-lebanon',
  'miniyeh danniye': 'north-lebanon',
  akkar: 'akkar',
  zahle: 'beqaa',
  zahleh: 'beqaa',
  'west bekaa': 'beqaa',
  'western beqaa': 'beqaa',
  'west beqaa': 'beqaa',
  rashaya: 'beqaa',
  rachaya: 'beqaa',
  rachaiya: 'beqaa',
  baalbek: 'baalbek-hermel',
  hermel: 'baalbek-hermel',
  sidon: 'south-lebanon',
  saida: 'south-lebanon',
  tyre: 'south-lebanon',
  sour: 'south-lebanon',
  jezzine: 'south-lebanon',
  nabatieh: 'nabatieh',
  nabatiyeh: 'nabatieh',
  marjayoun: 'nabatieh',
  marjeyoun: 'nabatieh',
  hasbaya: 'nabatieh',
  'bint jbeil': 'nabatieh',
}

/** Google's regions (administrative_area_level_1), as plain lowercase names. */
const REGION_BY_GOVERNORATE: Readonly<Record<string, WebsiteRegionSlug>> = {
  beirut: 'beirut',
  'mount lebanon': 'mount-lebanon',
  'keserwan jbeil': 'keserwan-jbeil',
  north: 'north-lebanon',
  'north lebanon': 'north-lebanon',
  akkar: 'akkar',
  bekaa: 'beqaa',
  beqaa: 'beqaa',
  'baalbek hermel': 'baalbek-hermel',
  south: 'south-lebanon',
  'south lebanon': 'south-lebanon',
  nabatieh: 'nabatieh',
  nabatiyeh: 'nabatieh',
  // Google sometimes writes the Arabic name out in Latin letters (Jal El Dib,
  // 21 December 2026: "Jabal Lubnan"), or in French.
  bayrut: 'beirut',
  beyrouth: 'beirut',
  'jabal lubnan': 'mount-lebanon',
  'jabal loubnan': 'mount-lebanon',
  'jabal lebnan': 'mount-lebanon',
  'jbal lubnan': 'mount-lebanon',
  'mont liban': 'mount-lebanon',
  'kesrouan jbeil': 'keserwan-jbeil',
  'kasrawan jubayl': 'keserwan-jbeil',
  shamal: 'north-lebanon',
  'ash shamal': 'north-lebanon',
  'liban nord': 'north-lebanon',
  aakkar: 'akkar',
  biqa: 'beqaa',
  'biqa a': 'beqaa',
  'baalbek el hermel': 'baalbek-hermel',
  'baalbak al hirmil': 'baalbek-hermel',
  janub: 'south-lebanon',
  janoub: 'south-lebanon',
  'liban sud': 'south-lebanon',
  nabatiyah: 'nabatieh',
  'an nabatiyah': 'nabatieh',
}

/**
 * Google's region and district names in Arabic (its languageCode=ar reading),
 * without spaces, dashes or the words محافظة and قضاء. The fallback when the
 * English names are ones we do not know: the Arabic ones are steadier.
 */
const REGION_BY_ARABIC: Readonly<Record<string, WebsiteRegionSlug>> = {
  بيروت: 'beirut',
  جبللبنان: 'mount-lebanon',
  المتن: 'mount-lebanon',
  بعبدا: 'mount-lebanon',
  عاليه: 'mount-lebanon',
  الشوف: 'mount-lebanon',
  كسروانجبيل: 'keserwan-jbeil',
  كسروان: 'keserwan-jbeil',
  جبيل: 'keserwan-jbeil',
  الشمال: 'north-lebanon',
  لبنانالشمالي: 'north-lebanon',
  عكار: 'akkar',
  البقاع: 'beqaa',
  بعلبكالهرمل: 'baalbek-hermel',
  الجنوب: 'south-lebanon',
  لبنانالجنوبي: 'south-lebanon',
  النبطية: 'nabatieh',
}

const arabicKey = (name: string) =>
  name
    .replace(/^(محافظة|قضاء)\s+/, '')
    .replace(/[\s\-–ـ]+/g, '')
    .trim()

const plainName = (name: string) =>
  placeKey(name)
    .replace(/ (district|municipality|governorate|caza|qada)$/, '')
    .replace(/^(el|al) /, '')

export interface AddressPart {
  longText: string
  types: string[]
}

/** Where the town is in Google's address, most specific first. */
const TOWN_TYPES = [
  'locality',
  'administrative_area_level_3',
  'sublocality_level_1',
  'sublocality',
  'neighborhood',
]

function townPart(parts: AddressPart[]): number {
  for (const type of TOWN_TYPES) {
    const index = parts.findIndex((p) => p.types.includes(type) && p.longText.trim() !== '')
    if (index >= 0) return index
  }
  return -1
}

const ARABIC_SCRIPT = /[\u0600-\u06FF]/

/** True when a name is written in Arabic script. */
export function hasArabic(name: string | null | undefined): boolean {
  return !!name && ARABIC_SCRIPT.test(name)
}

/** Arabic letters folded so spellings of one name compare equal. */
const arabicFold = (name: string) =>
  name
    .replace(/^(بلدية|قضاء|محافظة)\s+/, '')
    .replace(/[\s\u064B-\u0652\u0640-]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')

/**
 * A town Google gave in Arabic even when asked for English (21 December 2026:
 * some places, such as Brummana High School, only have Arabic address parts).
 * One of our cities when the Arabic is its Arabic name; else no English town,
 * so the owner types it (the town is required), and the Arabic is kept.
 */
function arabicTown(name: string): Pick<WebsiteLocation, 'town' | 'townAr' | 'townSlug'> {
  const key = arabicFold(cleanTownName(name))
  for (const g of GOVERNORATES) {
    for (const city of g.cities) {
      if (city.ar && arabicFold(city.ar) === key) {
        return { town: city.en, townAr: city.ar, townSlug: city.slug }
      }
    }
  }
  return { town: null, townAr: cleanTownName(name) || null, townSlug: null }
}

/**
 * The website region and town of a Google place's address. `arabicParts` is the
 * same place read in Arabic: Google keeps the order of the parts, so the town
 * is found at the same type there.
 */
export function websiteFromGoogle(
  parts: AddressPart[],
  arabicParts: AddressPart[] = [],
): WebsiteLocation {
  const level = (list: AddressPart[], type: string) =>
    list.find((p) => p.types.includes(type))?.longText ?? ''
  const district = level(parts, 'administrative_area_level_2')
  const governorate = level(parts, 'administrative_area_level_1')
  let region: WebsiteRegionSlug | null =
    REGION_BY_DISTRICT[plainName(district)] ??
    REGION_BY_GOVERNORATE[plainName(governorate)] ??
    REGION_BY_ARABIC[arabicKey(level(arabicParts, 'administrative_area_level_2'))] ??
    REGION_BY_ARABIC[arabicKey(level(arabicParts, 'administrative_area_level_1'))] ??
    null

  const found = parts[townPart(parts)]
  const english = found?.longText ?? null
  let arabic: string | null = null
  if (found) {
    const type = TOWN_TYPES.find((t) => found.types.includes(t))
    arabic = arabicParts.find((p) => type && p.types.includes(type))?.longText ?? null
  }
  const town = hasArabic(english) ? arabicTown(english!) : websiteTown(english, arabic)

  // Google gave no region: one of our cities still says where it is.
  if (!region && town.townSlug) {
    const magazine = GOVERNORATES.find((g) => g.cities.some((c) => c.slug === town.townSlug))
    if (magazine) region = websiteFromMagazine(magazine.slug, town.townSlug).region
  }
  return { region, ...town }
}

/** The website region's name in English or Arabic (other languages read the English). */
export function websiteRegionName(slug: string | null | undefined, locale: string): string {
  const found = WEBSITE_REGIONS.find((r) => r.slug === slug)
  if (!found) return ''
  return locale === 'ar' ? found.ar : found.en
}

/** The town's name in English or Arabic, from a listing's stored town. */
export function websiteTownName(
  listing: { town?: string | null; townAr?: string | null },
  locale: string,
): string {
  if (locale === 'ar' && listing.townAr) return listing.townAr
  return listing.town ?? ''
}

/**
 * Whether a pin sits outside the magazine place it belongs to: 'region' when
 * the pin is in another magazine region, 'city' when the magazine place names
 * a city and the pin is in another (or in none of ours), else null. Only a
 * note for the owner; nothing is refused (18 December 2026).
 */
export function magazineMismatch(
  pin: { governorate: string | null; city: string | null },
  magazine: { governorate?: string | null; city?: string | null },
): 'region' | 'city' | null {
  if (!magazine.governorate) return null
  if (pin.governorate && pin.governorate !== magazine.governorate) return 'region'
  if (magazine.city && pin.city !== magazine.city) return 'city'
  return null
}
