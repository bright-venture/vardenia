/**
 * One-off (22 December 2026): a hotel and its partner account, for testing only.
 * Prints the sign-in at the end. Run: pnpm exec tsx src/seed/qa-hotel.ts
 */
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { config as loadEnv } from 'dotenv'
import { getPayload } from 'payload'
import { assertSeedTarget } from './guard'
import { placeholderImage } from './images'
import { richText } from './rich-text'

loadEnv({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env') })
const { default: config } = await import('../payload.config')

const SLUG = 'qa-test-hotel'
const EMAIL = 'qa-hotel@vardenia.local'
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

console.log(`Creating on ${assertSeedTarget()}`)
const payload = await getPayload({ config })
const any = (v: unknown) => v as never

const found = await payload.find({
  collection: 'businesses',
  where: { slug: { equals: SLUG } },
  limit: 1,
  depth: 0,
  draft: true,
  overrideAccess: true,
})
if (found.docs[0])
  throw new Error(`${SLUG} already exists (id ${found.docs[0].id}). Nothing changed.`)

const img = await placeholderImage({ label: 'QA Test Hotel', seed: 7 })
const hero = await payload.create({
  collection: 'media',
  data: any({ alt: 'QA Test Hotel', credit: 'QA test', usageRights: 'owned' }),
  file: { data: img, mimetype: 'image/jpeg', name: 'qa-test-hotel.jpg', size: img.length },
})

const hotel = await payload.create({
  collection: 'businesses',
  locale: 'en',
  data: any({
    name: 'QA Test Hotel',
    slug: SLUG,
    tagline: 'For testing only',
    description: richText(['A test hotel for QA. Not a real place.']),
    heroImage: hero.id,
    category: 'hospitality',
    subcategories: ['hotels'],
    governorate: 'beirut',
    city: 'beirut',
    address: 'QA test street',
    location: [35.5199, 33.8886],
    openingHours: WEEK.map((d) => ({ day: d, opens: '00:00', closes: '23:59', closed: false })),
    amenities: ['wifi'],
    tier: 'silver',
    booking: { enabled: true },
    _status: 'published',
  }),
})

const room = await payload.create({
  collection: 'room-types',
  locale: 'en',
  data: any({
    business: hotel.id,
    name: 'QA Double Room',
    kind: 'room',
    rooms: 3,
    sleepsAdults: 2,
    options: [
      {
        breakfast: false,
        cancellation: 'free',
        freeCancellationDays: 1,
        payment: 'at-property',
        price: 100,
      },
    ],
  }),
})

await payload.create({
  collection: 'room-availability',
  data: any({ roomType: room.id, business: hotel.id, startsOn: day(1), endsOn: day(90), rooms: 3 }),
})

const password = randomBytes(9).toString('base64url')
await payload.create({
  collection: 'business-users',
  data: any({
    name: 'QA Hotel Partner',
    email: EMAIL,
    password,
    businesses: [hotel.id],
    _verified: true,
  }),
})

console.log(`\nHotel id ${hotel.id}, room type ${room.id}, open ${day(1)} to ${day(90)}`)
console.log(
  `Sign in at /en/partner/login (Businesses tab)\nEmail:    ${EMAIL}\nPassword: ${password}`,
)
process.exit(0)
