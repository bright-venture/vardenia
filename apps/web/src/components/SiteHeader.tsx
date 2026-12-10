import { BUSINESS_GUIDE_HREF, businessGuide } from '../lib/business-guide'
import { MobileMenu } from './header/MobileMenu'
import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { ChevronDown, Heart } from 'lucide-react'
import {
  EVENT_STAFF_COMING_SOON,
  EVENT_STAFF_SECTION,
  SECTIONS,
  isComingSoonCategory,
} from '@vardenia/core'
import type { Locale } from '@vardenia/i18n'
import { Link } from '../i18n/routing'
import { LinkArrow } from './LinkArrow'
import { LanguageSwitcher, LanguageSwitcherLinks } from './LanguageSwitcher'
import { AccountIconLink, AccountLink, AccountSheetLinks } from './AccountLink'
import { SavedNavLink } from './SavedNavLink'
import { HeaderBar } from './header/HeaderBar'
import { MenuUnderline } from './header/MenuUnderline'
import { DropdownNav } from './header/DropdownNav'
import { DiscoveryMenu } from './header/DiscoveryMenu'
import { SEARCH_ICON } from './navIcons'
import { sectionName, sectionSummary } from '../lib/labels'
import { hiddenPages, withoutHidden } from '../lib/hidden-pages'

/** Shared, locale-aware navigation; native disclosures also work without JavaScript. */
export async function SiteHeader({ locale }: { locale: Locale }) {
  const t = await getTranslations()
  // Sections not open yet carry a "Coming soon" label (25 November 2026).
  const soon = t('comingSoon.label')
  // Pages an admin has hidden (lib/hidden-pages) are left out of the menus.
  const hidden = await hiddenPages()
  // The header's sign-in and account links, which Settings can hide.
  const showAccount = !hidden.includes('sign-in')
  const shown = (slug: (typeof hidden)[number]) => !hidden.includes(slug)
  const categoryPhotos: Record<string, number> = {
    stay: 1,
    'eat-and-drink': 0,
    experiences: 3,
    weddings: 5,
    lifestyle: 2,
    'getting-around': 4,
  }

  // The six sections and the directory, without the ones an admin has hidden.
  const sectionItems = withoutHidden(
    [
      ...SECTIONS.map((section) => ({
        href: `/${section.path}`,
        name: sectionName(section, locale),
        description: sectionSummary(section, locale),
        badge: isComingSoonCategory(section.category) ? soon : undefined,
        destination: categoryPhotos[section.path] ?? 0,
      })),
      // The seventh section: a request form, not listings (18 November 2026).
      {
        href: `/${EVENT_STAFF_SECTION.path}`,
        name: sectionName(EVENT_STAFF_SECTION, locale),
        description: sectionSummary(EVENT_STAFF_SECTION, locale),
        badge: EVENT_STAFF_COMING_SOON ? soon : undefined,
        destination: 5,
      },
    ],
    hidden,
  )
  // "Coming soon" sections go to the end of the list, on every screen
  // (designer, 1 Dec 2026). A stable sort keeps the rest in their order.
  sectionItems.sort((a, b) => Number(Boolean(a.badge)) - Number(Boolean(b.badge)))
  // Phone menu order (designer, 1 Dec 2026): the ready sections, then
  // Magazine and Business, then the "Coming soon" sections, About last.
  const readySections = sectionItems.filter((item) => !item.badge)
  const soonSections = sectionItems.filter((item) => item.badge)
  const directoryShown = shown('directory')
  const sectionMenu = (
    <DiscoveryMenu
      layout="links"
      title={t('homeFinish.browseTitle')}
      body={t('homeFinish.browseBody')}
      footer={directoryShown ? { href: '/directory', label: t('home.wholeDirectory') } : undefined}
      items={sectionItems}
    />
  )

  /*
   * Magazine and About open the same large panel as Discover (10 November
   * 2026): a headline, a line of intro, the links in the display face with a
   * line each, and a photograph. About borrows the journey's destinations, as
   * Discover does; the magazine shows its own open spread.
   */
  // Designer, 29 Nov 2026: no photograph in the magazine menu; the open
  // spread moved to the Request a place page.
  const magazineItems = withoutHidden(
    [
      { href: '/magazine', name: t('nav.magazine'), description: t('nav.magazineNote') },
      { href: '/magazine/issues', name: t('footer.issues'), description: t('nav.issuesNote') },
      {
        href: '/magazine/articles',
        name: t('footer.articles'),
        description: t('homeFinish.storiesBody'),
      },
    ],
    hidden,
  )
  const magazineMenu = (
    <DiscoveryMenu
      layout="links"
      title={t('nav.magazineMenuTitle')}
      body={t('nav.magazineMenuBody')}
      items={magazineItems}
    />
  )
  // Destinations by index into components/journey/destinations: Byblos,
  // Beirut, Deir el Qamar, Tyre.
  const aboutItems = [
    shown('about')
      ? {
          href: '/about',
          name: t('nav.aboutVardenia'),
          description: t('nav.aboutVardeniaNote'),
          destination: 0,
        }
      : null,
    shown('faq')
      ? {
          href: '/faq',
          name: t('nav.questions'),
          description: t('nav.questionsNote'),
          destination: 5,
        }
      : null,
    shown('contact')
      ? {
          href: '/contact',
          name: t('nav.contact'),
          description: t('nav.contactNote'),
          destination: 4,
        }
      : null,
  ].filter((item) => item !== null)
  const aboutMenu = (
    <DiscoveryMenu
      layout="links"
      title={t('nav.aboutMenuTitle')}
      body={t('nav.aboutMenuBody')}
      items={aboutItems}
    />
  )

  /*
   * For business (16 November 2026): the pages a business owner looks for, out
   * of About, which had held Add your business alone. The partner sign-in is
   * left out on purpose: a sign-in link on every page invites credential
   * stuffing, so it stays in the footer, where partners are told to look (see
   * SiteFooter). Destinations as above: Deir el Qamar, Beirut, Tyre.
   */
  // Undone (team feedback, 1 Dec 2026): Add your business is back beside the
  // magazine booking, as before.
  const businessItems = [
    shown('add-your-business')
      ? {
          href: BUSINESS_GUIDE_HREF,
          name: t('home.addBusiness'),
          description: businessGuide[locale].summary,
          destination: 2,
        }
      : null,
    {
      href: '/website-listing',
      name: t('nav.listOnWebsite'),
      description: t('nav.listOnWebsiteNote'),
    },
    {
      href: '/magazine-places',
      // Named for what the reader does here, and the menu's main call to
      // action, drawn navy (designer, 1 Dec 2026).
      name: t('nav.applyMagazine'),
      description: t('nav.magazinePlacesNote'),
      destination: 4,
      solid: true,
    },
  ].filter((item) => item !== null)
  const businessMenu = (
    <DiscoveryMenu
      layout="links"
      title={t('nav.businessMenuTitle')}
      body={t('nav.businessMenuBody')}
      items={businessItems}
    />
  )

  const language = (
    <Suspense fallback={<LanguageSwitcherLinks current={locale} search="" />}>
      <LanguageSwitcher current={locale} />
    </Suspense>
  )
  const languageSheet = (
    <Suspense fallback={<LanguageSwitcherLinks current={locale} search="" variant="sheet" />}>
      <LanguageSwitcher current={locale} variant="sheet" />
    </Suspense>
  )

  return (
    <HeaderBar>
      <div className="vd-header-inner">
        <div className="contents">
          {/* No prefetch: on the home page it fetched the page already open, a
              second copy of its data in the middle of the first load. */}
          <Link href="/" prefetch={false} className="vd-brand">
            Vardenia
          </Link>

          <nav
            aria-label={t('nav.directory')}
            className="vd-desktop-nav items-stretch self-stretch"
          >
            <Link
              href="/"
              prefetch={false}
              className="vd-nav-home text-ink-700 hover:text-ink-900 inline-flex min-h-11 items-center whitespace-nowrap px-2 text-sm"
            >
              {t('nav.homepage')}
            </Link>
            {/* A menu whose every page is hidden goes too (lib/hidden-pages). */}
            {sectionItems.length > 0 ? (
              <DropdownNav preserveInitialOpen={locale === 'en'} label={t('nav.discover')} wide>
                {sectionMenu}
              </DropdownNav>
            ) : null}
            {magazineItems.length > 0 ? (
              <DropdownNav preserveInitialOpen={locale === 'en'} label={t('nav.magazine')} wide>
                {magazineMenu}
              </DropdownNav>
            ) : null}
            {businessItems.length > 0 ? (
              <DropdownNav
                preserveInitialOpen={locale === 'en'}
                label={t('nav.business')}
                wide
                className="vd-nav-business"
              >
                {businessMenu}
              </DropdownNav>
            ) : null}
            {/* About comes last (designer, 29 Nov 2026). */}
            {aboutItems.length > 0 ? (
              <DropdownNav preserveInitialOpen={locale === 'en'} label={t('nav.about')} wide>
                {aboutMenu}
              </DropdownNav>
            ) : null}
            <MenuUnderline />
          </nav>
        </div>

        <div className="vd-header-tools">
          <Link
            href="/search"
            aria-label={t('nav.search')}
            className="text-ink-700 hover:text-ink-900 p-1.5 transition-colors"
          >
            <SEARCH_ICON className="size-4" strokeWidth={1.75} aria-hidden />
          </Link>
          {/* Shown only to a signed-in reader; see SavedNavLink. */}
          <SavedNavLink label={t('nav.saved')} />
          {/* Not while the admin has Sign in hidden (lib/hidden-pages). */}
          {showAccount ? (
            <span className="vd-account-link">
              <AccountLink />
            </span>
          ) : null}
          {language}
        </div>

        {/* Narrow: one disclosure holding the same links. Both navigations are
            in the markup and one is `display: none` at any width, which keeps it
            out of the accessibility tree as well as off the screen. */}
        {/* Phone only: the account button beside the menu (home-finish.css). */}
        {showAccount ? <AccountIconLink /> : null}
        <MobileMenu label={t('nav.menu')}>
          {/*
           * The phone menu, rebuilt on 10 November 2026 after the pattern the
           * editorial and luxury travel sites share: a full-screen sheet, the
           * search first, the places as large serif names with a line each, the
           * magazine and the company folded away until asked for, and the small
           * utilities (saved, account, language) together at the foot. It used
           * to be one long list of icon tiles, a different language from the
           * desktop panels.
           */}
          <nav aria-label={t('nav.directory')} className="vd-mobile-sheet">
            <Link href="/search" className="vd-mobile-search">
              <SEARCH_ICON aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
              <span>{t('home.searchPlaceholder')}</span>
            </Link>
            <Link href="/" prefetch={false} className="vd-mobile-link">
              <strong>{t('nav.homepage')}</strong>
              <LinkArrow />
            </Link>

            {readySections.length > 0 ? (
              <section className="vd-mobile-group" aria-labelledby="vd-mobile-discover">
                <h2 id="vd-mobile-discover" className="vd-mobile-eyebrow">
                  {t('nav.discover')}
                </h2>
                {readySections.length > 0 ? (
                  <ul className="vd-mobile-list">
                    {readySections.map((item) => (
                      <li key={item.href}>
                        <Link href={item.href} className="vd-mobile-link">
                          <span>
                            <strong>
                              {item.name}
                              {item.badge ? (
                                <span className="vd-soon-badge">{item.badge}</span>
                              ) : null}
                            </strong>
                            <span>{item.description}</span>
                          </span>
                          <LinkArrow />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {magazineItems.length > 0 ? (
              <details className="vd-mobile-fold">
                <summary>
                  {t('nav.magazine')}
                  <ChevronDown aria-hidden className="vd-mobile-chevron" strokeWidth={1.5} />
                </summary>
                <ul className="vd-mobile-list">
                  {magazineItems.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} className="vd-mobile-link vd-mobile-link-small">
                        <span>
                          <strong>{item.name}</strong>
                          <span>{item.description}</span>
                        </span>
                        <LinkArrow />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            {businessItems.length > 0 ? (
              <details className="vd-mobile-fold">
                <summary>
                  {t('nav.business')}
                  <ChevronDown aria-hidden className="vd-mobile-chevron" strokeWidth={1.5} />
                </summary>
                <ul className="vd-mobile-list">
                  {businessItems.map((item) => (
                    <li key={item.href} data-solid={('solid' in item && item.solid) || undefined}>
                      <Link href={item.href} className="vd-mobile-link vd-mobile-link-small">
                        <span>
                          <strong>{item.name}</strong>
                          <span>{item.description}</span>
                        </span>
                        <LinkArrow />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {/* The "Coming soon" sections, drawn like the others with their
                badge, then the whole directory, as on the desktop menu. */}
            {soonSections.length > 0 ? (
              <section className="vd-mobile-group" aria-label={t('nav.discover')}>
                {soonSections.length > 0 ? (
                  <ul className="vd-mobile-list">
                    {soonSections.map((item) => (
                      <li key={item.href}>
                        <Link href={item.href} className="vd-mobile-link">
                          <span>
                            <strong>
                              {item.name}
                              <span className="vd-soon-badge">{item.badge}</span>
                            </strong>
                            <span>{item.description}</span>
                          </span>
                          <LinkArrow />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}
            {aboutItems.length > 0 ? (
              <details className="vd-mobile-fold">
                <summary>
                  {t('nav.about')}
                  <ChevronDown aria-hidden className="vd-mobile-chevron" strokeWidth={1.5} />
                </summary>
                <ul className="vd-mobile-list">
                  {aboutItems.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} className="vd-mobile-link vd-mobile-link-small">
                        <span>
                          <strong>{item.name}</strong>
                          <span>{item.description}</span>
                        </span>
                        <LinkArrow />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {/* The whole directory closes the list, under About (designer,
                1 Dec 2026). */}
            {directoryShown ? (
              <Link href="/directory" className="vd-mobile-all">
                {t('home.wholeDirectory')} <LinkArrow />
              </Link>
            ) : null}

            {/* The utilities together at the foot: Saved places and Language
                as matching full-width rows, then the account. Saved is always
                listed: on a phone the menu is the way around, and a signed-out
                tap lands on the sign-in prompt. */}
            <div className="vd-mobile-foot">
              <Link href="/account/saved" className="vd-sheet-row">
                <Heart aria-hidden className="size-[18px] shrink-0" strokeWidth={1.5} />
                <span className="vd-sheet-row-label">{t('nav.saved')}</span>
                <LinkArrow />
              </Link>
              {languageSheet}
              {showAccount ? <AccountSheetLinks /> : null}
            </div>
          </nav>
        </MobileMenu>
      </div>
    </HeaderBar>
  )
}
