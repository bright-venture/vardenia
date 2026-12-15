import { JsonLd } from '../JsonLd'
import { pageSchema } from '../../lib/structured-data'

type Props = {
  path: string
  title: string
  description: string
  city: string
  alternateName?: string
  questions: {
    id: string
    question: string
    answer: string
    source: { label: string; url: string }
  }[]
}

export function DestinationQuestions({
  path,
  title,
  description,
  city,
  alternateName,
  questions,
}: Props) {
  const guide = pageSchema({ path, name: title, description, locale: 'en' })
  const destinationId = `${guide.url}#destination`
  return (
    <section id="plan-your-visit" className="border-ink-100 scroll-mt-32 border-t py-14">
      <JsonLd
        data={{
          ...guide,
          mainEntity: {
            '@type': 'TouristDestination',
            '@id': destinationId,
            name: city,
            alternateName,
            containedInPlace: { '@type': 'Country', name: 'Lebanon' },
          },
          hasPart: questions.map(({ id, question, answer, source }) => ({
            '@type': 'Question',
            '@id': `${guide.url}#${id}`,
            about: { '@id': destinationId },
            name: question,
            acceptedAnswer: { '@type': 'Answer', text: answer, citation: source.url },
          })),
        }}
      />
      <h2 className="font-display text-ink-900 text-4xl lg:text-5xl">Visiting {city}</h2>
      <div className="mt-8 space-y-6">
        {questions.map(({ id, question, answer, source }) => (
          <div
            key={id}
            id={id}
            className="border-ink-300 grid scroll-mt-32 gap-3 border-t pt-5 lg:grid-cols-3 lg:gap-12"
          >
            <h3 className="font-display text-2xl">{question}</h3>
            <div className="lg:col-span-2">
              <p className="max-w-prose leading-relaxed">{answer}</p>

              <a
                href={source.url}
                className="text-ink-500 mt-2 inline-block text-sm underline underline-offset-4"
              >
                {source.label}
              </a>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
