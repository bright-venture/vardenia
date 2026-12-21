import { GOVERNORATES } from '@vardenia/core/regions'
import { readWebsiteRegion, websiteFromMagazine } from '@vardenia/core/website-location'
export type Feeling =
  'all' | 'coast' | 'mountain' | 'heritage' | 'nature' | 'villages' | 'harbours' | 'sunsets'
export const DESTINATIONS = [
  {
    id: 'byblos',
    name: 'Byblos',
    ar: 'جبيل',
    region: 'Jbeil',
    regionAr: 'جبيل',
    where: 'jbeil',
    feeling: 'coast',
    image: 'byblos.webp',
    lat: 34.1222,
    lon: 35.6424,
    alt: 'Fishing boats in the old harbour of Byblos',
    note: 'Follow the harbour into the old town, past stone façades and narrow lanes.',
    noteAr: 'من المرفأ إلى البلدة القديمة، بين الواجهات الحجرية والأزقة الضيقة.',
    source: 'https://documents1.worldbank.org/curated/en/951351468054863844/pdf/397870LB.pdf',
  },
  {
    id: 'bsharri',
    name: 'Bsharri',
    ar: 'بشري',
    region: 'The North',
    regionAr: 'الشمال',
    where: 'bsharri',
    feeling: 'mountain',
    image: 'bsharri.webp',
    lat: 34.2511,
    lon: 36.0111,
    alt: 'Bsharri village beneath the slopes of Mount Lebanon',
    note: 'Red roofs, mountain slopes and a view that invites a longer pause.',
    noteAr: 'قرميد أحمر ومنحدرات جبلية وإطلالة تدعوك إلى البقاء.',
    source: 'https://en.wikipedia.org/wiki/Bsharri',
  },
  {
    id: 'beirut',
    // The place alone: the region (Beirut) is already the title above it.
    name: 'Raouché',
    ar: 'الروشة',
    region: 'Beirut',
    regionAr: 'بيروت',
    where: 'beirut',
    feeling: 'heritage',
    image: 'beirut.webp',
    lat: 33.8899,
    lon: 35.4703,
    alt: 'Pigeon Rocks rising from the Mediterranean at Raouché in Beirut',
    note: 'At Raouché, the Mediterranean opens up beside the everyday life of the city.',
    noteAr: 'في الروشة، يمتد المتوسط إلى جانب إيقاع المدينة اليومي.',
    source: 'https://www.wikidata.org/wiki/Q12219879',
  },
  {
    id: 'baalbek',
    name: 'Baalbek',
    ar: 'بعلبك',
    region: 'Bekaa',
    regionAr: 'البقاع',
    where: 'baalbek',
    feeling: 'heritage',
    image: 'baalbek.webp',
    lat: 34.0067,
    lon: 36.2033,
    alt: 'The six surviving columns of the Temple of Jupiter at Baalbek',
    note: 'Look up at the columns, then closer at the carved stone below them.',
    noteAr: 'ارفع نظرك إلى الأعمدة، ثم تأمل نقوش الحجر عند قدميك.',
    source: 'https://en.wikipedia.org/wiki/Temple_of_Jupiter_(Baalbek)',
  },
  {
    id: 'tyre',
    name: 'Tyre',
    ar: 'صور',
    region: 'The South',
    regionAr: 'الجنوب',
    where: 'tyre',
    feeling: 'coast',
    image: 'tyre.webp',
    lat: 33.2708,
    lon: 35.1961,
    alt: 'Fishing boats and buildings around the harbour in Tyre',
    note: 'Boats, pale façades and a southern town gathered around its harbour.',
    noteAr: 'قوارب وواجهات مضيئة ومدينة جنوبية تجتمع حول مرفئها.',
    source: 'https://en.wikipedia.org/wiki/Tyre,_Lebanon',
  },
  {
    id: 'deir-el-qamar',
    name: 'Deir el Qamar',
    ar: 'دير القمر',
    region: 'Chouf',
    regionAr: 'الشوف',
    where: 'chouf',
    feeling: 'mountain',
    // A stone lane and arch (11 Nov 2026; it was the Fakhreddine Mosque). A
    // new file name, so no cache keeps serving the old picture.
    image: 'deir-el-qamar-village.webp',
    lat: 33.698,
    lon: 35.5645,
    alt: 'Stone houses and red roofs of Deir el Qamar in the evening light',
    note: 'Warm stone houses and red roofs in the evening light of a Chouf village.',
    noteAr: 'بيوت حجرية دافئة وسقوف حمراء في ضوء المساء في إحدى قرى الشوف.',
    source: 'https://commons.wikimedia.org/wiki/Category:Fakhreddine_Mosque',
  },
  // Matn, the seventh region (11 Nov 2026). Last, so the places that refer to
  // a destination by its position (About, the header menus) keep theirs.
  {
    id: 'broummana',
    name: 'Broummana',
    ar: 'برمانا',
    region: 'Matn',
    regionAr: 'المتن',
    where: 'matn',
    feeling: 'mountain',
    image: 'broummana.webp',
    lat: 33.8825,
    lon: 35.6283,
    alt: 'Broummana spread across its green hillside above Beirut, seen from Hazmieh',
    note: 'Pine slopes, cool summer evenings and the lights of Beirut below.',
    noteAr: 'منحدرات من الصنوبر، وأمسيات صيفية منعشة، وأضواء بيروت في الأسفل.',
    source: 'https://en.wikipedia.org/wiki/Broummana',
  },
] as const
export type Destination = (typeof DESTINATIONS)[number]

/**
 * A photograph for the "Take the scenic way" scenes that is not one of the
 * destinations above (11 November 2026): the scenes are being given their own
 * pictures, one by one. Same files as a destination: `<image>` at 1600x1200 and
 * `<image>-m` at 640x480, in public/journey.
 */
export interface ScenePhoto {
  id: string
  name: string
  ar: string
  image: string
  lat: number
  lon: number
  alt: string
}
export const SCENE_PHOTOS: Record<string, ScenePhoto> = {
  'beirut-downtown': {
    id: 'beirut-downtown',
    name: 'Downtown Beirut',
    ar: 'وسط بيروت',
    image: 'beirut-downtown.webp',
    // Nejmeh Square and its clock tower (Wikipedia and OpenStreetMap agree).
    lat: 33.8967,
    lon: 35.5046,
    alt: 'Sandstone arcades and the clock tower of Nejmeh Square in downtown Beirut',
  },
  arz: {
    id: 'arz',
    name: 'Arz',
    ar: 'الأرز',
    image: 'arz.webp',
    // The Cedars of God, above Bsharri (Wikipedia).
    lat: 34.245,
    lon: 36.0481,
    alt: 'Old cedars in the snow beside a mountain road at Arz, above Bsharri',
  },
  'byblos-harbour': {
    id: 'byblos-harbour',
    name: 'Byblos',
    ar: 'جبيل',
    image: 'byblos-harbour.webp',
    lat: 34.1222,
    lon: 35.6424,
    alt: 'Fishing boats in the old harbour of Byblos, below stone houses and the old castle',
  },
}
export const routePath =
  'M640 0 C680 180 210 200 260 430 S850 690 680 980 S170 1130 270 1440 S890 1690 650 1990 S440 2240 500 2400'
export function coordinates(p: { lat: number; lon: number }) {
  return `${p.lat.toFixed(4)}° N   ${p.lon.toFixed(4)}° E`
}
/**
 * The directory filtered to a destination's area.
 *
 * The directory's `where` takes a governorate only; a city goes in
 * `city`, under its governorate (see parseFilterState). Four of the six
 * destinations are cities (Jbeil, Bsharri, Tyre, Chouf), and sent as
 * `where` they were silently dropped, so "Explore this region" opened the
 * whole directory. A city now names its governorate as well.
 */
export function directoryFor(p: { where: string }) {
  // The destinations name magazine places; the directory filters on the
  // website's regions and towns (18 December 2026), so each is mapped across.
  const region = readWebsiteRegion(p.where)
  if (region) return `/directory?where=${region}`
  const parent = GOVERNORATES.find((g) => g.cities.some((d) => d.slug === p.where))
  if (!parent) return '/directory'
  const site = websiteFromMagazine(parent.slug, p.where)
  if (!site.region) return '/directory'
  return site.townSlug && site.townSlug !== site.region
    ? `/directory?where=${site.region}&city=${site.townSlug}`
    : `/directory?where=${site.region}`
}

export const BYBLOS_GUIDE_PATH = '/destinations/byblos'
export const BEIRUT_GUIDE_PATH = '/destinations/beirut'

export function destinationHref(place: { id: string; where: string }, locale: string): string {
  if (locale === 'en' && place.id === 'byblos') return BYBLOS_GUIDE_PATH
  if (locale === 'en' && place.id === 'beirut') return BEIRUT_GUIDE_PATH
  return directoryFor(place)
}

/** Scenic photographs open the destination they actually depict. */
export function sceneDirectoryFor(id: string, locale = ''): string {
  const sceneDestination: Record<string, string> = {
    'beirut-downtown': 'beirut',
    arz: 'bsharri',
    'byblos-harbour': 'byblos',
  }
  const destination = DESTINATIONS.find((place) => place.id === (sceneDestination[id] ?? id))
  return destination ? destinationHref(destination, locale) : '/directory'
}

export const FEATURED_DESTINATIONS = [
  {
    id: 'batroun-harbour',
    where: 'batroun',
    lat: 34.256,
    lon: 35.658,
    image: 'featured-places/batroun-harbour.webp',
    themes: ['coast', 'harbours', 'heritage', 'sunsets'],
  },
  {
    id: 'sawfar-autumn',
    where: 'aley',
    lat: 33.81,
    lon: 35.7,
    image: 'featured-places/sawfar.webp',
    themes: ['mountain', 'nature', 'villages'],
  },
  {
    id: 'bekaa-lake',
    where: 'western-beqaa',
    lat: 33.55,
    lon: 35.69,
    image: 'featured-places/bekaa.webp',
    themes: ['nature', 'sunsets'],
  },
  {
    id: 'beirut-skyline',
    where: 'beirut',
    lat: 33.903,
    lon: 35.498,
    image: 'beirut-skyline.webp',
    themes: ['coast', 'harbours', 'heritage', 'sunsets'],
  },
  {
    id: 'barouk-reservoir',
    where: 'barouk',
    lat: 33.7,
    lon: 35.68,
    image: 'featured-places/barouk-reservoir.webp',
    themes: ['mountain', 'nature'],
  },
  {
    id: 'jezzine-waterfall',
    where: 'jezzine',
    lat: 33.546,
    lon: 35.584,
    image: 'featured-places/jezzine.webp',
    themes: ['mountain', 'nature', 'villages'],
  },
  {
    id: 'faqra-ruins',
    where: 'faqra-faraya',
    lat: 33.998,
    lon: 35.807,
    image: 'featured-places/faqra-ruins.webp',
    themes: ['mountain', 'heritage'],
  },
] as const satisfies readonly {
  id: string
  where: string
  lat: number
  lon: number
  image: string
  themes: readonly Feeling[]
}[]
export type FeaturedDestination = (typeof FEATURED_DESTINATIONS)[number]
export const ROUTE_PLACES = [...DESTINATIONS, ...FEATURED_DESTINATIONS]

export function matchesFeeling(place: { themes: readonly Feeling[] }, feeling: Feeling) {
  return feeling === 'all' || place.themes.includes(feeling)
}
