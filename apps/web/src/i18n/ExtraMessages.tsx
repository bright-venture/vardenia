'use client'

import {
  NextIntlClientProvider,
  useLocale,
  useMessages,
  type AbstractIntlMessages,
} from 'next-intl'

/** Merge in the browser so the shared messages cross the network only once. */
export function ExtraMessages({
  messages,
  children,
}: {
  messages: AbstractIntlMessages
  children: React.ReactNode
}) {
  const shared = useMessages()
  const locale = useLocale()
  return (
    <NextIntlClientProvider locale={locale} messages={{ ...shared, ...messages }}>
      {children}
    </NextIntlClientProvider>
  )
}
