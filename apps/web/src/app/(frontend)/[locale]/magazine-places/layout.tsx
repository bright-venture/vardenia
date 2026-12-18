import { getMessages } from '@vardenia/i18n/messages'
import { requireLocale } from '../../../../lib/require-locale'
import { listingMessages } from '../../../../i18n/client-messages'
import { ExtraMessages } from '../../../../i18n/ExtraMessages'

export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const messages = getMessages(requireLocale(locale))
  return <ExtraMessages messages={listingMessages(messages)}>{children}</ExtraMessages>
}
