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
const title = 'Byblos (Jbeil) travel guide'
const description =
  'Walk from the old harbour through the souk to the archaeological site in Byblos, Lebanon. Discover places to eat and stay in the wider Jbeil district.'
const cityHref = directoryFor({ where: 'jbeil' })
const questions = [
  {
    id: 'jbeil',
    question: 'Are Byblos and Jbeil the same place?',
    answer:
      'Yes. Jbeil is the Arabic name for Byblos, a coastal town about 40 km north of Beirut. The wider district is also called Jbeil, so check the location when booking a stay near the old harbour.',
    source: {
      label: 'Byblos on the Umayyad Route (PDF)',
      url: 'https://lcf.lau.edu.lb/images/umayyad-byblos.pdf',
    },
  },
  {
    id: 'old-souk',
    question: 'Can I walk from Byblos harbour to the castle?',
    answer:
      'Yes. Leave the fishing boats behind and walk inland through the old souk towards the castle. The market lanes are a good place to stop for coffee or look for local crafts.',
    source: {
      label: 'The old souk from the Municipality of Byblos',
      url: 'https://www.jbail-byblos.gov.lb/baldati/project.php?id=12&la=en',
    },
  },
  {
    id: 'archaeological-site',
    question: 'What can I see at the Byblos archaeological site?',
    answer:
      'Look for the remains of Bronze Age temples, Persian fortifications and a Roman road alongside the Crusader castle. Check opening hours and admission before you visit.',
    source: {
      label: 'Byblos at the UNESCO World Heritage Centre',
      url: 'https://whc.unesco.org/en/list/295/',
    },
  },
]
const stops = [
  [
    'The old harbour',
    'Begin at the water. Follow the quay past the fishing boats, then turn inland towards the stone lanes of the old town. Save a waterside table for the way back.',
  ],
  [
    'The old souk',
    'Leave the waterfront for the market lanes. Browse the small shops or stop for coffee before continuing towards the castle. This is the stretch to linger over if you have no fixed schedule.',
  ],
  [
    'The archaeological site',
    'At the castle, the walk changes scale. The Crusader walls share the site with much earlier remains, including Bronze Age temples. Check admission and opening hours before making this your final stop.',
  ],
]
type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if ((await params).locale !== 'en') notFound()
  const meta = buildMetadata({
    seo: undefined,
    title,
    description,
    path: BYBLOS_GUIDE_PATH,
    locale: 'en',
  })
  const images = [
    { url: '/journey/byblos-hero.webp', alt: 'Fishing boats in the old harbour of Byblos' },
  ]
  return {
    ...meta,
    alternates: { canonical: BYBLOS_GUIDE_PATH },
    openGraph: { ...meta.openGraph, images },
    twitter: { ...meta.twitter, images },
  }
}

export default async function ByblosGuide({ params }: Props) {
  if ((await params).locale !== 'en') notFound()
  setRequestLocale('en')
  const hidden = await hiddenPages()
  const showDirectory = !hidden.includes('directory')
  const [places, issue] = await Promise.all([
    showDirectory ? findListings({ locale: 'en', city: 'jbeil', perPage: 3 }) : null,
    hidden.includes('magazine-issues') ? null : findAllLebanonIssue(),
  ])
  return (
    <main className="vd-page-flow">
      <PageHero
        locale="en"
        title="Byblos (Jbeil)"
        intro="On the Lebanese coast north of Beirut, fishing boats, market lanes and a Crusader castle sit within one walk. Start at the old harbour and take the slow route inland."
      />
      <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-12">
        <section id="old-town-walk" className="border-ink-100 scroll-mt-32 border-t py-14">
          <h2 className="font-display text-ink-900 text-4xl lg:text-5xl">From harbour to castle</h2>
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
            <h2 className="font-display text-4xl lg:text-5xl">Around Jbeil</h2>
            <p className="mb-8 mt-4 max-w-prose">
              These places are spread across the wider city. Open a listing to see its location
              before adding it to your day.
            </p>
            <ListingGrid listings={places.docs} locale="en" kind="related" empty="" />
            <Link className="vd-button mt-8" href={cityHref}>
              Browse the Jbeil directory
            </Link>
          </section>
        )}
        <DestinationQuestions
          path={BYBLOS_GUIDE_PATH}
          title={title}
          description={description}
          city="Byblos"
          alternateName="Jbeil"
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
          <Link className="underline" href={BEIRUT_GUIDE_PATH}>
            Beirut travel guide
          </Link>
          {!hidden.includes('eat-and-drink') && (
            <Link className="underline" href={cityHref.replace('/directory', '/eat-and-drink')}>
              Eat &amp; Drink in Jbeil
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
