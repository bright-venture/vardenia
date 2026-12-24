import { getTranslations } from 'next-intl/server'
import { Link } from '../../i18n/routing'
import { MagazineOpening } from '../magazine/MagazineOpening'
import { MagazineSpread } from './MagazineSpread'

export async function MagazineArt({ magazineShown }: { magazineShown: boolean }) {
  const t = await getTranslations('journey')
  return (
    <section className="vd-magazine" id="magazine" aria-labelledby="booklet-title">
      <div className="vd-magazine-copy">
        <h2 id="booklet-title" data-vd-reveal>
          {t('magazineA')}
          <br />
          {t('magazineB')}
        </h2>
        <p data-vd-reveal>{t('magazineBody')}</p>
        {magazineShown ? (
          <Link className="vd-button vd-button-light" href="/magazine">
            {t('readMagazine')}
            <MagazineOpening href="/magazine" />
          </Link>
        ) : null}
      </div>
      <div className="vd-magazine-edition" data-vd-reveal>
        <MagazineSpread title={t('bookletTitle')} booklet />
      </div>
    </section>
  )
}
