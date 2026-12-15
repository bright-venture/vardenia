import { PublicPageSchema } from '../../../../components/PublicPageSchema'
import type { Locale } from '@vardenia/i18n'
import { buildMetadata } from '../../../../lib/seo'
import { publicPageCopy } from '../../../../lib/public-page-copy'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { requireLocale } from '../../../../lib/require-locale'
import { PhotographyCredits } from '../../../../components/journey/PhotographyCredits'
const descriptions: Record<Locale, string> = {
  en: publicPageCopy['/credits'].description,
  ar: 'تعرّف إلى مصوّري لبنان ومصادر الصور والخرائط وتراخيص استخدامها على موقع فاردينيا.',
  fr: 'Retrouvez les photographes, les sources des images et des cartes du Liban et les licences utilisées par Vardenia.',
  es: 'Consulta los créditos, las fuentes y las licencias de las fotos y los mapas del Líbano publicados en Vardenia.',
  pt: 'Consulte os créditos, as fontes e as licenças das fotos e dos mapas do Líbano publicados na Vardenia.',
  ru: 'Авторы, источники и лицензии фотографий и карт Ливана на сайте Vardenia.',
  zh: '查看 Vardenia 所用黎巴嫩照片和地图的作者、来源及许可信息。',
  hi: 'Vardenia पर लेबनान की तस्वीरों और नक्शों के रचनाकारों, स्रोतों और लाइसेंस की जानकारी देखें।',
  bn: 'Vardenia-তে প্রকাশিত লেবাননের ছবি ও মানচিত্রের নির্মাতা, উৎস ও লাইসেন্সের তথ্য দেখুন।',
  ur: 'Vardenia پر لبنان کی تصاویر اور نقشوں کے تخلیق کاروں، ذرائع اور لائسنس کی تفصیل دیکھیں۔',
}

type Props = { params: Promise<{ locale: string }> }
export async function generateMetadata({ params }: Props) {
  const locale = requireLocale((await params).locale)
  const t = await getTranslations({ locale, namespace: 'journey' })
  return buildMetadata({
    seo: null,
    path: '/credits',
    locale,
    title: locale === 'en' ? publicPageCopy['/credits'].title : t('credits'),
    description: descriptions[locale],
  })
}
export default async function CreditsPage({ params }: Props) {
  const locale = requireLocale((await params).locale)
  setRequestLocale(locale)
  const t = await getTranslations({ locale, namespace: 'journey' })
  return (
    <main className="vd-credits-page">
      <PublicPageSchema
        locale={locale}
        path="/credits"
        name={t('credits')}
        description={descriptions[locale]}
      />
      <h1>{t('credits')}</h1>
      <PhotographyCredits locale={locale} thumbnails />
    </main>
  )
}
