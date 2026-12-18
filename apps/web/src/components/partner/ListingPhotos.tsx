'use client'

import { useJourneyMotion } from '../motion-preference'
import { useId, useState, useRef, useLayoutEffect } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '../../i18n/routing'
import { UPLOAD_MAX_BYTES } from '../../lib/upload-limits'
import type { OwnerListingPhotos, OwnerPhoto } from '../../lib/partner-listing-photos'
import { ERROR_TEXT, HINT, NOTICE_SUCCESS, SECONDARY_BUTTON } from '../formStyles'

/**
 * An owner's own photos on Listing details (9 December 2026): the main photo,
 * the logo and the gallery, each changed and saved on the spot.
 *
 * Before this, an owner could add photos only while the logo or main photo was
 * missing (components/partner/PhotosStep); once both were there, any change
 * meant writing to the team. Every change here is two steps: the file goes to
 * the media collection like the menu (hooks/guardPartnerUpload checks its
 * bytes), then the listing points at it. hooks/guardPartnerListingWrite lets an
 * owner name only photos already on the listing or uploaded by themselves.
 *
 * The main photo is required on a published listing, so it is replaced, never
 * removed. The gallery keeps its order: the first photos are the ones shown,
 * up to the tier's limit; any beyond it stay saved but hidden.
 */

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif'

type Slot = 'heroImage' | 'logo' | 'gallery'

export function ListingPhotos({
  listing,
  showName,
}: {
  listing: OwnerListingPhotos
  showName: boolean
}) {
  const t = useTranslations('partnerDetails')
  const router = useRouter()
  const base = useId()
  const [hero, setHero] = useState<OwnerPhoto | null>(listing.hero)
  const [logo, setLogo] = useState<OwnerPhoto | null>(listing.logo)
  const [gallery, setGallery] = useState<OwnerPhoto[]>(listing.gallery)
  const [busy, setBusy] = useState<Slot | null>(null)
  const [error, setError] = useState<{ slot: Slot; text: string } | null>(null)
  const [saved, setSaved] = useState<Slot | null>(null)

  const [motion] = useJourneyMotion()
  const list = useRef<HTMLUListElement>(null)
  const moving = useRef<{
    before: DOMRect
    target: number
    by: number
    original: number
    id: number
  } | null>(null)
  const saving = useRef(false)
  useLayoutEffect(() => {
    const move = moving.current
    if (!move || busy !== null) return
    moving.current = null
    const target = list.current?.children[move.target]
    const accepted = target?.getAttribute('data-gallery-photo') === String(move.id)
    const item = accepted ? target : list.current?.children[move.original]
    if (!item) return
    const controls = item.querySelectorAll<HTMLButtonElement>('button[data-move]')
    const same = controls[move.by === 1 ? 1 : 0]
    if (
      document.activeElement === document.body ||
      list.current?.contains(document.activeElement)
    ) {
      const focus = same?.disabled ? Array.from(controls).find((el) => !el.disabled) : same
      focus?.focus({ preventScroll: true })
    }
    if (!motion || !accepted) return
    const end = item.getBoundingClientRect()
    const dx = move.before.left - end.left,
      dy = move.before.top - end.top
    const animation = item.firstElementChild?.animate?.(
      [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }],
      { duration: 250, easing: 'ease-out' },
    )
    return () => animation?.cancel()
  }, [gallery, busy, motion])
  /** One file into the media collection; null (with the reason shown) when refused. */
  async function upload(slot: Slot, file: File): Promise<OwnerPhoto | null> {
    if (file.size > UPLOAD_MAX_BYTES) {
      setError({ slot, text: t('photoTooLarge') })
      return null
    }
    const form = new FormData()
    form.append('file', file)
    form.append('_payload', JSON.stringify({ alt: listing.name }))
    const response = await fetch('/api/media', {
      method: 'POST',
      body: form,
      credentials: 'same-origin',
    })
    const body = (await response.json().catch(() => null)) as {
      doc?: { id?: number; url?: string; sizes?: { thumbnail?: { url?: string } } }
      errors?: { message?: string }[]
    } | null
    const doc = body?.doc
    if (!response.ok || !doc || typeof doc.id !== 'number') {
      setError({
        slot,
        text:
          response.status === 413 || (!response.ok && body === null)
            ? t('photoTooLarge')
            : (body?.errors?.[0]?.message ?? t('photoFailed')),
      })
      return null
    }
    return { id: doc.id, url: doc.sizes?.thumbnail?.url || doc.url || '' }
  }

  /** Point the listing at the new value; true when saved. */
  async function save(slot: Slot, value: number | number[] | null): Promise<boolean> {
    const response = await fetch(`/api/businesses/${listing.id}?depth=0`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ [slot]: value }),
    })
    if (response.ok) return true
    const body = (await response.json().catch(() => null)) as {
      errors?: { message?: string }[]
    } | null
    setError({ slot, text: body?.errors?.[0]?.message ?? t('photoFailed') })
    return false
  }

  /** Run one change with the slot's busy state, error and "Saved" line. */
  async function change(slot: Slot, work: () => Promise<boolean>) {
    if (saving.current) return
    saving.current = true
    setError(null)
    setSaved(null)
    setBusy(slot)
    try {
      if (await work()) {
        setSaved(slot)
        router.refresh()
      }
    } catch {
      setError({ slot, text: t('photoFailed') })
    } finally {
      saving.current = false
      setBusy(null)
    }
  }

  const replaceSingle = (slot: 'heroImage' | 'logo', file: File) =>
    change(slot, async () => {
      const photo = await upload(slot, file)
      if (!photo || !(await save(slot, photo.id))) return false
      if (slot === 'heroImage') setHero(photo)
      else setLogo(photo)
      return true
    })

  const addToGallery = (files: File[]) =>
    change('gallery', async () => {
      const added: OwnerPhoto[] = []
      for (const file of files) {
        const photo = await upload('gallery', file)
        if (!photo) break
        added.push(photo)
      }
      if (added.length === 0) return false
      const next = [...gallery, ...added]
      if (
        !(await save(
          'gallery',
          next.map((p) => p.id),
        ))
      )
        return false
      setGallery(next)
      return true
    })

  const setGalleryOrder = (next: OwnerPhoto[]) =>
    change('gallery', async () => {
      if (
        !(await save(
          'gallery',
          next.map((p) => p.id),
        ))
      )
        return false
      setGallery(next)
      return true
    })

  const move = (index: number, by: -1 | 1) => {
    const target = index + by
    if (target < 0 || target >= gallery.length) return
    const next = [...gallery]
    const [photo] = next.splice(index, 1)
    if (!photo || saving.current) return
    const before = list.current?.children[index]?.getBoundingClientRect()
    if (before) moving.current = { before, target, by, original: index, id: photo.id }
    next.splice(target, 0, photo)
    void setGalleryOrder(next)
  }

  const status = (slot: Slot) =>
    error?.slot === slot ? (
      <p className={ERROR_TEXT} role="alert">
        {error.text}
      </p>
    ) : saved === slot ? (
      <p className={`${NOTICE_SUCCESS} mt-2`} role="status">
        {t('photoSaved')}
      </p>
    ) : null

  const fileButton = (slot: Slot, text: string) => (
    <label
      className={`${SECONDARY_BUTTON} has-[:focus-visible]:outline-gold-500 inline-flex cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${busy ? 'pointer-events-none opacity-60' : ''}`}
    >
      {busy === slot ? t('photoUploading') : text}
      <input
        type="file"
        accept={IMAGE_ACCEPT}
        multiple={slot === 'gallery'}
        className="sr-only"
        disabled={busy !== null}
        data-photo-input={slot}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (!files.length) return
          if (slot === 'gallery') void addToGallery(files)
          else void replaceSingle(slot, files[0]!)
        }}
      />
    </label>
  )

  const preview = (photo: OwnerPhoto | null, alt: string, square = false) =>
    photo ? (
      // eslint-disable-next-line @next/next/no-img-element -- an upload preview, not a page image
      <img
        src={photo.url}
        alt={alt}
        className={`border-ink-100 bg-surface-sunken rounded-md border object-cover ${
          square ? 'h-24 w-24' : 'h-28 w-40'
        }`}
      />
    ) : (
      <div
        className={`border-ink-300 text-ink-500 flex items-center justify-center rounded-md border border-dashed text-xs ${
          square ? 'h-24 w-24' : 'h-28 w-40'
        }`}
      >
        {t('photoNone')}
      </div>
    )

  const titleId = `${base}-photos`

  return (
    <section
      className="border-ink-100 mt-8 border-t pt-6"
      aria-labelledby={titleId}
      data-listing-photos={listing.id}
    >
      <h3 id={titleId} className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]">
        {t('photosTitle')}
        {showName ? ` · ${listing.name}` : ''}
      </h3>
      <p className={HINT}>{t('photosHint')}</p>

      <div className="mt-5 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="text-ink-900 text-sm font-medium">{t('photoMain')}</p>
          <p className={HINT}>{t('photoMainHint')}</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            {preview(hero, t('photoMain'))}
            {fileButton('heroImage', hero ? t('photoReplace') : t('photoUpload'))}
          </div>
          {status('heroImage')}
        </div>

        <div>
          <p className="text-ink-900 text-sm font-medium">{t('photoLogo')}</p>
          <p className={HINT}>{t('photoLogoHint')}</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            {preview(logo, t('photoLogo'), true)}
            {fileButton('logo', logo ? t('photoReplace') : t('photoUpload'))}
            {logo ? (
              <button
                type="button"
                className={SECONDARY_BUTTON}
                disabled={busy !== null}
                onClick={() =>
                  void change('logo', async () => {
                    if (!(await save('logo', null))) return false
                    setLogo(null)
                    return true
                  })
                }
              >
                {t('photoRemove')}
              </button>
            ) : null}
          </div>
          {status('logo')}
        </div>
      </div>

      <div className="mt-8">
        <p className="text-ink-900 text-sm font-medium">{t('photoGallery')}</p>
        <p className={HINT}>{t('photoGalleryHint', { max: listing.galleryLimit })}</p>
        {gallery.length > 0 ? (
          <ul ref={list} className="mt-3 flex flex-wrap gap-4">
            {gallery.map((photo, index) => {
              const hidden = index >= listing.galleryLimit
              const label = t('photoGalleryItem', { n: index + 1 })
              return (
                <li key={photo.id} className="w-40" data-gallery-photo={photo.id}>
                  <div className={hidden ? 'opacity-50' : ''}>{preview(photo, label)}</div>
                  {hidden ? <p className={HINT}>{t('photoHidden')}</p> : null}
                  <div className="mt-2 flex items-center gap-1">
                    <button
                      type="button"
                      className="text-ink-700 hover:bg-surface-sunken min-h-[44px] min-w-[44px] rounded-md text-lg disabled:opacity-40"
                      aria-label={`${t('photoMoveEarlier')}: ${label}`}
                      disabled={busy !== null || index === 0}
                      data-move=""
                      onClick={() => move(index, -1)}
                    >
                      <span aria-hidden className="rtl:inline-block rtl:-scale-x-100">
                        ←
                      </span>
                    </button>
                    <button
                      type="button"
                      className="text-ink-700 hover:bg-surface-sunken min-h-[44px] min-w-[44px] rounded-md text-lg disabled:opacity-40"
                      aria-label={`${t('photoMoveLater')}: ${label}`}
                      disabled={busy !== null || index === gallery.length - 1}
                      data-move=""
                      onClick={() => move(index, 1)}
                    >
                      <span aria-hidden className="rtl:inline-block rtl:-scale-x-100">
                        →
                      </span>
                    </button>
                    <button
                      type="button"
                      className="text-ink-700 hover:text-ink-900 ms-auto min-h-[44px] text-sm underline underline-offset-4 disabled:opacity-40"
                      aria-label={`${t('photoRemove')}: ${label}`}
                      disabled={busy !== null}
                      onClick={() => void setGalleryOrder(gallery.filter((_, i) => i !== index))}
                    >
                      {t('photoRemove')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : null}
        <div className="mt-4">{fileButton('gallery', t('photoAdd'))}</div>
        {status('gallery')}
      </div>
    </section>
  )
}
