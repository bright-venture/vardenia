'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Check, ImageUp } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { isLaterHash, tokenFromHash } from '../../lib/place-upload-url'
import {
  SECONDARY_BUTTON,
  ERROR_TEXT,
  HINT,
  LABEL,
  NOTICE_ERROR,
  NOTICE_SUCCESS,
} from '../formStyles'
import { PHOTO_ACCEPT, preparePhoto } from './photos'
import { postStatus } from './flow-client'
import { postPlacePhoto, type PhotoSlot, type UploadResult } from './upload-client'

/**
 * The phone page of the Magazine Places form (step 2): the owner scans the QR
 * code on the big screen and sends the logo and the main photo from here.
 *
 * Plain layout in the site's own classes: a button per photo, the chosen
 * file's name and preview once it is in.
 *
 * The session token arrives in the URL FRAGMENT (#t=...). It is read once, the
 * fragment is removed from the address bar at once (history.replaceState, so it
 * is not in the history, a bookmark or a screenshot) and it lives only in
 * memory from then on. It is never put in a query string, a log or storage.
 * A page opened without one (or whose link is dead) says so plainly.
 */

type SlotState =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'received' }
  | { kind: 'error'; reason: 'bad-file' | 'rate-limited' | 'failed' }

/**
 * The photo the owner picked, kept on this page only (29 November 2026). The
 * file box is emptied after each send so the same photo can be picked again,
 * which made the browser say "No file chosen" next to "Received": the page
 * now shows its own button, the file's name and a small preview instead.
 */
interface Picked {
  name: string
  /** An object URL of the photo on this phone, revoked when replaced; null where unsupported. */
  preview: string | null
}

const SLOTS: PhotoSlot[] = ['logo', 'hero']

/**
 * The token, captured once from the address bar and kept in memory only.
 * Read through useSyncExternalStore so the server render and hydration see
 * `undefined` (nothing yet) and the browser then sees the real value, without
 * an effect that sets state. Reading it also removes the fragment from the
 * address bar (history.replaceState), so it is not in the history, a bookmark
 * or a screenshot. Idempotent; the cache keeps the snapshot stable.
 */
let captured: { token: string | null; later: boolean } | undefined

function captureToken(): string | null {
  if (!captured) {
    const token = tokenFromHash(window.location.hash)
    // The emailed "add your photos later" link (4 December 2026) says so in
    // its fragment: there is no form on a computer to go back to.
    const later = isLaterHash(window.location.hash)
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    captured = { token, later }
  }
  return captured.token
}

/** Test seam: forget the captured token so the next mount reads the address bar again. */
export function __resetCapturedToken() {
  captured = undefined
}

const subscribe = () => () => {}
const serverToken = () => undefined

export function PlacePhotoUpload() {
  const t = useTranslations('magazinePlaces.upload')
  const common = useTranslations('common')
  const retryFiles = useRef<Partial<Record<PhotoSlot, File>>>({})
  const pending = useRef(new Set<PhotoSlot>())
  // undefined until the browser has read it; null when there is none.
  const token = useSyncExternalStore(subscribe, captureToken, serverToken)
  const [expired, setExpired] = useState(false)
  // The emailed link: what the server says arrived, so a photo already on the
  // listing counts and "all done" shows once both are in.
  const [serverDone, setServerDone] = useState(false)
  const later = token ? captured?.later === true : false
  // Whether the server has answered for this link yet (4 December 2026): an
  // old or ended link says so as soon as it is opened, not only after the
  // owner picks a photo. A network error shows the page as before; the
  // upload still checks.
  const [slots, setSlots] = useState<Record<PhotoSlot, SlotState>>({
    logo: { kind: 'idle' },
    hero: { kind: 'idle' },
  })

  const [checked, setChecked] = useState(false)
  useEffect(() => {
    if (!token) return
    let active = true
    void postStatus(token).then((status) => {
      if (!active) return
      if (status.kind === 'gone' || (status.kind === 'ok' && !status.live)) setExpired(true)
      else if (status.kind === 'ok') {
        setSlots({
          logo: { kind: status.logoReceived ? 'received' : 'idle' },
          hero: { kind: status.heroReceived ? 'received' : 'idle' },
        })
        if (status.logoReceived && status.heroReceived) setServerDone(true)
      }
      setChecked(true)
    })
    return () => {
      active = false
    }
  }, [token])
  const [picked, setPicked] = useState<Partial<Record<PhotoSlot, Picked>>>({})
  const previews = useRef<string[]>([])
  // The previews are local object URLs: free them when the page goes.
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const set = (slot: PhotoSlot, state: SlotState) =>
    setSlots((current) => ({ ...current, [slot]: state }))

  async function choose(slot: PhotoSlot, event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (file) await send(slot, file)
  }

  async function send(slot: PhotoSlot, file: File) {
    if (!token || expired || pending.current.has(slot)) return
    pending.current.add(slot)
    delete retryFiles.current[slot]
    set(slot, { kind: 'sending' })
    let result: UploadResult
    try {
      // Phone photos are shrunk before they are sent, like the old form's.
      result = await postPlacePhoto(token, slot, await preparePhoto(file))
    } catch {
      result = { kind: 'bad-file' }
    }
    pending.current.delete(slot)
    if (result.kind === 'failed') retryFiles.current[slot] = file
    if (result.kind === 'ok') {
      const preview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null
      if (preview) previews.current.push(preview)
      setPicked((current) => {
        const old = current[slot]?.preview
        if (old) URL.revokeObjectURL(old)
        return { ...current, [slot]: { name: file.name, preview } }
      })
      set(slot, { kind: 'received' })
      if (result.logoReceived && result.heroReceived) setServerDone(true)
    } else if (result.kind === 'dead') setExpired(true)
    else set(slot, { kind: 'error', reason: result.kind })
  }

  if (token === undefined) return null

  if (token === null || expired) {
    return (
      // data-later: the emailed link has no form to return to, so the page's
      // "Return to the listing form" link stays hidden (remaining-desktop.css).
      <section data-upload-dead data-later={later ? '' : undefined} aria-live="polite">
        <h2 className="font-display text-ink-900 text-2xl">{t('deadTitle')}</h2>
        <p className={`${NOTICE_ERROR} mt-4`} role="alert">
          {t(later ? 'laterDead' : 'dead')}
        </p>
      </section>
    )
  }

  // A moment while the link is checked, so the photo buttons do not flash up
  // on a link that has ended.
  if (!checked) return <p role="status">{common('loading')}</p>

  const bothDone =
    (slots.logo.kind === 'received' && slots.hero.kind === 'received') || (later && serverDone)

  // The emailed link closes once both photos are in, so "Choose another" would
  // only lead to "This link has ended": the owner sees just the thank-you.
  if (later && bothDone) {
    return (
      <section data-upload data-upload-done>
        <p className={NOTICE_SUCCESS} role="status">
          {t('laterDone')}
        </p>
      </section>
    )
  }

  return (
    <section data-upload className="space-y-6">
      {/* The emailed link has no form open on a computer. */}
      <p className="text-ink-700 text-sm">{t(later ? 'laterIntro' : 'intro')}</p>
      {SLOTS.map((slot) => {
        const state = slots[slot]
        const id = `place-upload-${slot}`
        return (
          <div key={slot}>
            <label className={LABEL} htmlFor={id}>
              {t(slot === 'logo' ? 'logoLabel' : 'heroLabel')}
            </label>
            {/* The browser's own file box stays (it opens the picker and is
                what tests and assistive tech reach) but is hidden: its "No
                file chosen" contradicted "Received" once the box was emptied. */}
            <input
              id={id}
              name={slot}
              type="file"
              accept={PHOTO_ACCEPT}
              disabled={state.kind === 'sending'}
              onChange={(event) => void choose(slot, event)}
              aria-describedby={`${id}-hint ${id}-state`}
              className="peer sr-only"
            />
            <div className="mt-1.5 flex items-center gap-3">
              <label
                htmlFor={id}
                className={`peer-focus-visible:outline-gold-300 inline-flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-semibold transition-colors duration-150 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-wait peer-disabled:opacity-60 ${
                  picked[slot]
                    ? 'border-ink-100 text-ink-900 hover:border-ink-300 hover:bg-surface-raised border'
                    : 'bg-cedar-900 text-surface-base hover:bg-cedar-700'
                }`}
              >
                <ImageUp aria-hidden className="size-4" />
                {picked[slot] || state.kind === 'received' ? t('replace') : t('choose')}
              </label>
              {picked[slot] ? (
                <span className="flex min-w-0 items-center gap-2" data-picked>
                  {picked[slot]!.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local preview (object URL), not a site image
                    <img
                      src={picked[slot]!.preview!}
                      alt=""
                      className="border-ink-100 size-11 shrink-0 border object-cover"
                    />
                  ) : null}
                  <span className="text-ink-700 truncate text-sm" dir="ltr">
                    {picked[slot]!.name}
                  </span>
                </span>
              ) : (
                <span className="text-ink-500 text-sm">
                  {state.kind === 'received' ? null : t('noFile')}
                </span>
              )}
            </div>
            <p id={`${id}-hint`} className={HINT}>
              {t('hint')}
            </p>
            <p
              id={`${id}-state`}
              data-slot-state={state.kind}
              className={`mt-1.5 flex items-center gap-1.5 text-sm ${
                state.kind === 'received' ? 'text-state-success font-semibold' : 'text-ink-700'
              }`}
              role="status"
            >
              {state.kind === 'received' ? <Check aria-hidden className="size-4" /> : null}
              {state.kind === 'sending' ? t('sending') : null}
              {state.kind === 'received' ? t('received') : null}
            </p>
            {state.kind === 'error' && state.reason === 'failed' ? (
              <button
                type="button"
                className={SECONDARY_BUTTON}
                aria-describedby={id + '-error'}
                onClick={() => {
                  const file = retryFiles.current[slot]
                  if (file) void send(slot, file)
                }}
              >
                {common('retry')}
              </button>
            ) : null}
            {state.kind === 'error' ? (
              <p id={id + '-error'} className={ERROR_TEXT} role="alert">
                {t(
                  state.reason === 'bad-file'
                    ? 'badFile'
                    : state.reason === 'rate-limited'
                      ? 'tooMany'
                      : 'failed',
                )}
              </p>
            ) : null}
          </div>
        )
      })}
      {bothDone ? (
        <p className={NOTICE_SUCCESS} role="status">
          {t('bothDone')}
        </p>
      ) : null}
    </section>
  )
}
