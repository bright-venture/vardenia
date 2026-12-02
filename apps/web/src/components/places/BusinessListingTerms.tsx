'use client'

import { useId, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { FileText, X } from 'lucide-react'
import { Link } from '../../i18n/routing'

const sections = ['authority', 'contacts', 'materials', 'proof', 'payment', 'changes'] as const

export function BusinessListingTerms({ inline = false }: { inline?: boolean }) {
  const t = useTranslations()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls={title + '-dialog'}
        onClick={() => dialog.current?.showModal()}
        className={
          inline
            ? 'text-gold-900 decoration-gold-700 focus-visible:outline-gold-700 hover:text-ink-900 min-h-11 text-start font-semibold underline underline-offset-4'
            : 'bg-gold-100 text-gold-900 decoration-gold-700 hover:bg-surface-sunken focus-visible:outline-gold-700 inline-flex min-h-11 items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold underline underline-offset-4'
        }
      >
        {!inline && <FileText aria-hidden="true" className="size-4 shrink-0" />}
        {inline ? t('magazinePlaces.flow.agreementLink') : t('businessTerms.title')}
      </button>
      <dialog
        ref={dialog}
        id={title + '-dialog'}
        aria-labelledby={title}
        className="border-ink-100 bg-surface-base text-ink-900 backdrop:bg-ink-950/60 fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-hidden border p-0 text-start shadow-xl"
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="border-ink-100 flex shrink-0 items-center justify-between gap-4 border-b px-5 py-3">
            <h2 id={title} className="font-display text-2xl leading-tight">
              {t('businessTerms.title')}
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="focus-visible:outline-gold-700 inline-flex min-h-11 shrink-0 items-center gap-1 px-2 text-sm font-semibold hover:underline"
            >
              <X aria-hidden="true" className="size-4" />
              {t('common.close')}
            </button>
          </div>
          <div
            tabIndex={0}
            className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 text-sm leading-relaxed"
          >
            {sections.map((key) => (
              <section key={key}>
                <h3 className="mb-1 font-semibold">{t(`businessTerms.${key}.heading`)}</h3>
                <p>{t(`businessTerms.${key}.body`)}</p>
              </section>
            ))}
            <div className="border-ink-100 flex flex-wrap gap-5 border-t pt-3">
              <Link href="/contact" target="_blank" rel="noopener" className="vd-text-link">
                {t('nav.contact')}
              </Link>
              <Link href="/legal/privacy" target="_blank" rel="noopener" className="vd-text-link">
                {t('footer.privacy')}
              </Link>
            </div>
          </div>
        </div>
      </dialog>
    </>
  )
}
