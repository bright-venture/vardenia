'use client'

import { useTranslations } from 'next-intl'
import { type ReactNode, useEffect, useRef } from 'react'
import { useSaved } from '../SavedProvider'

// Keep a way back in the same spot until the reader leaves the shortlist.
export function SavedPlace({
  slug,
  name,
  children,
}: {
  slug: string
  name: string
  children: ReactNode
}) {
  const t = useTranslations('account')
  const { signedIn, isSaved, toggle } = useSaved()
  const removed = signedIn === true && !!slug && !isSaved(slug)
  const item = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const lastControl = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (
      document.activeElement === document.body &&
      (restoreFocus.current || (lastControl.current && !lastControl.current.isConnected))
    ) {
      item.current?.querySelector('button')?.focus({ preventScroll: true })
      restoreFocus.current = false
    }
  }, [removed])
  return (
    <div
      ref={item}
      onFocusCapture={(event) => {
        lastControl.current = event.target instanceof HTMLButtonElement ? event.target : null
      }}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('button'))
          restoreFocus.current = true
      }}
    >
      {removed ? (
        <div className="reader-removed">
          <p role="status">{t('removedPlace', { name })}</p>
          <button type="button" onClick={() => toggle(slug)}>
            {t('undoRemove')}
          </button>
        </div>
      ) : (
        children
      )}
    </div>
  )
}
