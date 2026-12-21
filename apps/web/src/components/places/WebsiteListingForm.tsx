'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { dirFor, type Locale } from '@vardenia/i18n'
import { WEBSITE_REGIONS } from '@vardenia/core/website-location'
import { submittableKindsByCategory } from '@vardenia/core/taxonomy'
import { categoryLabel, subcategoryLabel } from '../../lib/labels'
import { PlaceSearch } from '../PlaceSearch'
import { Turnstile, isTurnstileEnabled, type TurnstileHandle } from '../Turnstile'
import {
  ERROR_TEXT,
  HINT,
  INPUT,
  INPUT_ERROR,
  LABEL,
  NOTICE_ERROR,
  NOTICE_INFO,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from '../formStyles'
import { postFinish, type FinishResult } from './flow-client'
import { errorKind, normaliseErrors } from './form-model'
import { PhoneStep } from './PhoneStep'
import { PhoneWithCountry } from './PhoneWithCountry'
import { DESCRIPTION_MAX, NAME_MAX, TAGLINE_MAX } from './preview-model'
import { postSubmission, type Quote, type SubmitResult } from './submit-client'
import { TermsStep } from './TermsStep'
import { ThanksStep } from './ThanksStep'
import { WARN_MS, useKioskIdle } from './use-kiosk-idle'
import {
  WEBSITE_PARTS,
  checkWebsiteSubmission,
  firstPartWithError,
  initialWebsiteState,
  partErrors,
  type WebsiteFormState,
} from './website-model'

/**
 * The website-only form on /website-listing (7 December 2026): a listing on
 * the Vardenia website with no magazine page (tier Bronze, set by the
 * server). The same flow as the magazine form, without the issue, size and
 * number:
 *
 *   1 details      the business, where it is, the details, the owner
 *   2 phone upload the logo and main photo from the phone (or later)
 *   3 price/terms  the full price in one payment, and the terms; Submit
 *   4 thank you
 *
 * It talks to the same routes as the magazine form; `plan: 'website'` in the
 * data picks the server's schema (lib/place-submission-request). The session
 * token lives in React state only, as in PlaceSubmissionForm, and every reset
 * forgets it.
 */

type Step = 1 | 2 | 3 | 4 | 'expired'

interface Session {
  token: string
  uploadUrl: string
  quote: Quote | null
}

const CHECK = 'accent-cedar-900 size-4 shrink-0'
const LAST = WEBSITE_PARTS.length - 1

export function WebsiteListingForm({
  locale,
  annualPrice,
  holdMinutes,
  lockedEmail,
}: {
  locale: Locale
  annualPrice: string | null
  holdMinutes: number
  /**
   * A partner adding another place from their own account: the owner's email is
   * theirs, so the place lands under the same account. Shown, not editable; the
   * server uses the signed-in email whatever is sent (/place-submissions).
   */
  lockedEmail?: string
}) {
  const t = useTranslations('magazinePlaces')
  const locT = useTranslations('websiteLocation')
  const ids = useId()
  const withLockedEmail = (initial: WebsiteFormState): WebsiteFormState =>
    lockedEmail ? { ...initial, ownerEmail: lockedEmail } : initial
  const fid = (key: string) => `${ids}-${key}`

  const [step, setStep] = useState<Step>(1)
  const [part, setPart] = useState(0)
  const [state, setState] = useState<WebsiteFormState>(() => withLockedEmail(initialWebsiteState()))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [finishProblem, setFinishProblem] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [reference, setReference] = useState<string | null>(null)
  const [photosLater, setPhotosLater] = useState(false)
  const [busy, setBusy] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)

  const turnstile = useRef<TurnstileHandle | null>(null)
  const submitting = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const mounted = useRef(false)
  const generation = useRef(0)
  const stayRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [errors])

  const reset = useCallback(() => {
    generation.current += 1
    turnstile.current?.reset()
    setState(withLockedEmail(initialWebsiteState()))
    setErrors({})
    setProblem(null)
    setFinishProblem(null)
    setSession(null)
    setReference(null)
    setPhotosLater(false)
    setTurnstileToken(null)
    setBusy(false)
    submitting.current = false
    setStep(1)
    setPart(0)
  }, [])

  const expire = useCallback(() => {
    generation.current += 1
    setSession(null)
    setStep('expired')
  }, [])

  // The server forgets an untouched session after the Settings' hold, so the
  // form does too while one is open (the photo and terms steps).
  const idle = useKioskIdle({
    active: step === 2 || step === 3,
    onExpire: reset,
    idleMs: Math.max(60_000, holdMinutes * 60_000 - WARN_MS),
  })
  const warningShown = idle.secondsLeft !== null
  useEffect(() => {
    if (warningShown) stayRef.current?.focus()
  }, [warningShown])

  const set = (patch: Partial<WebsiteFormState>) => {
    setState((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const next = { ...current }
      for (const key of Object.keys(patch)) delete next[key]
      return next
    })
  }

  function message(key: string): string | null {
    const raw = errors[key]
    return raw ? t(`errors.${errorKind(raw)}`) : null
  }

  function goToPart(to: number) {
    setPart(to)
    setProblem(null)
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() =>
      formRef.current
        ?.closest('[data-place-form]')
        ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }),
    )
  }

  /** Next within the details: stops on this section's own mistakes only. */
  function nextPart() {
    const checked = checkWebsiteSubmission(state, locale)
    const own = checked.ok ? {} : partErrors(checked.errors, part)
    if (Object.keys(own).length > 0) {
      setErrors(own)
      return
    }
    setErrors({})
    goToPart(part + 1)
  }

  function showFieldErrors(fieldErrors: Record<string, string>) {
    setErrors(fieldErrors)
    setProblem(t('errors.check'))
    const first = firstPartWithError(fieldErrors)
    if (first !== null) setPart(first)
  }

  function failure(result: Exclude<SubmitResult, { kind: 'ok' | 'field-errors' }>): string {
    switch (result.kind) {
      case 'not-open':
        return t('website.notOpen')
      case 'too-large':
        return t('errors.tooLarge')
      case 'rate-limited':
        return t('errors.rateLimited')
      case 'too-many-open':
        return t('flow.tooManyOpen')
      case 'turnstile':
        return t('errors.botCheck')
      case 'invalid':
        return t('errors.rejected')
      case 'network':
        return t('errors.network')
      default:
        return t('errors.generic')
    }
  }

  function finishFailure(result: Exclude<FinishResult, { kind: 'ok' | 'gone' }>): string {
    switch (result.kind) {
      case 'not-open':
        return t('website.notOpen')
      case 'terms-not-accepted':
        return t('flow.termsNotAccepted')
      case 'photos-missing':
        return t('flow.photosMissing')
      case 'turnstile':
        return t('errors.botCheck')
      case 'rate-limited':
        return t('errors.rateLimited')
      case 'network':
        return t('errors.network')
      default:
        return t('errors.generic')
    }
  }

  /** The last section's button: checks the whole form and opens the photo session. */
  async function start(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    if (part < LAST) {
      nextPart()
      return
    }
    setProblem(null)
    const checked = checkWebsiteSubmission(state, locale)
    if (!checked.ok) {
      showFieldErrors(checked.errors)
      return
    }
    setErrors({})
    submitting.current = true
    setBusy(true)
    const mine = generation.current
    try {
      const result = await postSubmission({
        data: checked.data,
        turnstileToken,
        sessionToken: session?.token ?? null,
      })
      if (!mounted.current || mine !== generation.current) return
      turnstile.current?.reset()
      if (result.kind === 'ok') {
        setSession({
          token: result.sessionToken,
          uploadUrl: result.uploadUrl,
          quote: result.quote ?? null,
        })
        setStep(2)
        return
      }
      if (result.kind === 'field-errors') {
        showFieldErrors(normaliseErrors(result.errors))
        return
      }
      setProblem(failure(result))
    } finally {
      if (mine === generation.current) {
        submitting.current = false
        if (mounted.current) setBusy(false)
      }
    }
  }

  /** Submit on the terms step: the listing is created from the whole form there and then. */
  async function finish() {
    if (submitting.current || !session) return
    setFinishProblem(null)
    const checked = checkWebsiteSubmission(state, locale)
    if (!checked.ok) {
      setStep(1)
      showFieldErrors(checked.errors)
      return
    }
    submitting.current = true
    setBusy(true)
    const mine = generation.current
    try {
      const result = await postFinish({
        token: session.token,
        turnstileToken,
        locale,
        data: checked.data,
        photosLater,
      })
      if (!mounted.current || mine !== generation.current) return
      if (result.kind === 'ok') {
        setSession(null)
        setReference(result.reference)
        setStep(4)
        return
      }
      turnstile.current?.reset()
      if (result.kind === 'gone') {
        expire()
        return
      }
      if (result.kind === 'field-errors') {
        setStep(1)
        showFieldErrors(normaliseErrors(result.errors))
        return
      }
      if (result.kind === 'too-many-open') {
        setStep(1)
        setProblem(t('flow.tooManyOpen'))
        return
      }
      if (result.kind === 'photos-missing') setStep(2)
      // A website form has no number to lose; anything else is said here.
      setFinishProblem(
        result.kind === 'number-taken' || result.kind === 'no-range'
          ? t('errors.generic')
          : finishFailure(result),
      )
    } finally {
      if (mine === generation.current) {
        submitting.current = false
        if (mounted.current) setBusy(false)
      }
    }
  }

  const dir = dirFor(locale)

  const warning =
    idle.secondsLeft !== null ? (
      <div
        role="alertdialog"
        aria-labelledby={fid('idle-title')}
        aria-describedby={fid('idle-body')}
        className={`${NOTICE_INFO} fixed inset-x-4 top-4 z-50 flex flex-wrap items-center justify-between gap-3 shadow-lg`}
      >
        <div>
          <p id={fid('idle-title')} className="text-ink-900 font-semibold">
            {t('flow.idleTitle')}
          </p>
          <p id={fid('idle-body')}>{t('flow.idleBody', { seconds: idle.secondsLeft })}</p>
        </div>
        <button ref={stayRef} type="button" className={PRIMARY_BUTTON} onClick={idle.stay}>
          {t('flow.idleStay')}
        </button>
      </div>
    ) : null

  const titles = [
    t('form.businessLegend'),
    t('form.locationLegend'),
    t('form.detailsLegend'),
    t('form.ownerLegend'),
    t('website.photos'),
    t('flow.termsTitle'),
  ]
  if (step !== 1) {
    return (
      <div
        data-place-form
        data-website-form
        dir={dir}
        lang={locale}
        className="mt-4 flex flex-col gap-6"
      >
        {warning}
        {step === 2 || step === 3 ? (
          <Stepper
            titles={titles}
            current={step === 2 ? LAST + 1 : LAST + 2}
            canGoBack={false}
            onGo={goToPart}
          />
        ) : null}
        {step === 2 && session ? (
          <PhoneStep
            token={session.token}
            uploadUrl={session.uploadUrl}
            problem={finishProblem}
            onContinue={() => {
              setFinishProblem(null)
              setStep(3)
            }}
            onGone={expire}
            onActivity={idle.stay}
            photosLater={photosLater}
            onPhotosLater={setPhotosLater}
          />
        ) : null}
        {step === 3 ? (
          <TermsStep
            locale={locale}
            website
            payBy={state.payVardenia === 'cash' ? 'cash' : 'whish'}
            quote={session?.quote ?? null}
            sessionToken={session?.token ?? null}
            busy={busy}
            problem={finishProblem}
            canSubmit={!isTurnstileEnabled() || turnstileToken !== null}
            turnstile={<Turnstile onToken={setTurnstileToken} handle={turnstile} locale={locale} />}
            onSubmit={() => void finish()}
          />
        ) : null}
        {step === 4 && reference ? (
          <ThanksStep reference={reference} onDone={reset} message={t('website.thanks')} />
        ) : null}
        {step === 'expired' ? (
          <div className="flex flex-col gap-4">
            <p className={NOTICE_ERROR} role="alert">
              {t('flow.expired')}
            </p>
            <div>
              <button type="button" className={PRIMARY_BUTTON} onClick={reset}>
                {t('flow.startAgain')}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  const control = (key: string, hint = false) => {
    const error = message(key)
    const described = [hint ? `${fid(key)}-hint` : null, error ? `${fid(key)}-error` : null]
      .filter(Boolean)
      .join(' ')
    return {
      id: fid(key),
      name: key,
      'aria-invalid': Boolean(error),
      'aria-describedby': described || undefined,
      className: `${INPUT} mt-1.5 ${error ? INPUT_ERROR : ''}`,
    }
  }
  const errorLine = (key: string) => {
    const error = message(key)
    return error ? (
      <p id={`${fid(key)}-error`} className={ERROR_TEXT}>
        {error}
      </p>
    ) : null
  }
  const counter = (value: string, max: number) =>
    t('form.counter', { count: Array.from(value).length, max })
  const legend = 'font-display text-ink-900 text-[28px] leading-tight'
  const kindGroups = submittableKindsByCategory()

  return (
    <div
      data-place-form
      data-website-form
      dir={dir}
      lang={locale}
      className="mt-4 flex flex-col gap-8"
    >
      {warning}
      <Stepper titles={titles} current={part} canGoBack onGo={goToPart} />

      <form ref={formRef} onSubmit={start} noValidate aria-busy={busy}>
        <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-10 border-0 p-0">
          {/* The business */}
          <fieldset
            data-part={0}
            hidden={part !== 0}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={`${legend} mb-1`}>{t('form.businessLegend')}</legend>

            <div>
              <label className={LABEL} htmlFor={fid('name')}>
                {t('form.name')}
              </label>
              <input
                {...control('name', true)}
                type="text"
                required
                maxLength={NAME_MAX}
                autoComplete="organization"
                dir="auto"
                value={state.name}
                onChange={(e) => set({ name: e.target.value })}
              />
              <p id={`${fid('name')}-hint`} className={HINT}>
                {counter(state.name, NAME_MAX)}
              </p>
              {errorLine('name')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('tagline')}>
                {t('website.tagline')}
              </label>
              <input
                {...control('tagline', true)}
                type="text"
                maxLength={TAGLINE_MAX}
                dir="auto"
                value={state.tagline}
                onChange={(e) => set({ tagline: e.target.value })}
              />
              <p id={`${fid('tagline')}-hint`} className={HINT}>
                {t('website.taglineHint')} {counter(state.tagline, TAGLINE_MAX)}
              </p>
              {errorLine('tagline')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('description')}>
                {t('form.description')}
              </label>
              <textarea
                {...control('description', true)}
                rows={5}
                maxLength={DESCRIPTION_MAX}
                dir="auto"
                value={state.description}
                onChange={(e) => set({ description: e.target.value })}
              />
              <p id={`${fid('description')}-hint`} className={HINT}>
                {t('form.descriptionHint')} {counter(state.description, DESCRIPTION_MAX)}
              </p>
              {errorLine('description')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('kind')}>
                {t('form.category')}
              </label>
              <select
                {...control('kind')}
                required
                value={state.kind}
                onChange={(e) => set({ kind: e.target.value })}
              >
                <option value="">{t('form.chooseCategory')}</option>
                {kindGroups.map(({ category, kinds }) =>
                  kinds.length === 1 && kinds[0]!.slug === category.slug ? (
                    <option key={category.slug} value={category.slug}>
                      {categoryLabel(category.slug, locale)}
                    </option>
                  ) : (
                    <optgroup key={category.slug} label={categoryLabel(category.slug, locale)}>
                      {kinds.map((kind) => (
                        <option key={kind.slug} value={kind.slug}>
                          {subcategoryLabel(kind.slug, locale)}
                        </option>
                      ))}
                    </optgroup>
                  ),
                )}
              </select>
              {errorLine('kind')}
            </div>
          </fieldset>

          {/* Where: the owner chooses, since no issue decides it */}
          <fieldset
            data-part={1}
            hidden={part !== 1}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={`${legend} mb-1`}>{t('form.locationLegend')}</legend>

            <div>
              <PlaceSearch
                language={locale}
                onPick={(place) =>
                  set({
                    googlePlaceId: place.placeId,
                    address: place.address,
                    // What Google could not name stays to be chosen or typed.
                    region: place.region ?? '',
                    town: place.town ?? '',
                    townAr: place.townAr ?? '',
                  })
                }
              />
              <p className={HINT}>{locT('searchHint')}</p>
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('region')}>
                {locT('region')}
              </label>
              <select
                {...control('region')}
                required
                value={state.region}
                onChange={(e) => set({ region: e.target.value })}
              >
                <option value="">{locT('chooseRegion')}</option>
                {WEBSITE_REGIONS.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {locale === 'ar' ? r.ar : r.en}
                  </option>
                ))}
              </select>
              {errorLine('region')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('town')}>
                {locT('town')}
              </label>
              <input
                {...control('town', true)}
                required
                type="text"
                maxLength={80}
                dir="auto"
                value={state.town}
                // A town typed by hand drops Google's Arabic name for the old one.
                onChange={(e) => set({ town: e.target.value, townAr: '' })}
              />
              <p id={`${fid('town')}-hint`} className={HINT}>
                {locT('townHint')}
              </p>
              {errorLine('town')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('address')}>
                {t('form.address')}
              </label>
              <input
                {...control('address')}
                type="text"
                required
                maxLength={300}
                autoComplete="street-address"
                dir="auto"
                value={state.address}
                onChange={(e) => set({ address: e.target.value })}
              />
              {errorLine('address')}
            </div>
          </fieldset>

          {/* Details */}
          <fieldset
            data-part={2}
            hidden={part !== 2}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={`${legend} mb-1`}>{t('form.detailsLegend')}</legend>

            <fieldset
              className="m-0 min-w-0 border-0 p-0"
              aria-describedby={message('payVardenia') ? `${fid('payVardenia')}-error` : undefined}
            >
              <legend className={LABEL}>{t('website.payLegend')}</legend>
              {annualPrice === null ? <p className={HINT}>{t('flow.termsError')}</p> : null}
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(['whish', 'cash'] as const).map((method) => (
                  <label
                    key={method}
                    className="border-ink-100 has-[:checked]:border-cedar-900 has-[:checked]:bg-surface-raised has-[:focus-visible]:outline-gold-500 flex cursor-pointer items-start gap-2 rounded-md border p-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                  >
                    <input
                      type="radio"
                      name="payVardenia"
                      value={method}
                      checked={state.payVardenia === method}
                      onChange={() => set({ payVardenia: method })}
                      className={`${CHECK} mt-0.5`}
                    />
                    <span className="flex flex-col">
                      <span className="text-ink-900 text-sm font-semibold">
                        {t(method === 'whish' ? 'form.payWhish' : 'form.payCash')}
                      </span>
                      {annualPrice && <span className="text-ink-900 text-sm">{annualPrice}</span>}
                      <span className="text-ink-500 text-xs">
                        {t(method === 'whish' ? 'form.payWhishHint' : 'form.payCashHint')}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {errorLine('payVardenia')}
            </fieldset>

            <div>
              <label className={LABEL} htmlFor={fid('publicPhone')}>
                {t('website.publicPhone')}
              </label>
              <PhoneWithCountry
                id={fid('publicPhone')}
                name="publicPhone"
                value={state.publicPhone}
                onChange={(publicPhone) => set({ publicPhone })}
                invalid={Boolean(message('publicPhone'))}
                describedBy={control('publicPhone', true)['aria-describedby']}
                maxLength={20}
                countryLabel={t('form.phoneCountry')}
                locale={locale}
              />
              <p id={`${fid('publicPhone')}-hint`} className={HINT}>
                {t('website.publicPhoneHint')}
              </p>
              {errorLine('publicPhone')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('instagram')}>
                {t('form.instagram')}
              </label>
              <input
                {...control('instagram', true)}
                type="text"
                dir="ltr"
                maxLength={300}
                autoComplete="off"
                placeholder="@"
                value={state.instagram}
                onChange={(e) => set({ instagram: e.target.value })}
              />
              <p id={`${fid('instagram')}-hint`} className={HINT}>
                {t('form.instagramHint')}
              </p>
              {errorLine('instagram')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('facebook')}>
                {t('form.facebook')}
              </label>
              <input
                {...control('facebook', true)}
                type="url"
                dir="ltr"
                maxLength={300}
                autoComplete="off"
                placeholder="https://"
                value={state.facebook}
                onChange={(e) => set({ facebook: e.target.value })}
              />
              <p id={`${fid('facebook')}-hint`} className={HINT}>
                {t('form.facebookHint')}
              </p>
              {errorLine('facebook')}
            </div>
          </fieldset>

          {/* The owner */}
          <fieldset
            data-part={3}
            hidden={part !== 3}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={legend}>{t('form.ownerLegend')}</legend>
            <p className={`${HINT} -mt-4`}>{t('website.ownerHint')}</p>

            <div>
              <label className={LABEL} htmlFor={fid('ownerName')}>
                {t('form.ownerName')}
              </label>
              <input
                {...control('ownerName')}
                type="text"
                required
                maxLength={120}
                autoComplete="name"
                dir="auto"
                value={state.ownerName}
                onChange={(e) => set({ ownerName: e.target.value })}
              />
              {errorLine('ownerName')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('ownerEmail')}>
                {t('form.ownerEmail')}
              </label>
              <input
                {...control('ownerEmail')}
                type="email"
                required
                dir="ltr"
                maxLength={254}
                autoComplete="email"
                value={state.ownerEmail}
                readOnly={Boolean(lockedEmail)}
                onChange={(e) => set({ ownerEmail: e.target.value })}
              />
              {lockedEmail ? <p className={HINT}>{t('form.ownerEmailLocked')}</p> : null}
              {errorLine('ownerEmail')}
            </div>

            <div>
              <label className={LABEL} htmlFor={fid('ownerPhone')}>
                {t('form.ownerPhone')}
              </label>
              <PhoneWithCountry
                id={fid('ownerPhone')}
                name="ownerPhone"
                value={state.ownerPhone}
                onChange={(ownerPhone) => set({ ownerPhone })}
                invalid={Boolean(message('ownerPhone'))}
                describedBy={control('ownerPhone', true)['aria-describedby']}
                required
                maxLength={40}
                countryLabel={t('form.phoneCountry')}
                locale={locale}
              />
              <p id={`${fid('ownerPhone')}-hint`} className={HINT}>
                {t('website.ownerPhoneHint')}
              </p>
              {errorLine('ownerPhone')}
            </div>
          </fieldset>

          {/* Renders nothing until a site key is set. See components/Turnstile. */}
          <Turnstile onToken={setTurnstileToken} handle={turnstile} locale={locale} />

          <div className="flex flex-col gap-3">
            {problem ? (
              <p className={NOTICE_ERROR} role="alert">
                {problem}
              </p>
            ) : null}
            <div data-form-actions className="flex flex-wrap items-center gap-3">
              {part > 0 ? (
                <button
                  type="button"
                  className={SECONDARY_BUTTON}
                  onClick={() => goToPart(part - 1)}
                >
                  <ArrowLeft aria-hidden size={16} className="rtl:rotate-180" />
                  {t('form.back')}
                </button>
              ) : null}
              <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
                {busy ? t('form.sending') : t('flow.next')}
                <ArrowRight aria-hidden size={16} className="rtl:rotate-180" />
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  )
}

/** The numbered marks over the form; a mark already passed goes back to it on step 1. */
function Stepper({
  titles,
  current,
  canGoBack,
  onGo,
}: {
  titles: string[]
  current: number
  canGoBack: boolean
  onGo: (part: number) => void
}) {
  const t = useTranslations('magazinePlaces')
  const label = t('flow.progress', { n: current + 1, total: titles.length })
  return (
    <nav className="vd-place-stepper" data-listing-progress aria-label={label}>
      <p aria-hidden="true">{label}</p>
      <ol>
        {titles.map((title, i) => (
          <li key={title} data-state={i < current ? 'done' : i === current ? 'current' : 'todo'}>
            <button
              type="button"
              disabled={i > current || !canGoBack}
              aria-label={title}
              aria-current={i === current ? 'step' : undefined}
              onClick={() => onGo(i)}
            >
              <span className="vd-place-stepper-mark" data-step-mark aria-hidden>
                {i < current ? <Check size={16} strokeWidth={2.5} /> : i + 1}
              </span>
              <span className="vd-place-stepper-label" data-step-title>
                {title}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
