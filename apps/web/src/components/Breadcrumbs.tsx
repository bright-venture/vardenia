import type { Locale } from '@vardenia/i18n'
import { Link } from '../i18n/routing'
import { breadcrumbSchema, type Breadcrumb } from '../lib/structured-data'
import { JsonLd } from './JsonLd'

const labels: Record<Locale, string> = {
  en: 'Breadcrumb',
  ar: 'مسار التنقل',
  fr: 'Fil d’Ariane',
  es: 'Ruta de navegación',
  pt: 'Caminho de navegação',
  ru: 'Путь к странице',
  zh: '面包屑导航',
  hi: 'नेविगेशन पथ',
  bn: 'নেভিগেশন পথ',
  ur: 'صفحے کا راستہ',
}

type Ancestor = Breadcrumb & { anchor?: string }

type Props = {
  locale: Locale
  home: string
  directory?: Breadcrumb
  parent?: Ancestor
  current: Breadcrumb
}

// One trail for visitors and crawlers. Only the visible link needs the archive anchor.
export function Breadcrumbs({ locale, home, directory, parent, current }: Props) {
  const ancestors: Ancestor[] = [
    { name: home, path: '/' },
    ...(directory ? [directory] : []),
    ...(parent ? [parent] : []),
  ]
  return (
    <nav aria-label={labels[locale]} className="text-ink-500 text-sm leading-5">
      <JsonLd data={breadcrumbSchema([...ancestors, current], locale)} />
      <ol className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-3">
        {ancestors.map(({ name, path, anchor }) => (
          <li
            key={path}
            className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere] sm:gap-3"
          >
            <Link
              href={path + (anchor ?? '')}
              className="hover:text-ink-900 inline-flex min-h-11 min-w-11 items-center justify-center underline-offset-4 hover:underline"
            >
              {name}
            </Link>
            <span aria-hidden="true">/</span>
          </li>
        ))}
        <li aria-current="page" className="text-ink-700 min-w-0 [overflow-wrap:anywhere]">
          <bdi>{current.name}</bdi>
        </li>
      </ol>
    </nav>
  )
}
