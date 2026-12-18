import { MotionControl } from './editorial/MotionControl'
import { getTranslations } from 'next-intl/server'
import { EVENT_STAFF_SECTION, SECTIONS } from '@vardenia/core'
import Image from 'next/image'
import type { Locale } from '@vardenia/i18n'
import { Link } from '../i18n/routing'
import { sectionName } from '../lib/labels'
import { hiddenPages, withoutHidden } from '../lib/hidden-pages'
import { FooterGroup } from './FooterGroup'
import './site-footer.css'

/**
 * The site footer.
 *
 * # The bug this fixes
 *
 * "For partners" used to hang off the bottom of the column holding Directory,
 * Magazine and Issues, separated by a margin. It was put there because the
 * footer was the right *place* for it, and then never given a heading - so it
 * read as an orphan under a list of editorial links it has nothing to do with.
 *
 * It belongs with the other business-facing links, and now sits at the end of
 * that column: somebody who has already been made a partner is looking for the
 * way in, and somebody who has not is looking at the three links above it.
 *
 * # Why the partner sign-in is here and not in the header
 *
 * A "partner login" link on every page a reader sees is an invitation to a
 * credential-stuffing script. The people who need it are told the address during
 * onboarding and again in the email that sets their password. The footer is
 * where a business owner looks, and it is quiet enough.
 *
 * # What used to be here
 *
 * These pages once came from a Pages collection, so publishing one made it
 * appear on its own. That collection is gone and the pages are routes in code
 * now - see lib/pages - which is why this list is written out rather than
 * fetched. The sections are still generated, so a category cannot exist in the
 * database with no way to reach it.
 *
 * The year is computed at render. These pages are statically generated, so a
 * hardcoded one would quietly go stale and a hydration-mismatched client clock
 * would be worse.
 */

interface FooterLink {
  href: string
  label: string
}

function FooterColumn({
  title,
  links,
  wide,
}: {
  title: string
  links: FooterLink[]
  wide?: boolean
}) {
  if (!links.length) return null
  return (
    <FooterGroup title={title} wide={wide}>
      {links.map(({ href, label }) => (
        <li key={href}>
          <Link href={href} prefetch={false}>
            {label}
          </Link>
        </li>
      ))}
    </FooterGroup>
  )
}

export async function SiteFooter({ locale }: { locale: Locale }) {
  const t = await getTranslations()
  const j = await getTranslations('journey')
  const hidden = await hiddenPages()

  const discover: FooterLink[] = SECTIONS.map((section) => ({
    href: `/${section.path}`,
    label: sectionName(section, locale),
  }))
  discover.push({
    href: `/${EVENT_STAFF_SECTION.path}`,
    label: sectionName(EVENT_STAFF_SECTION, locale),
  })

  const read: FooterLink[] = [
    { href: '/magazine', label: t('nav.magazine') },
    { href: '/magazine/articles', label: t('footer.articles') },
    { href: '/directory', label: t('footer.directory') },
  ]

  const company: FooterLink[] = [
    { href: '/about', label: t('footer.about') },
    { href: '/faq', label: t('footer.questions') },
    { href: '/contact', label: t('footer.contact') },
  ]

  const business: FooterLink[] = [
    {
      href: '/add-your-business',
      label: t('footer.addBusiness'),
    },
    { href: '/magazine-places', label: t('magazinePlaces.title') },
    // Last, and in this column rather than orphaned under the editorial links.
    { href: '/partner', label: t('footer.partnerSignIn') },
  ]

  return (
    <footer id="footer" className="vd-footer">
      <div className="vd-footer-mast">
        <Link href="/" prefetch={false} className="vd-footer-word" dir="ltr">
          Vardenia
        </Link>
        <Image src="/brand/coast.svg" alt="" width={800} height={144} loading="lazy" unoptimized />
      </div>
      <nav className="vd-footer-links" aria-label={t('footer.discover')}>
        {/* Every column without the pages an admin has hidden (lib/hidden-pages):
            the sections, the magazine's pages, the directory, the standing
            pages and the partner sign-in link. */}
        <FooterColumn wide title={t('footer.discover')} links={withoutHidden(discover, hidden)} />
        <FooterColumn title={t('footer.read')} links={withoutHidden(read, hidden)} />
        <FooterColumn title={t('footer.company')} links={withoutHidden(company, hidden)} />
        <FooterColumn title={t('footer.business')} links={withoutHidden(business, hidden)} />
      </nav>
      <div className="vd-footer-bottom">
        <p>
          © {new Date().getFullYear()} Vardenia. {t('footer.rights')}
        </p>
        {/* The small print, each of which Settings can take out of the footer
            (the pages themselves stay up, since the sign-up form links to
            Privacy and Terms). */}
        <nav aria-label={t('footer.legal')}>
          {withoutHidden(
            [
              { href: '/legal/privacy', label: t('footer.privacy') },
              { href: '/legal/terms', label: t('footer.terms') },
              { href: '/credits', label: j('creditsShort') },
            ],
            hidden,
          ).map(({ href, label }) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
        {/* With the legal links on one line, rather than alone under them. */}
        <MotionControl />
      </div>
    </footer>
  )
}
