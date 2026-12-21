import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import type { Locale } from '@vardenia/i18n'
import { getPathname } from '../i18n/routing'
import type { OwnerListing } from '../lib/session'
import { LINK } from './formStyles'

/** Only the selected place's own code can be previewed or downloaded. */
export async function QrCodePanel({
  listing,
  alternatives,
  locale,
}: {
  listing: Pick<OwnerListing, 'code' | 'includesQrCode'>
  alternatives: Pick<OwnerListing, 'id' | 'name'>[]
  locale: Locale
}) {
  const t = await getTranslations('partner')
  const { code, includesQrCode } = listing

  return (
    <section className="border-ink-100 mt-12 border-t pt-8" aria-labelledby="qr-code">
      <h2 id="qr-code" className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]">
        {t('qrTitle')}
      </h2>
      <p className="text-ink-700 mt-2 max-w-prose text-sm leading-relaxed">
        {code ? t('qrIntro') : includesQrCode ? t('qrUnavailable') : t('qrWebsiteOnly')}
      </p>
      {code ? (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Image
            unoptimized
            loading="eager"
            src={`/qr/${code}?size=25`}
            alt=""
            width={132}
            height={132}
            className="border-ink-100 shrink-0 border bg-white p-2"
          />
          <div className="min-w-0">
            <p className="text-ink-500 mt-0.5 select-all font-mono text-xs">
              <bdi dir="ltr">{code}</bdi>
            </p>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a href={`/qr/${code}?format=svg&download=1`} className={LINK}>
                {t('qrSvg')}
              </a>
              <a href={`/qr/${code}?format=png&size=1024&download=1`} className={LINK}>
                {t('qrPng')}
              </a>
            </p>
          </div>
        </div>
      ) : alternatives.length > 0 ? (
        <form action="/partner-data/place" method="get" className="mt-5 text-sm">
          <input
            type="hidden"
            name="next"
            value={getPathname({ locale, href: '/partner/listing' })}
          />
          <fieldset>
            <legend className="font-medium">{t('qrSwitch')}</legend>
            <div className="flex flex-wrap gap-x-5">
              {alternatives.map(({ id, name }) => (
                <button
                  key={id}
                  type="submit"
                  name="id"
                  value={id}
                  className={`${LINK} cursor-pointer text-start [overflow-wrap:anywhere]`}
                >
                  <bdi>{name}</bdi>
                </button>
              ))}
            </div>
          </fieldset>
        </form>
      ) : null}
    </section>
  )
}
