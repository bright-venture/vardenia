import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { PageHero } from '../../../../../components/editorial/PageHero'
import { DestinationQuestions } from '../../../../../components/journey/DestinationQuestions'
import { ListingGrid } from '../../../../../components/ListingGrid'
import {
  BEIRUT_GUIDE_PATH,
  BYBLOS_GUIDE_PATH,
  directoryFor,
} from '../../../../../components/journey/destinations'
import { Link } from '../../../../../i18n/routing'
import { MagazineOpening } from '../../../../../components/magazine/MagazineOpening'
import { hiddenPages } from '../../../../../lib/hidden-pages'
import { findAllLebanonIssue } from '../../../../../lib/issues'
import { findListings } from '../../../../../lib/listings'
import { buildMetadata } from '../../../../../lib/seo'

export const revalidate = 86400
const title = 'Beirut travel guide'
const description =
  'Start in downtown Beirut, follow the waterfront and end in the neighbourhoods with the late tables. Discover places to eat and stay in Beirut, Lebanon.'
const cityHref = directoryFor({ where: 'beirut' })
const questions = [
  {
    id: 'clock-tower',
    question: 'Where is the clock tower in downtown Beirut?',
    answer:
      'The clock tower stands in the middle of Nejmeh Square. Start here for a walk under the sandstone arcades, then head towards the marina.',
    source: {
      label: 'Nejmeh Square on Beirut.com',
      url: 'https://www.beirut.com/en/directory/nejmeh-square/',
    },
  },
  {
    id: 'pigeon-rocks',
    question: 'Where can I see the Pigeon Rocks?',
    answer:
      'Head to Raouché on the Beirut waterfront. For a longer walk, start in Manara and follow the Corniche towards Raouché in the late afternoon.',
    source: {
      label: 'Lebanon Traveler on the Corniche',
      url: 'https://www.lebanontraveler.com/en/magazine/48-hours-in-beirut/',
    },
  },
  {
    id: 'evening',
    question: 'Where should I go after sunset in Beirut?',
    answer:
      'Stay in Raouché for dinner by the sea, or head inland to Hamra for cafés, bars and live music.',
    source: {
      label: 'Lebanon Traveler on evenings in Hamra',
      url: 'https://www.lebanontraveler.com/en/magazine/48-hours-in-beirut/',
    },
  },
]
const stops = [
  [
    'Downtown and the clock tower',
    'Begin among the sandstone arcades and iron balconies of the city centre, around the old clock tower. Walk it early, while the streets are quiet, and stop for coffee under the arches.',
  ],
  [
    'The waterfront',
    'From the centre, head for the sea. The marina and the seafront promenade are made for slow walking, and the Corniche runs on towards Raouché and the Pigeon Rocks if you want to keep going.',
  ],
  [
    'Neighbourhoods and late tables',
    'Leave the water for the neighbourhoods, where old houses, small galleries and cafes fill the side streets. Beirut keeps late hours, so save a table for the evening.',
  ],
]
type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if ((await params).locale !== 'en') notFound()
  const meta = buildMetadata({
    seo: undefined,
    title,
    description,
    path: BEIRUT_GUIDE_PATH,
    locale: 'en',
  })
  const images = [
    {
      url: '/journey/beirut-downtown.webp',
      alt: 'Sandstone arcades and the old clock tower in downtown Beirut',
    },
  ]
  return {
    ...meta,
    alternates: { canonical: BEIRUT_GUIDE_PATH },
    openGraph: { ...meta.openGraph, images },
    twitter: { ...meta.twitter, images },
  }
}

export default async function BeirutGuide({ params }: Props) {
  if ((await params).locale !== 'en') notFound()
  setRequestLocale('en')
  const hidden = await hiddenPages()
  const showDirectory = !hidden.includes('directory')
  const [places, issue] = await Promise.all([
    showDirectory ? findListings({ locale: 'en', governorate: 'beirut', perPage: 3 }) : null,
    hidden.includes('magazine-issues') ? null : findAllLebanonIssue(),
  ])
  return (
    <main className="vd-page-flow">
      <PageHero
        locale="en"
        title="Beirut"
        place={2}
        intro="Sandstone arcades, the old clock tower and the sea a short walk away. Begin in the heart of the city and let the day follow the waterfront."
      />
      <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-12">
        <section id="city-walk" className="border-ink-100 scroll-mt-32 border-t py-14">
          <h2 className="font-display text-ink-900 text-4xl lg:text-5xl">
            From the centre to the sea
          </h2>
          <ol className="mt-10 grid gap-8 lg:grid-cols-3 lg:gap-12">
            {stops.map(([name, body]) => (
              <li key={name} className="border-ink-300 border-t pt-5">
                <h3 className="font-display text-2xl">{name}</h3>
                <p className="mt-3 leading-relaxed">{body}</p>
              </li>
            ))}
          </ol>
        </section>
        {places && places.docs.length > 0 && (
          <section className="border-ink-100 border-t py-14">
            <h2 className="font-display text-4xl lg:text-5xl">Around Beirut</h2>
            <p className="mb-8 mt-4 max-w-prose">
              These places are spread across the city. Open a listing to see its location before
              adding it to your day.
            </p>
            <ListingGrid listings={places.docs} locale="en" kind="related" empty="" />
            <Link className="vd-button mt-8" href={cityHref}>
              Browse the Beirut directory
            </Link>
          </section>
        )}
        <DestinationQuestions
          path={BEIRUT_GUIDE_PATH}
          title={title}
          description={description}
          city="Beirut"
          questions={questions}
        />
        <nav
          id="continue-exploring"
          aria-label="Continue exploring"
          className="border-ink-100 flex scroll-mt-32 flex-wrap gap-8 border-t pt-8"
        >
          <Link className="underline" href="/#ways">
            Back to the scenic way
          </Link>
          <Link className="underline" href={BYBLOS_GUIDE_PATH}>
            Byblos travel guide
          </Link>
          {!hidden.includes('eat-and-drink') && (
            <Link className="underline" href={cityHref.replace('/directory', '/eat-and-drink')}>
              Eat &amp; Drink in Beirut
            </Link>
          )}
          {issue && (
            <Link className="underline" href={`/magazine/issues/${issue.slug}`}>
              Read the All Lebanon issue
              <MagazineOpening href={`/magazine/issues/${issue.slug}`} />
            </Link>
          )}
        </nav>
      </div>
    </main>
  )
}
