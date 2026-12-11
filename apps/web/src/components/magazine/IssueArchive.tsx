import { formatDate, type Locale } from '@vardenia/i18n'
import { getTranslations } from 'next-intl/server'
import { Link } from '../../i18n/routing'
import { findIssues } from '../../lib/issues'
import { readerIssues, issueCover } from '../../lib/issue-presentation'
import { DesktopEditionView } from '../editorial/DesktopEditionView'
import { MagazineCover } from './MagazineCover'

export async function IssueArchive({
  locale,
  standalone = false,
}: {
  locale: Locale
  standalone?: boolean
}) {
  const Heading = standalone ? 'h1' : 'h2'
  const t = await getTranslations()
  const result = await findIssues(locale)

  const desktopIssues = locale === 'en' ? readerIssues(result.docs) : []
  function issueCard(issue: (typeof result.docs)[number]) {
    return (
      <article className="vd-issue-card" key={issue.id} data-vd-reveal>
        <Link href={`/magazine/issues/${issue.slug}`} className="group block">
          <MagazineCover
            media={issueCover(issue, locale)}
            sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
          />
          <p className="text-ink-500 mt-3 text-xs uppercase tabular-nums tracking-widest">
            {t('magazine.issueNumber', { number: issue.issueNumber })}
          </p>
          <h3 dir="auto" className="font-display text-ink-900 mt-1 text-xl leading-snug">
            {issue.title}
          </h3>
          {issue.publishedAt ? (
            <time className="text-ink-500 mt-1 block text-xs" dateTime={issue.publishedAt}>
              {formatDate(new Date(issue.publishedAt), locale as Locale)}
            </time>
          ) : null}
        </Link>
      </article>
    )
  }

  return (
    <section
      id="archive"
      aria-labelledby="archive-title"
      tabIndex={-1}
      className="border-ink-100 mt-12 scroll-mt-28 border-t pt-10"
    >
      <Heading id="archive-title" className="font-display text-4xl">
        {t('magazine.issues')}
      </Heading>
      {result.docs.length === 0 ? (
        <p className="vd-archive-empty text-ink-500 mt-16">{t('magazine.noIssues')}</p>
      ) : (
        <div className="vd-issue-grid mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {locale === 'en' ? (
            <DesktopEditionView
              locale={locale}
              desktop={
                desktopIssues.length ? (
                  desktopIssues.map(issueCard)
                ) : (
                  <p className="vd-archive-empty">{t('magazine.noIssues')}</p>
                )
              }
            >
              {result.docs.map(issueCard)}
            </DesktopEditionView>
          ) : (
            result.docs.map(issueCard)
          )}
        </div>
      )}
    </section>
  )
}
