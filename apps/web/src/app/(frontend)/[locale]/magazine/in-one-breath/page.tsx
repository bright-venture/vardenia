import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@vardenia/i18n'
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
  return buildMetadata({
    locale,
    seo: undefined,
    path: '/magazine/in-one-breath',
    title: locale === 'ar' ? 'بنَفَس واحد' : 'In one breath',
    description:
      locale === 'ar'
        ? 'فيك تلفظ اسم هالمجلّة الألمانية صحّ من أوّل مرّة؟'
        : 'Can you pronounce this German magazine title from 1663 on your first try? Say it aloud, then check the pronunciation guide.',
  })
}

export default async function InOneBreath({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  await notFoundIfHidden('magazine')
  const t = await getTranslations()

  return (
    <main className={styles.game} lang="en" dir="ltr">
      <Link
        className={`${styles.back} inline-flex min-h-11 items-center`}
        href="/magazine"
        lang={locale}
      >
        {t('magazine.title')}
      </Link>
      <h1 className={styles.pair}>
        <span>In one breath.</span>
        <span lang="ar" dir="rtl">
          بنَفَس واحد.
        </span>
      </h1>
      <div className={styles.pair}>
        <p>Can you pronounce the name of this German magazine correctly on your first try?</p>
        <p lang="ar" dir="rtl">
          فيك تلفظ اسم هالمجلّة الألمانية صحّ من أوّل مرّة؟
        </p>
      </div>

      <section className={styles.specimen} aria-label="Pronunciation challenge">
        <div className={styles.dateline}>
          <span>Hamburg, 1663</span>
          <span lang="ar" dir="rtl">
            هامبورغ، ١٦٦٣
          </span>
        </div>
        <p className={styles.name} lang="de">
          <span>Erbauliche</span> <em>Monaths-</em>
          <span>Unterredungen</span>
        </p>
        <div className={styles.clue}>
          <p>Try it out loud before you peek at the guide.</p>
          <p lang="ar" dir="rtl">
            جرّب تقول الاسم بصوت عالي قبل ما تطلّع عاللفظ.
          </p>
        </div>
      </section>

      <Listen arabic={locale === 'ar'} />
      <details>
        <summary>
          <span>Try it syllable by syllable</span>
          <span aria-hidden="true">+</span>
          <span lang="ar" dir="rtl">
            جرّبها مقطع مقطع
          </span>
        </summary>
        <p className={styles.syllables} lang="de">
          Er·bau·li·che / Mo·naths / Un·ter·re·dun·gen
        </p>
        <div className={styles.pair}>
          <p>
            Start with <i lang="de">Erbauliche</i>. The <i>au</i> in <i lang="de">bau</i> sounds
            like the <i>ow</i> in <i>cow</i>.
          </p>
          <p lang="ar" dir="rtl">
            جرّبها عَ مهلك، جزء جزء. اللفظ التقريبي: إرباوليشه، موناتس، أونترريدونغن.
          </p>
        </div>
      </details>
      <details>
        <summary>
          <span>The story behind the name</span>
          <span aria-hidden="true">+</span>
          <span lang="ar" dir="rtl">
            القصّة ورا الاسم
          </span>
        </summary>
        <div className={styles.pair}>
          <div>
            <h2>Hamburg, 1663</h2>
            <p>
              Johann Rist founded this publication in 1663. It is often considered the world’s first
              magazine. The German title means “Edifying Monthly Discussions.”
            </p>
          </div>
          <div lang="ar" dir="rtl">
            <h2>هامبورغ، ١٦٦٣</h2>
            <p>
              أسّسها يوهان ريست في هامبورغ عام ١٦٦٣. وتُعَدّ من أوائل المجلّات في العالم، ويعني
              اسمها «حوارات شهرية تثقيفية».
            </p>
          </div>
        </div>
      </details>
      <div className={styles.resources}>
        <a href="https://books.google.com/books?id=pfFCAAAAcAAJ">
          Read the January 1663 issue{' '}
          <span lang="ar" dir="rtl">
            تصفّح عدد كانون الثاني ١٦٦٣
          </span>
        </a>
      </div>
    </main>
  )
}
