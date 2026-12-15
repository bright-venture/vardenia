import type { Locale } from '@vardenia/i18n'
import { JsonLd } from './JsonLd'
import { pageSchema } from '../lib/structured-data'

type Props = {
  locale: Locale
  path: string
  name: string
  description?: string
  type?: 'CollectionPage' | 'AboutPage' | 'ContactPage' | 'WebPage'
}

/** Use only public, server-rendered content. Private account and booking flows are excluded. */
export function PublicPageSchema({ locale, path, name, description, type = 'WebPage' }: Props) {
  return <JsonLd data={pageSchema({ locale, path, name, description, type })} />
}
