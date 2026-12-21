import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { getMessages } from '@vardenia/i18n/messages'
import { isLocale, dirFor } from '@vardenia/i18n'
import { Link } from '../../../../../i18n/routing'
import { notFoundIfHidden } from '../../../../../lib/hidden-pages'
import { buildMetadata } from '../../../../../lib/seo'
import styles from './game.module.css'
import { Listen } from './Listen'

export const revalidate = 86400

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const copy = getMessages(locale).magazine.pronunciation
  return buildMetadata({
    locale,
    seo: undefined,
    path: '/magazine/in-one-breath',
    title: copy.name,
    description:
      locale === 'en'
        ? 'Can you pronounce this German magazine title from 1663 on your first try? Say it aloud, then check the pronunciation guide.'
        : copy.ask,
  })
}

export default async function InOneBreath({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  await notFoundIfHidden('magazine')
  const t = await getTranslations()
  // Keep the printed English and Arabic pairing for both original editions.
  const primary = locale === 'ar' ? 'en' : locale
  const copy = getMessages(primary).magazine.pronunciation
  const arabic = getMessages('ar').magazine.pronunciation
  const words = getMessages(locale).magazine.pronunciation

  return (
    <main className={styles.game} lang={primary} dir={dirFor(primary)}>
      <Link
        className={`${styles.back} inline-flex min-h-11 items-center`}
        href="/magazine"
        lang={locale}
      >
        {t('magazine.title')}
      </Link>
      <h1 className={styles.pair}>
        <span>
          {copy.name}
          {primary === 'zh' ? '。' : primary === 'ur' ? '۔' : '.'}
        </span>
        <span lang="ar" dir="rtl">
          {arabic.name}.
        </span>
      </h1>
      <div className={styles.pair}>
        <p>{copy.ask}</p>
        <p lang="ar" dir="rtl">
          {arabic.ask}
        </p>
      </div>

      <section className={styles.specimen} aria-label={words.challenge}>
        <div className={styles.dateline}>
          <span>{copy.place}</span>
          <span lang="ar" dir="rtl">
            {arabic.place}
          </span>
        </div>
        <p className={styles.name} dir="ltr" lang="de">
          <span>Erbauliche</span> <em>Monaths-</em>
          <span>Unterredungen</span>
        </p>
        <div className={styles.clue}>
          <p>{copy.clue}</p>
          <p lang="ar" dir="rtl">
            {arabic.clue}
          </p>
        </div>
      </section>

      <Listen locale={locale} words={words} />
      <details>
        <summary>
          <span>{copy.syllables}</span>
          <span aria-hidden="true">+</span>
          <span lang="ar" dir="rtl">
            {arabic.syllables}
          </span>
        </summary>
        <p className={styles.syllables} dir="ltr" lang="de">
          Er·bau·li·che / Mo·naths / Un·ter·re·dun·gen
        </p>
        <div className={styles.pair}>
          <p>
            {primary === 'en' ? (
              <>
                Start with <i lang="de">Erbauliche</i>. The <i>au</i> in <i lang="de">bau</i> sounds
                like the <i>ow</i> in <i>cow</i>.
              </>
            ) : (
              copy.tip
            )}
          </p>
          <p lang="ar" dir="rtl">
            {arabic.tip}
          </p>
        </div>
      </details>
      <details>
        <summary>
          <span>{copy.story}</span>
          <span aria-hidden="true">+</span>
          <span lang="ar" dir="rtl">
            {arabic.story}
          </span>
        </summary>
        <div className={styles.pair}>
          <div>
            <h2>{copy.place}</h2>
            <p>{copy.history}</p>
          </div>
          <div lang="ar" dir="rtl">
            <h2>{arabic.place}</h2>
            <p>{arabic.history}</p>
          </div>
        </div>
      </details>
      <div className={styles.resources}>
        <a href="https://books.google.com/books?id=pfFCAAAAcAAJ">
          {copy.read}{' '}
          <span lang="ar" dir="rtl">
            {arabic.read}
          </span>
        </a>
      </div>
    </main>
  )
}
