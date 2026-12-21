import { GOVERNORATES } from '@vardenia/core/regions'
import { TAXONOMY } from '@vardenia/core/taxonomy'
import type { Business } from '../payload-types'
import { directoryCopy, publicFields } from './directory-public'
import { normalizeForSearch, scoreMatch } from './search-text'

// Search spellings only. Never replace a display name or use these to build links.
// Only group equivalent spellings, not neighbouring towns in the same print edition.
const places: Record<string, string[]> = {
  jbeil: ['Byblos', 'Jbail', 'Jbayl', 'Jbel', 'بيبلوس'],
  tyre: ['Sour', 'Sur', 'Soor', 'Tyr'],
  saida: ['Sidon', 'Sayda', 'Saïda'],
  beirut: ['Beyrouth', 'Bayrut', 'Beyrut'],
  bsharri: ['Bcharre', 'Bsharre', 'Bcharri', 'Bshari', 'Bcharreh'],
  bekaa: ['Beqaa', 'Bekaa Valley', 'Biqa3', 'Be2aa'],
  'west bekaa': ['Western Bekaa', 'West Beqaa', 'Western Beqaa'],
  zahle: ['Zahleh', 'Zahli'],
  hamra: ['الحمراء', 'Al Hamra'],
  'deir el qamar': ['Deir al Qamar', 'Deir el Amar', 'Deir el 2amar'],
  batroun: ['Batrun', 'Batroon'],
  ehden: ['Ehdin'],
  falougha: ['Falouga'],
  tannourine: ['Tannourin', 'Tanourine'],
  keserwan: ['Kesrouan', 'Keserouan', 'Kesserwan'],
  dbayeh: ['Dbaye', 'Dbayé'],
  raouche: ['Raouché', 'Rawche', 'Raoushe'],
  'downtown beirut': ['Beirut Central District', 'وسط البلد', 'وسط مدينة بيروت'],
  tripoli: ['Trablous', 'Trablos', 'Trabls', 'Tarablos'],
  baalbek: ['Baalbak', 'Ba3albak', 'Ba3albek'],
  jounieh: ['Jounie', 'Jouniyeh', 'Jounia'],
  broummana: ['Brummana', 'Broumana', 'Brumana'],
  chtaura: ['Chtoura', 'Shtoura'],
  chouf: ['Shouf', 'Shuf'],
  matn: ['Metn'],
  aley: ['Alay', '3aley', '3alay'],
  akkar: ['3akkar', '3akar'],
  jezzine: ['Jezzin', 'Jazzine'],
  achrafieh: ['Ashrafieh', 'Achrafiyeh'],
  gemmayzeh: ['Gemmayze', 'Gemmaize'],
  faqra: ['Fakra', 'Fa2ra'],
  harissa: ['Harisa', '7arissa'],
  anjar: ['3anjar'],
  'north lebanon': ['North', 'الشمال', 'شمال لبنان'],
  'south lebanon': ['South', 'الجنوب', 'جنوب لبنان', 'Jnoub'],
}

const kinds: Record<string, string[]> = {
  hospitality: ['stay', 'stays', 'lodging', 'إقامة', 'سكن'],
  'food-and-beverage': ['eat and drink', 'food and drink', 'food', 'اكل', 'أكل وشرب'],
  tourism: ['experiences', 'experience', 'تجارب'],
  restaurants: [
    'restaurant',
    'مطاعم',
    'resto',
    'مطعم',
    'mat3am',
    'mata3em',
    'mata3im',
    'mat3em',
    'matam',
    'mataem',
  ],
  cafes: [
    'cafe',
    'coffee',
    'coffee shop',
    'coffee shops',
    'قهوة',
    'قهاوي',
    'مقهى',
    'كافيه',
    'كافيهات',
    'ahwe',
    '2ahwe',
    'ahweh',
    'qahwa',
  ],
  hotels: ['hotel', 'فندق', 'اوتيل', 'اوتيلات', 'fondok', 'fondo2', 'fende2', 'fanade2', 'fanadek'],
  getaways: ['getaway', 'استراحة', 'istiraha', 'estiraha'],
  nightlife: ['night life', 'سهر', 'سهرة', 'سهرات', 'sahra', 'sahrat'],
  pools: ['pool', 'swimming pool', 'swimming pools', 'سباحة', 'مسبح', 'مسابح', 'masba7', 'masebe7'],
  'historic-sites': [
    'historic site',
    'historical sites',
    'ruins',
    'آثار',
    'موقع أثري',
    'مواقع أثرية',
  ],
  festivals: ['festival', 'مهرجان', 'mahrajan'],
  activities: ['activity', 'نشاط', 'نشاطات', 'nashat', 'nashatat'],
  gyms: ['gym', 'fitness', 'نادي رياضي', 'نادي', 'رياضة', 'جيم'],
  malls: ['mall', 'shopping', 'تسوق', 'مول', 'مولات'],
}

function fold(value: string) {
  return normalizeForSearch(value).replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
}
function variants(words: (string | undefined | null)[]) {
  return [
    ...new Set(
      words
        .filter((word): word is string => !!word)
        .map(fold)
        .filter(Boolean),
    ),
  ]
}

// Compare full Latin names only. Keep the original spelling for exact matches
// and avoid treating an isolated numeral as an Arabic letter in unrelated text.
function arabizi(text: string) {
  return text
    .replace(/\b(?:el|al|l) /g, '')
    .replace(/\b(?:w|and) /g, '')
    .replace(/kh|5/g, 'x')
    .replace(/gh|8/g, 'g')
    .replace(/sh|ch/g, 's')
    .replace(/7/g, 'h')
    .replace(/[q23’'aeiouy ]/g, '')
    .replace(/([a-z])\1+/g, '$1')
}

function areaNames(en: string, ar: string) {
  const key = fold(en)
  const words = variants([en, ar, ...(Object.hasOwn(places, key) ? (places[key] ?? []) : [])])
  return [...new Set([...words, ...words.filter((x) => x.startsWith('ال')).map((x) => x.slice(2))])]
}
const regions = new Map<string, string[]>()
const cities = new Map<string, string[]>()
for (const region of GOVERNORATES) {
  regions.set(
    region.slug,
    areaNames(
      region.en === 'North' || region.en === 'South' ? region.en + ' Lebanon' : region.en,
      region.ar,
    ),
  )
  for (const city of region.cities) cities.set(city.slug, areaNames(city.en, city.ar))
}
const labels = new Map<string, string[]>()
for (const category of TAXONOMY) {
  for (const item of [category, ...category.children]) {
    const terms = variants([item.en, item.ar, ...(kinds[item.slug] ?? [])])
    // Both «مطاعم جبيل» and «المطاعم في جبيل» express the same intent.
    labels.set(item.slug, [
      ...terms,
      ...terms.filter((s) => /^[ء-ي]+$/u.test(s) && !s.startsWith('ال')).map((s) => 'ال' + s),
    ])
  }
}

export type SearchRow = Pick<
  Business,
  'id' | 'name' | 'tagline' | 'slug' | 'category' | 'subcategories' | 'city' | 'governorate'
>
export function prepareListing(doc: SearchRow, locale: string) {
  const listing = publicFields(doc, locale)
  const entry = listing.slug ? directoryCopy(listing.slug, locale) : undefined
  const info = entry?.held ? undefined : entry?.search
  const names = variants([listing.name, ...(info?.names ?? [])])
  // A few original titles disagree with their city records. Do not introduce
  // location matches for these listings until an editor confirms the area.
  const area = info?.area ? areaNames(...info.area) : (cities.get(listing.city ?? '') ?? [])
  const areas =
    info && !info.area
      ? []
      : [...new Set([...area, ...(regions.get(listing.governorate ?? '') ?? [])])]
  return {
    id: listing.id,
    names,
    phonetic: entry?.held
      ? []
      : names
          .filter((name) => /^[a-z0-9 ]+$/.test(name))
          .map(arabizi)
          .filter((key) => key.length >= 3),
    text: variants([listing.tagline, info && entry?.en.tagline, info && entry?.ar.tagline]),
    areas,
    categories: [listing.category, ...(listing.subcategories ?? [])].flatMap(
      (key) => labels.get(key ?? '') ?? [],
    ),
  }
}
type Candidate = ReturnType<typeof prepareListing>

// A town can precede or follow a name, dish or category. Check whole phrases
// before dropping connectors, so “in” inside a brand name is never removed.
function withoutArea(q: string, area: string) {
  if (q === area || (q === 'ب' + area && /^[ء-ي]/u.test(area))) return ''
  if (q.startsWith(area + ' ')) return q.slice(area.length + 1)
  if (q.endsWith(' ' + area)) return q.slice(0, -area.length - 1).replace(/ (?:in|fi|في|ب)$/u, '')
  if (q.endsWith(' ب' + area)) return q.slice(0, -area.length - 2)
  return undefined
}

const categoryQueries = new Set([...labels.values()].flat())

// Match a named locality as a whole, prioritising West Bekaa over Bekaa.
// Seeing a city in a tagline alone doesn't put a business in that city.
function splitQuery(rows: Candidate[], q: string) {
  const areas = new Set<string>()
  for (const doc of rows) for (const area of doc.areas) areas.add(area)
  let place = '',
    term = q
  for (const area of areas) {
    if (area.length <= place.length) continue
    const rest = withoutArea(q, area)
    if (rest !== undefined) {
      place = area
      term = rest
    }
  }
  return { place, term }
}

export function listingScores(rows: Candidate[], query: string) {
  const q = fold(query)
  if (!q) return []
  const { place, term } = splitQuery(rows, q)
  const category = categoryQueries.has(term)
  const key = /^[a-z0-9 ]+$/.test(term) ? arabizi(term) : ''
  function rank(doc: Candidate) {
    // A brand may itself start with a city, e.g. Matn Nafas.
    if (doc.names.includes(q)) return 10
    if (place && !doc.areas.includes(place)) return 0
    if (!term) return 8
    if (doc.names.includes(term)) return 9
    if (category) return doc.categories.includes(term) ? 8 : 0
    if (
      key.length >= 3 &&
      doc.phonetic.includes(key) &&
      (/[23578]/.test(term) || doc.names.some((n) => /[23578]/.test(n)))
    )
      return 7
    if (doc.names.some((name) => name.startsWith(term))) return 6
    if (doc.names.some((name) => name.includes(term))) return 5
    if (doc.text.some((text) => text.includes(term))) return 4
    return 0
  }

  const matches = rows.map((doc) => ({ doc, score: rank(doc) })).filter((match) => match.score > 0)
  if (matches.length || category || term.length < 3) return matches

  // Only consult typo tolerance after direct matches have failed. Score repeated
  // area and category labels once per query, never cache the user's query.
  const seen = new Map<string, number>()
  const latin = /[a-z]/.test(term)
  function fuzzy(field: string) {
    const saved = seen.get(field)
    if (saved !== undefined) return saved
    const score = latin === /[a-z]/.test(field) ? scoreMatch(term, field) : 0
    seen.set(field, score)
    return score
  }
  return rows.flatMap((doc) => {
    if (place && !doc.areas.includes(place)) return []
    const score = Math.max(
      0,
      ...doc.names.map(fuzzy),
      ...doc.categories.map(fuzzy),
      ...doc.text.map(fuzzy),
      ...(place ? [] : doc.areas.map(fuzzy)),
    )
    return score >= 0.65 ? [{ doc, score }] : []
  })
}
