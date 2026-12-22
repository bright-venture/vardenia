'use client'
import { preserveLongPaste } from './description-paste'
import { focusPart } from './focus-part'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowUpRight, BookOpen, Check } from 'lucide-react'
import { dirFor, type Locale } from '@vardenia/i18n'
import { canHaveBrand } from '@vardenia/core/brand'
import { PAGE_LAYOUTS, type PageLayout } from '@vardenia/core/page-layouts'
import { categoryOfKind, submittableKindsByCategory } from '@vardenia/core/taxonomy'
import { GOVERNORATES } from '@vardenia/core/regions'
import { brandNameFor } from '../../lib/branch-kind'
import { categoryLabel, cityLabel, governorateLabel, subcategoryLabel } from '../../lib/labels'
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
import {
  DEFAULT_HOLD_MINUTES,
  fetchTerms,
  formatMoney,
  postFinish,
  type FinishResult,
} from './flow-client'
import {
  MAX_PLACES_PER_SUBMISSION,
  addPlace,
  branchChosen,
  branchStarts,
  canAddMore,
  checkSubmission,
  chosenNumbers,
  editorPlace,
  errorKind,
  initialFormState,
  normaliseErrors,
  placeKey as addedPlaceKey,
  placesToSend,
  placesTotal,
  removePlace,
  withIssue,
  withCity,
  withPlace,
  type AddedPlace,
  type FormState,
  type NumberPick,
} from './form-model'
import { IssuePagePreview } from './IssuePagePreview'
import { NumberPicker } from './NumberPicker'
import { PhoneStep } from './PhoneStep'
import { PhoneWithCountry } from './PhoneWithCountry'
import {
  DESCRIPTION_MAX,
  NAME_MAX,
  TAGLINE_MAX,
  PRINT_DESCRIPTION_MAX,
} from '@vardenia/core/placement-copy'
import { postSubmission, type Quote, type SubmitResult } from './submit-client'
import { TermsStep } from './TermsStep'
import { ThanksStep } from './ThanksStep'
import { WARN_MS, useKioskIdle } from './use-kiosk-idle'
import { useAddedPlaces } from './use-added-places'
import { useIssuePlaces, useOpenIssues } from './use-place-issues'
import {
  issuesForLayout,
  layoutPrice,
  usePlaceNumbers,
  type NumbersQuery,
} from './use-place-numbers'

/**
 * "Add your place" on /magazine-places: a business owner lays out their page in
 * the printed magazine, picks its number, adds the logo and main photo from
 * their phone, and sends it for review. Four steps on the big screen:
 *
 *   1 details      the issue first, then its place (a governorate of an All
 *                  Lebanon issue, or a city of an issue for one governorate),
 *                  the fields, the layout (how much of the magazine) and a
 *                  free slot of it; "Next" starts the submission
 *   2 phone upload a QR code for the phone, live ticks as the photos arrive
 *   3 price/terms  the price and the terms, "Submit" finishes it
 *   4 thank you    clears itself after a minute
 *
 * The preview shares the fields’ state on step 1 and redraws from the form state
 * as the owner types; it shows placeholders where the photos go, because the
 * photos come from the phone later. Nothing is public until staff accept.
 *
 * # The session lives in memory only
 *
 * `session` (the token and the phone link) is React state: never localStorage,
 * sessionStorage, the URL or a log. This screen is shared, so `reset` clears
 * EVERYTHING (the fields, the number, the session, the reference) on "Start a
 * new one", after the thank-you, when the session expires, and when the
 * form has been idle for the Settings' hold ("Hold an unfinished form",
 * use-kiosk-idle; it was a fixed 3 minutes until 1 December 2026, whatever the
 * setting said). Nothing about the owner is left in the
 * DOM afterwards.
 *
 * The client check runs the same schema the route runs, so most mistakes are
 * shown next to their input before anything is sent. The route stays the
 * judge: its field errors come back through the same path, and its other
 * refusals become a sentence in the page language (submit-client). The owner's
 * input is never cleared by an error.
 *
 * # Two Turnstile tokens
 *
 * A token works once. Step 1 uses one for "Next" and the widget is reset
 * afterwards; step 3 draws its own widget and "Submit" uses that fresh token.
 */

type Step = 1 | 2 | 3 | 4 | 'expired'

interface Session {
  token: string
  uploadUrl: string
  /** The chosen layout's price, snapshotted at the start; shown on step 3. */
  quote: Quote | null
}

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500'

const CHECK = 'accent-cedar-900 size-4 shrink-0'

/** How often the free places are asked again while the owner chooses. */
const NUMBERS_REFRESH_MS = 8000

/**
 * Step 1's sections (designer, 29 Nov 2026): one per subtitle - the magazine,
 * the size, the page number, the business, where it is, the details, the
 * owner. The last one sends. No page preview and no summary page.
 */
const LAST = 6
/** The sections that need an answer before Next: issue and region, size, page. */
const NUMBER_PART = 2

export function PlaceSubmissionForm({
  locale,
  salesView = false,
  printTitleMax = 0,
  lockedEmail,
}: {
  locale: Locale
  salesView?: boolean
  /** Supplied by the page only when the server can store a separate title. */
  printTitleMax?: number
  /**
   * A signed-in partner adding another place: the owner's email is theirs, so the
   * place lands under their account. Shown, not editable; the server uses the
   * signed-in email whatever is sent (/place-submissions).
   */
  lockedEmail?: string
}) {
  const withLockedEmail = (initial: FormState): FormState =>
    lockedEmail ? { ...initial, ownerEmail: lockedEmail } : initial
  const stages = salesView ? [0, 0, 0, 1, 1, 2, 2] : [0, 1, 2, 3, 4, 5, 6]
  const lastStage = stages[LAST]!
  const numberStage = stages[NUMBER_PART]!
  const t = useTranslations('magazinePlaces')
  const ids = useId()
  const fid = (key: string) => `${ids}-${key}`

  const [step, setStep] = useState<Step>(1)
  // "I'll add photos later" on the photo step (4 December 2026).
  const [photosLater, setPhotosLater] = useState(false)
  // Step 1 one section at a time (designer, 29 Nov 2026): seven groups of
  // fields. Hidden, not unmounted, so the
  // form keeps every answer and a Back keeps what was typed.
  const [part, setPart] = useState(0)
  const [session, setSession] = useState<Session | null>(null)
  const [reference, setReference] = useState<string | null>(null)
  const [state, setState] = useState<FormState>(() => withLockedEmail(initialFormState()))
  const [pick, setPick] = useState<NumberPick | null>(null)
  /** Raw schema messages, keyed by input; translated when shown. */
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [finishProblem, setFinishProblem] = useState<string | null>(null)
  const [numberNotice, setNumberNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)

  const turnstile = useRef<TurnstileHandle | null>(null)
  const submitting = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const mounted = useRef(false)
  /** Bumped by every reset: an answer that arrives for an older generation is dropped. */
  const generation = useRef(0)
  const stayRef = useRef<HTMLButtonElement>(null)

  // Issue first (27 November 2026): the issue, then its place, then the
  // numbers of that place's block. Nothing is asked before it can be.
  const openIssues = useOpenIssues(locale)
  const issuePlaces = useIssuePlaces(state.issue?.issueId ?? null)
  const numbersQuery: NumbersQuery | null = !state.issue
    ? null
    : state.issue.coverage === 'governorate'
      ? state.city
        ? { issueId: state.issue.issueId, city: state.city }
        : null
      : state.governorate
        ? { issueId: state.issue.issueId, governorate: state.governorate }
        : null
  // While the owner is choosing (step 1), the free places refresh quietly so a
  // place another owner just took disappears without a reload.
  const numbers = usePlaceNumbers(numbersQuery, step === 1 ? NUMBERS_REFRESH_MS : undefined)
  const reloadIssues = openIssues.reload

  // The places already on the list are watched too (1 December 2026): one taken
  // by another owner leaves the list at once, with the notice, not at Submit.
  useAddedPlaces(step === 1 ? state.places : [], NUMBERS_REFRESH_MS, (taken) => {
    const lines: string[] = []
    for (const place of taken) {
      const n = state.places.findIndex(
        (p) => p.issue.issueId === place.issue.issueId && p.number === place.number,
      )
      if (n >= 0) lines.push(t('places.refused', { n: n + 1 }))
    }
    if (lines.length === 0) return
    setState((current) => ({
      ...current,
      places: current.places.filter(
        (p) => !taken.some((x) => x.issue.issueId === p.issue.issueId && x.number === p.number),
      ),
    }))
    setNumberNotice(lines.join(' '))
    numbers.reload()
    issuePlaces.reload()
  })

  const mineHere = chosenNumbers(state, state.issue?.issueId ?? null)
  const availableLayouts = new Set(
    numbers.issues.flatMap((issue) =>
      issue.layouts
        .filter((offer) => offer.slots.some((slot) => !mineHere.includes(slot.number)))
        .map((offer) => offer.layout),
    ),
  )

  // A refresh can sell out a size, or take just the chosen position.
  if (step === 1 && !busy && state.layout && numbers.state === 'ready') {
    if (!availableLayouts.has(state.layout)) {
      setState((current) => ({ ...current, layout: null }))
      setPick(null)
      setPart(stages[1]!)
      setNumberNotice(t('numbers.noneFree'))
    } else if (
      pick &&
      !issuesForLayout(numbers.issues, state.layout).some(
        (issue) =>
          issue.issueId === pick.issue && issue.slots.some((slot) => slot.number === pick.number),
      )
    ) {
      setPick(null)
      setPart(numberStage)
      setNumberNotice(t('numbers.justTaken'))
    }
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [errors])

  /** Forget everything: the owner's details, the number and the session token. */
  const reset = useCallback(() => {
    generation.current += 1
    turnstile.current?.reset()
    setState(withLockedEmail(initialFormState()))
    setPick(null)
    setErrors({})
    setProblem(null)
    setFinishProblem(null)
    setNumberNotice(null)
    setSession(null)
    setReference(null)
    setTurnstileToken(null)
    setPhotosLater(false)
    setBusy(false)
    submitting.current = false
    setStep(1)
    setPart(0)
    // The next owner sees the issues as they are now.
    reloadIssues()
  }, [reloadIssues])

  /** The session ended (expired, closed, or unknown): the token is useless now. */
  const expire = useCallback(() => {
    generation.current += 1
    setSession(null)
    setStep('expired')
  }, [])

  // How long the form waits without input before it resets: the Settings'
  // hold, the same time after which the server gives the numbers back. The
  // "still there?" warning takes its last 30 seconds.
  const [holdMinutes, setHoldMinutes] = useState(DEFAULT_HOLD_MINUTES)
  useEffect(() => {
    let live = true
    void fetchTerms().then((terms) => {
      if (live && terms) setHoldMinutes(terms.holdMinutes)
    })
    return () => {
      live = false
    }
  }, [])

  const idle = useKioskIdle({
    active: step === 1 || step === 2 || step === 3,
    onExpire: reset,
    idleMs: Math.max(60_000, holdMinutes * 60_000 - WARN_MS),
  })

  const warningShown = idle.secondsLeft !== null
  useEffect(() => {
    if (warningShown) stayRef.current?.focus()
  }, [warningShown])

  const set = (patch: Partial<FormState>) => setState((current) => ({ ...current, ...patch }))

  function choose(issueId: number, n: number) {
    setPick({ issue: issueId, number: n })
    setNumberNotice(null)
    setErrors((current) => {
      const next = { ...current }
      delete next.number
      return next
    })
  }

  /**
   * A new issue or place has other blocks, sizes and prices: the number and
   * the layout picked for the old one go (the state change drops the layout).
   */
  function dropPick() {
    setPick(null)
    setNumberNotice(null)
    setErrors((current) => {
      const next = { ...current }
      for (const key of ['issue', 'governorate', 'city', 'layout', 'number']) delete next[key]
      return next
    })
  }

  function chooseIssue(value: string) {
    const issue = openIssues.issues.find((i) => String(i.issueId) === value) ?? null
    if (issue?.issueId === state.issue?.issueId) return
    dropPick()
    setState((current) => withIssue(current, issue))
  }

  function choosePlace(value: string) {
    const current = state.issue?.coverage === 'governorate' ? state.city : state.governorate
    if (value === current) return
    dropPick()
    setState((now) => withPlace(now, value))
  }

  /**
   * A fresh list of places (after a refusal, the counts are asked again) may no
   * longer offer the chosen one: its block is now full or gone. Then the choice
   * is dropped, with its number and layout, so the select never shows a blank
   * or disabled value while the form still holds it. Adjusted while rendering,
   * when a new answer arrives, rather than in an effect.
   */
  const [seenPlaces, setSeenPlaces] = useState(issuePlaces.places)
  if (issuePlaces.places !== seenPlaces) {
    setSeenPlaces(issuePlaces.places)
    const chosen = state.issue?.coverage === 'governorate' ? state.city : state.governorate
    if (issuePlaces.state === 'ready' && chosen) {
      const entry = issuePlaces.places.find(
        (place) =>
          (state.issue?.coverage === 'governorate' ? place.city : place.governorate) === chosen,
      )
      if (!entry || entry.free === 0) {
        dropPick()
        setPart(0)
        setState((now) => withPlace(now, ''))
      }
    }
  }

  /** A new layout offers other slots: the number picked for the old one goes. */
  function chooseLayout(layout: PageLayout) {
    if (layout === state.layout) return
    setPick(null)
    setNumberNotice(null)
    set({ layout })
    setErrors((current) => {
      const next = { ...current }
      delete next.layout
      delete next.number
      return next
    })
  }

  // Switching sizes and copying another placement must preserve the entire draft.
  const descriptionMax = state.layout ? PRINT_DESCRIPTION_MAX[state.layout] : DESCRIPTION_MAX
  const descriptionError =
    state.layout && !state.requestDescription && state.description.length > descriptionMax
      ? t('places.shortenDescription', { max: descriptionMax })
      : null

  /**
   * The place being chosen goes into the list of places (1 December 2026):
   * its price as the picker shows it, for the total. The issue and its place
   * stay for the next one; the size, number and description are cleared.
   */
  function addThisPlace() {
    const offer =
      state.layout && pick && numbers.state === 'ready'
        ? issuesForLayout(numbers.issues, state.layout).find((i) => i.issueId === pick.issue)
        : undefined
    const place = editorPlace(
      state,
      pick,
      offer ? { amount: offer.price, currency: offer.currency } : null,
    )
    if (!place || !canAddMore(state) || descriptionError) return
    setState((current) => addPlace(current, place))
    setPick(null)
    setNumberNotice(null)
    setErrors((current) => {
      const next = { ...current }
      for (const key of ['layout', 'number', 'description', 'places']) delete next[key]
      return next
    })
  }

  function dropPlace(index: number) {
    setState((current) => removePlace(current, index))
    setErrors((current) => {
      const next = { ...current }
      delete next.places
      return next
    })
  }

  const name = state.name.trim()
  const titleRequired = printTitleMax > 0 && name.length > printTitleMax
  const titleTooLong = printTitleMax > 0 && state.printTitle.trim().length > printTitleMax
  const fallbackTitle = titleRequired ? '' : name
  const printTitle = titleTooLong ? '' : state.printTitle.trim() || fallbackTitle

  function message(key: string): string | null {
    if (key === 'printTitle') {
      if (titleTooLong) return t('places.shortenTitle', { max: printTitleMax })
      if (errors.printTitle && titleRequired && !printTitle) return t('places.titleRequired')
      if (printTitle) return null
    }
    if (key === 'description' && descriptionError) return descriptionError
    const raw = errors[key]
    return raw ? t(`errors.${errorKind(raw)}`) : null
  }

  function failure(result: Exclude<SubmitResult, { kind: 'ok' | 'field-errors' }>): string {
    switch (result.kind) {
      case 'number-taken':
        return t('numbers.justTaken')
      case 'no-range':
        return t('errors.noRange')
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

  function showFieldErrors(fieldErrors: Record<string, string>) {
    setErrors(fieldErrors)
    setProblem(t('errors.check'))
    for (const field of formRef.current?.querySelectorAll<HTMLElement>(
      '[name], [data-number], [data-number-select]',
    ) ?? []) {
      const key = field.getAttribute('name') ?? 'number'
      if (!fieldErrors[key]) continue
      const section = field.closest<HTMLElement>('[data-part]')
      if (section) {
        setPart(stages[Number(section.dataset.part)]!)
        break
      }
    }
  }

  /** Step 1 "Next": start the submission, keep the session in memory. */
  async function next(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    if (salesView && part < lastStage) {
      if (!requirement) goToPart(part + 1)
      return
    }
    setProblem(null)

    const checked = checkSubmission(state, pick, locale, printTitleMax)
    if (!checked.ok) {
      showFieldErrors(checked.errors)
      return
    }
    setErrors({})
    if (!pick && state.places.length === 0) return

    submitting.current = true
    setBusy(true)
    const mine = generation.current
    // What was sent, in order: a refusal names a place by its index here.
    const sent = placesToSend(state, pick)
    try {
      // Checks the places and opens the photo session: nothing is saved as a
      // listing until Submit (2 December 2026). Back from a refused Submit, the
      // same session is sent, so the photos already sent are kept.
      const result = await postSubmission({
        data: checked.data,
        turnstileToken,
        sessionToken: session?.token ?? null,
      })
      if (!mounted.current || mine !== generation.current) return
      // A Turnstile token is single use, and the route checks it before
      // anything else, so every answer needs a fresh one (step 3 draws its own).
      turnstile.current?.reset()
      if (result.kind === 'ok') {
        setSession({
          token: result.sessionToken,
          uploadUrl: result.uploadUrl,
          quote: result.quote ?? null,
        })
        if (result.reference) setReference(result.reference)
        setStep(2)
        return
      }
      showRefusal(result, sent)
    } finally {
      if (mine === generation.current) {
        submitting.current = false
        if (mounted.current) setBusy(false)
      }
    }
  }

  /**
   * A refusal of the form's places or fields, at step 3 or at Submit: the
   * owner is taken back to what needs changing, with nothing typed lost.
   * `sent`: the places in the order they were sent (a refusal names one by
   * its index there).
   */
  function showRefusal(
    result: Exclude<SubmitResult, { kind: 'ok' }>,
    sent: ReturnType<typeof placesToSend>,
  ) {
    {
      if (result.kind === 'field-errors') {
        showFieldErrors(normaliseErrors(result.errors))
        return
      }
      if (result.kind === 'number-taken' || result.kind === 'no-range') {
        setPick(null)
        setPart(numberStage)
        numbers.reload()
        issuePlaces.reload()
        const refused = result.place !== undefined ? sent[result.place] : undefined
        if (sent.length > 1 && refused && result.place !== undefined) {
          // One place of several: it leaves the list (or the place being
          // chosen loses its number), the others stay.
          const n = result.place + 1
          const index = state.places.findIndex(
            (p) => p.issue.issueId === refused.issue.issueId && p.number === refused.number,
          )
          if (index >= 0) setState((current) => removePlace(current, index))
          else setPick(null)
          const text =
            result.kind === 'number-taken'
              ? t('places.refused', { n })
              : t('places.refusedNoRange', { n })
          setNumberNotice(text)
          setProblem(text)
          return
        }
        setPick(null)
        if (result.kind === 'number-taken') setNumberNotice(t('numbers.justTaken'))
      }
      setProblem(failure(result))
    }
  }

  function finishFailure(result: Exclude<FinishResult, { kind: 'ok' | 'gone' }>): string {
    switch (result.kind) {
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

  /**
   * The last step's "Submit", with a FRESH Turnstile token: the whole form
   * goes with it, and the listing is created from it there and then, with
   * its places, photos and terms (2 December 2026).
   */
  async function finish() {
    if (submitting.current || !session) return
    setFinishProblem(null)
    const checked = checkSubmission(state, pick, locale, printTitleMax)
    if (!checked.ok) {
      // Cannot happen after step 3, but never send a form the server would refuse.
      setStep(1)
      showFieldErrors(checked.errors)
      return
    }
    const sent = placesToSend(state, pick)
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
      if (
        result.kind === 'field-errors' ||
        result.kind === 'number-taken' ||
        result.kind === 'no-range' ||
        result.kind === 'too-many-open'
      ) {
        // Back to the form: the session and its photos are kept for the
        // next Submit.
        turnstile.current?.reset()
        setStep(1)
        showRefusal(result, sent)
        return
      }
      if (result.kind === 'ok') {
        // The token is spent: drop it with the rest of the session.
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
      if (result.kind === 'photos-missing') setStep(2)
      setFinishProblem(finishFailure(result))
    } finally {
      if (mine === generation.current) {
        submitting.current = false
        if (mounted.current) setBusy(false)
      }
    }
  }

  /** Moves between the sections of step 1, back to the top of the form. */
  function goToPart(to: number) {
    if (part === stages[3] && to > part && (titleTooLong || (titleRequired && !printTitle))) {
      setErrors((current) => ({ ...current, printTitle: 'required' }))
      formRef.current?.querySelector<HTMLInputElement>('[name="printTitle"]')?.focus()
      return
    }
    if (salesView && part === stages[3] && to > part) {
      const checked = checkSubmission(state, pick, locale, printTitleMax)
      if (!checked.ok) {
        const listingFields = ['name', 'printTitle', 'description', 'kind', 'address']
        const errors = Object.fromEntries(
          Object.entries(checked.errors).filter(([key]) => listingFields.includes(key)),
        )
        if (Object.keys(errors).length) {
          showFieldErrors(errors)
          return
        }
      }
    }
    setPart(to)
    setProblem(null)
    requestAnimationFrame(() => focusPart(formRef.current))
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

  const progress =
    typeof step === 'number' ? (
      <p className="text-ink-500 text-xs font-semibold uppercase tracking-wider" data-step={step}>
        {t('flow.progress', { n: step, total: 4 })}
      </p>
    ) : null

  /**
   * The numbered marks (designer, 29 Nov 2026), also on the phone-upload and
   * terms screens of the tablet form (1 December 2026) so the owner sees the
   * terms and payment as the last step. `current` is the mark the owner is on.
   */
  const stepper = (current: number) => {
    const titles = salesView
      ? [
          t('sales.steps.placement'),
          t('sales.steps.listing'),
          t('sales.steps.contact'),
          t('sales.steps.payment'),
        ]
      : [
          t('form.magazineLegend'),
          t('form.layoutLegend'),
          t('numbers.legend'),
          t('form.businessLegend'),
          t('form.locationLegend'),
          t('form.detailsLegend'),
          t('form.ownerLegend'),
        ]
    return (
      <nav
        className="vd-place-stepper"
        aria-label={t('flow.progress', { n: current + 1, total: titles.length })}
      >
        <ol>
          {titles.map((title, i) => (
            <li key={title} data-state={i < current ? 'done' : i === current ? 'current' : 'todo'}>
              <button
                type="button"
                disabled={i > current || step !== 1}
                aria-label={title}
                aria-current={i === current ? 'step' : undefined}
                // eslint-disable-next-line react-hooks/refs -- a click handler, not render
                onClick={() => goToPart(i)}
              >
                <span className="vd-place-stepper-mark" aria-hidden>
                  {i < current ? <Check size={16} strokeWidth={2.5} /> : i + 1}
                </span>
                <span className="vd-place-stepper-label">{title}</span>
              </button>
            </li>
          ))}
        </ol>
        <p data-step={1}>{t('flow.progress', { n: current + 1, total: titles.length })}</p>
      </nav>
    )
  }

  if (step !== 1) {
    return (
      <div data-place-form dir={dir} lang={locale} className="mt-4 flex flex-col gap-6">
        {warning}
        {salesView && (step === 2 || step === 3) ? stepper(step === 2 ? 2 : 3) : progress}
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
            payBy={state.payVardenia === 'cash' ? 'cash' : 'whish'}
            quote={session?.quote ?? null}
            sessionToken={session?.token ?? null}
            busy={busy}
            problem={finishProblem}
            canSubmit={!isTurnstileEnabled() || turnstileToken !== null}
            turnstile={
              /* Renders nothing until a site key is set. See components/Turnstile. */
              <Turnstile onToken={setTurnstileToken} handle={turnstile} locale={locale} />
            }
            onSubmit={() => void finish()}
          />
        ) : null}
        {step === 4 && reference ? <ThanksStep reference={reference} onDone={reset} /> : null}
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

  const hasPlaces = state.places.length > 0
  const canNext = (Boolean(pick) || hasPlaces) && !busy
  // The place being chosen, complete and ready to add (null otherwise).
  const ready = editorPlace(state, pick)
  const previewPlace = ready ?? state.places.at(-1)
  const full = !canAddMore(state)
  const total = placesTotal(state.places)

  /** Props shared by every text input, select and textarea. */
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
      <p
        id={`${fid(key)}-error`}
        className={ERROR_TEXT}
        role={key === 'description' ? 'status' : undefined}
      >
        {error}
      </p>
    ) : null
  }

  const counter = (value: string, max: number) => t('form.counter', { count: value.length, max })

  // One section shows at a time, so its legend is the step's title: Playfair
  // only at a size it reads well (designer, 29 Nov 2026: never small).
  const legend = 'font-display text-ink-900 text-[28px] leading-tight'
  const kindGroups = submittableKindsByCategory()
  const byCity = state.issue?.coverage === 'governorate'
  const placeKey = byCity ? 'city' : 'governorate'
  const placeValue = byCity ? state.city : state.governorate
  const descriptionNotice = part === numberStage && descriptionError
  function nextRequirement() {
    if (descriptionNotice) return descriptionNotice
    if (hasPlaces || busy) return null
    if (part === 0 && !placeValue) {
      if (!state.issue) {
        if (openIssues.state === 'loading') return t('form.issuesLoading')
        if (openIssues.state === 'error') return t('form.issuesError')
        return openIssues.issues.length ? t('numbers.chooseIssue') : t('form.noIssues')
      }
      if (issuePlaces.state === 'loading') return t('form.placesLoading')
      if (issuePlaces.state === 'error') return t('form.placesError')
      if (issuePlaces.state === 'ready' && !issuePlaces.places.length) return t('numbers.noRange')
      return t(byCity ? 'numbers.chooseCity' : 'numbers.chooseRegion')
    }
    if ((part === stages[1] && !state.layout) || (part === numberStage && !pick)) {
      if (numbers.state === 'loading') return t('numbers.loading')
      if (numbers.state === 'error') return t('numbers.error')
      if (numbers.state === 'ready' && !numbers.issues.length) return t('numbers.noRange')
      if (!state.layout) return t('numbers.chooseLayout')
      return t('flow.nextNeeds')
    }
    return null
  }
  const requirement = nextRequirement()
  // The issue field already explains why the next step is unavailable.
  const issueNotice =
    !!requirement &&
    part === 0 &&
    !state.issue &&
    (openIssues.state === 'loading' ||
      openIssues.state === 'error' ||
      (openIssues.state === 'ready' && !openIssues.issues.length))
  const issueText = (issue: { title: string; coverage: string; governorate: string | null }) => {
    const where =
      issue.coverage === 'governorate'
        ? governorateLabel(issue.governorate, locale)
        : t('form.allLebanon')
    return issue.title ? `${issue.title} · ${where}` : where
  }
  /** One added place in a line: issue, its place, size and number. */
  // `regionOnly`: the region in place of the city, where the city is shown
  // on its own just before (the branch pages, 21 December 2026).
  const placeText = (place: AddedPlace, regionOnly = false) =>
    t('places.line', {
      issue: place.issue.title || t('form.allLebanon'),
      place:
        (regionOnly ? '' : cityLabel(place.city, locale)) ||
        governorateLabel(place.governorate, locale),
      layout: t(`form.layouts.${place.layout}`),
      n: place.number,
    })
  const firstLine = (text: string) => text.trim().split(/\n/)[0] ?? ''

  return (
    <div
      data-place-form
      data-listing-editor
      data-sales={salesView || undefined}
      dir={dir}
      lang={locale}
      className="mt-4 flex flex-col gap-8"
    >
      {warning}

      {stepper(part)}

      <form ref={formRef} onSubmit={next} noValidate aria-busy={busy}>
        <p
          className="text-ink-700 text-sm"
          data-form-intro
          hidden={salesView || part !== stages[0]}
        >
          {t('form.intro')}
        </p>
        {!salesView && (
          <p hidden data-desktop-intro>
            {t('form.desktopIntro')}
          </p>
        )}

        <fieldset disabled={busy} className="m-0 mt-6 flex min-w-0 flex-col gap-10 border-0 p-0">
          {/* The magazine: the issue first, then its place. The issue's own
              template is fixed and never shown or changed here. */}
          <fieldset
            data-part={0}
            hidden={part !== stages[0]}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={`${legend} mb-1`}>{t('form.magazineLegend')}</legend>

            <div>
              <label className={LABEL} htmlFor={fid('issue')}>
                {t('form.issue')}
              </label>
              <select
                {...control('issue')}
                required
                disabled={openIssues.issues.length === 0}
                value={state.issue ? String(state.issue.issueId) : ''}
                onChange={(e) => chooseIssue(e.target.value)}
              >
                <option value="">{t('form.chooseIssue')}</option>
                {openIssues.issues.map((issue) => (
                  <option key={issue.issueId} value={String(issue.issueId)}>
                    {issueText(issue)}
                  </option>
                ))}
              </select>
              {openIssues.state === 'loading' ? (
                <p id={issueNotice ? fid('next-needs') : undefined} className={HINT} role="status">
                  {t('form.issuesLoading')}
                </p>
              ) : openIssues.state === 'error' ? (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <p
                    id={issueNotice ? fid('next-needs') : undefined}
                    className="text-state-danger text-sm"
                  >
                    {t('form.issuesError')}
                  </p>
                  <button type="button" className={SECONDARY_BUTTON} onClick={openIssues.reload}>
                    {t('numbers.retry')}
                  </button>
                </div>
              ) : openIssues.state === 'ready' && openIssues.issues.length === 0 ? (
                <p
                  id={issueNotice ? fid('next-needs') : undefined}
                  className={`${NOTICE_INFO} mt-2`}
                  role="status"
                >
                  {t('form.noIssues')}
                </p>
              ) : null}
              {errorLine('issue')}
            </div>

            {state.issue ? (
              <div>
                <p id={`${fid(placeKey)}-label`} className={LABEL}>
                  {t(byCity ? 'form.city' : 'form.governorate')}
                </p>
                {byCity ? (
                  <p id={`${fid(placeKey)}-hint`} className={HINT}>
                    {t('form.issueCovers', {
                      place: governorateLabel(state.issue.governorate, locale),
                    })}
                  </p>
                ) : null}
                {/* Every region as a tile to tap (designer, 29 Nov 2026), the
                    ones this issue has room in first-class, the rest shown but
                    closed so the owner sees the whole map. Cities, for an issue
                    that covers one region, come from the issue alone. */}
                <div
                  role="radiogroup"
                  aria-labelledby={`${fid(placeKey)}-label`}
                  aria-describedby={message(placeKey) ? `${fid(placeKey)}-error` : undefined}
                  className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
                >
                  {(byCity
                    ? issuePlaces.places.map((place) => ({
                        slug: place.city ?? '',
                        name: cityLabel(place.city, locale),
                        free: place.free,
                        offered: true,
                      }))
                    : GOVERNORATES.map((g) => {
                        const place = issuePlaces.places.find((p) => p.governorate === g.slug)
                        return {
                          slug: g.slug,
                          name: governorateLabel(g.slug, locale),
                          free: place?.free ?? 0,
                          offered: Boolean(place),
                        }
                      })
                  ).map((tile) => {
                    const closed = !tile.offered || tile.free === 0
                    const chosen = placeValue === tile.slug
                    return (
                      <label
                        key={tile.slug}
                        data-chosen={chosen || undefined}
                        className={`flex min-h-[56px] cursor-pointer flex-col justify-center rounded-md border px-4 py-2 text-sm transition-colors ${
                          chosen
                            ? 'bg-cedar-900 border-cedar-900 text-surface-base'
                            : closed
                              ? 'border-ink-100 text-ink-500 cursor-not-allowed'
                              : 'border-ink-100 bg-surface-base text-ink-900 hover:border-ink-300'
                        } has-[:focus-visible]:outline-gold-300 has-[:focus-visible]:outline has-[:focus-visible]:outline-2`}
                      >
                        <input
                          type="radio"
                          aria-invalid={Boolean(message(placeKey))}
                          name={placeKey}
                          value={tile.slug}
                          checked={chosen}
                          disabled={closed}
                          required
                          className="sr-only"
                          onChange={() => choosePlace(tile.slug)}
                        />
                        <span className="font-semibold">{tile.name}</span>
                        {closed ? (
                          <span className="text-xs">
                            {tile.offered ? t('form.placeFullShort') : t('form.placeNotOpen')}
                          </span>
                        ) : null}
                      </label>
                    )
                  })}
                </div>
                {issuePlaces.state === 'loading' ? (
                  <p className={HINT} role="status">
                    {t('form.placesLoading')}
                  </p>
                ) : issuePlaces.state === 'error' ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p className="text-state-danger text-sm">{t('form.placesError')}</p>
                    <button type="button" className={SECONDARY_BUTTON} onClick={issuePlaces.reload}>
                      {t('numbers.retry')}
                    </button>
                  </div>
                ) : issuePlaces.state === 'ready' && issuePlaces.places.length === 0 ? (
                  <p className={`${NOTICE_INFO} mt-2`} role="status">
                    {t('numbers.noRange')}
                  </p>
                ) : null}
                {errorLine(placeKey)}
              </div>
            ) : null}

            {/* All Lebanon: the city of the chosen region too (18 December
                2026), so each location has its own name ("bb Broummana").
                The numbers stay the region's. */}
            {state.issue && !byCity && state.governorate ? (
              <div>
                <label className={LABEL} htmlFor={fid('city')}>
                  {t('form.city')}
                </label>
                <select
                  {...control('city')}
                  required
                  value={state.city}
                  onChange={(e) => setState((now) => withCity(now, e.target.value))}
                >
                  <option value="">{t('form.chooseCity')}</option>
                  {(GOVERNORATES.find((g) => g.slug === state.governorate)?.cities ?? []).map(
                    (c) => (
                      <option key={c.slug} value={c.slug}>
                        {cityLabel(c.slug, locale)}
                      </option>
                    ),
                  )}
                </select>
                {errorLine('city')}
              </div>
            ) : null}
          </fieldset>

          {/* How much of the magazine: plain radios with the price, once the place is chosen. */}
          <fieldset
            data-part={1}
            hidden={part !== stages[1] || (salesView && !placeValue)}
            className="m-0 min-w-0 border-0 p-0"
            aria-describedby={message('layout') ? `${fid('layout')}-error` : undefined}
          >
            <legend className={legend}>{t('form.layoutLegend')}</legend>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PAGE_LAYOUTS.map((layout) => {
                const unavailable = !availableLayouts.has(layout)
                const price = layoutPrice(numbers.issues, layout)
                return (
                  <label
                    key={layout}
                    className="border-ink-100 has-[:disabled]:bg-surface-sunken has-[:checked]:border-cedar-900 has-[:checked]:bg-surface-raised has-[:focus-visible]:outline-gold-500 flex cursor-pointer items-center gap-2 rounded-md border p-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:border-dashed has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                  >
                    <input
                      type="radio"
                      name="layout"
                      value={layout}
                      disabled={unavailable}
                      checked={state.layout === layout}
                      onChange={() => chooseLayout(layout)}
                      className={CHECK}
                    />
                    <span className="flex flex-col">
                      <span className="text-ink-900 text-sm font-semibold">
                        {t(`form.layouts.${layout}`)}
                      </span>
                      {!unavailable && (
                        <span className="text-ink-500 text-xs">
                          {t('places.descriptionLimit', { max: PRINT_DESCRIPTION_MAX[layout] })}
                        </span>
                      )}
                      {unavailable && numbers.state === 'ready' ? (
                        <span className="text-ink-500 text-sm">{t('form.layoutUnavailable')}</span>
                      ) : price ? (
                        <span className="text-ink-700 text-sm">
                          {t(price.from ? 'numbers.priceFrom' : 'numbers.price', {
                            amount: formatMoney(price.amount, price.currency, locale),
                          })}
                        </span>
                      ) : null}
                    </span>
                  </label>
                )
              })}
            </div>
            {numbers.state === 'loading' ? (
              <p className={HINT} role="status">
                {t('numbers.loading')}
              </p>
            ) : numbers.state === 'error' ? (
              <div role="status">
                <p className={ERROR_TEXT}>{t('numbers.error')}</p>
                <button type="button" className={SECONDARY_BUTTON} onClick={numbers.reload}>
                  {t('numbers.retry')}
                </button>
              </div>
            ) : null}
            {!state.layout && numberNotice ? (
              <p className={NOTICE_ERROR} role="alert">
                {numberNotice}
              </p>
            ) : null}
            {message('layout') ? (
              <p id={`${fid('layout')}-error`} className={ERROR_TEXT}>
                {message('layout')}
              </p>
            ) : null}
          </fieldset>

          {/* The number */}
          <fieldset
            data-part={2}
            hidden={part !== stages[2] || (salesView && !state.layout)}
            className="m-0 min-w-0 border-0 p-0"
            aria-describedby={`${fid('number')}-hint${message('number') ? ` ${fid('number')}-error` : ''}`}
          >
            <legend className={legend}>{t('numbers.legend')}</legend>
            <p id={`${fid('number')}-hint`} className={HINT}>
              {t('numbers.hint')}
            </p>
            {numberNotice ? (
              <p className={`${NOTICE_ERROR} mt-3`} role="alert">
                {numberNotice}
              </p>
            ) : null}
            <div className="mt-3" aria-live="polite">
              {numbers.state === 'idle' ? (
                <p className="text-ink-500 text-sm">
                  {t(
                    !state.issue
                      ? 'numbers.chooseIssue'
                      : byCity
                        ? 'numbers.chooseCity'
                        : 'numbers.chooseRegion',
                  )}
                </p>
              ) : numbers.state === 'loading' ? (
                <p className="text-ink-500 text-sm" role="status">
                  {t('numbers.loading')}
                </p>
              ) : numbers.state === 'error' ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-state-danger text-sm">{t('numbers.error')}</p>
                  <button type="button" className={SECONDARY_BUTTON} onClick={numbers.reload}>
                    {t('numbers.retry')}
                  </button>
                </div>
              ) : numbers.issues.length === 0 ? (
                <p className={NOTICE_INFO} role="status">
                  {t('numbers.noRange')}
                </p>
              ) : !state.layout ? (
                <p className="text-ink-500 text-sm">{t('numbers.chooseLayout')}</p>
              ) : (
                <NumberPicker
                  compact={salesView}
                  // The issue is chosen above, in the page language: the
                  // picker does not repeat its title.
                  issues={issuesForLayout(numbers.issues, state.layout).map((issue) => ({
                    ...issue,
                    issueTitle: '',
                    // A number already among this form's places is not offered again.
                    slots: issue.slots.filter((slot) => !mineHere.includes(slot.number)),
                  }))}
                  value={pick?.number ?? null}
                  selectedIssue={pick?.issue ?? null}
                  onChange={choose}
                />
              )}
            </div>
            {pick ? (
              <p className="text-ink-700 mt-3 text-sm">{t('numbers.chosen', { n: pick.number })}</p>
            ) : null}
            {message('number') ? (
              <p id={`${fid('number')}-error`} className={ERROR_TEXT}>
                {message('number')}
              </p>
            ) : null}
            {/* The whole issue as a flipbook, opened on the chosen number. */}
            {state.issue ? (
              <a
                href={`/${locale}/magazine-places/view?issue=${state.issue.issueId}${pick ? `&number=${pick.number}` : ''}`}
                target="_blank"
                rel="noopener"
                data-see-magazine
                className="border-ink-100 bg-surface-raised text-ink-900 hover:border-ink-300 hover:bg-surface-sunken focus-visible:outline-gold-300 group mt-4 flex min-h-11 items-center gap-3 border px-4 py-3 text-sm transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <BookOpen aria-hidden className="text-gold-700 size-5 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">
                    {pick ? t('form.seeMagazinePage') : t('form.seeMagazine')}
                  </span>
                  <span className="text-ink-500 text-xs">{t('form.seeMagazineHint')}</span>
                </span>
                <ArrowUpRight
                  aria-hidden
                  className="text-ink-500 size-4 shrink-0 rtl:-scale-x-100"
                />
              </a>
            ) : null}
            {/* What the magazine prints with this place (1 December 2026). */}
            <div className="mt-6">
              <label className="text-ink-900 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="requestDescription"
                  checked={state.requestDescription}
                  onChange={(e) => set({ requestDescription: e.target.checked })}
                  className="accent-cedar-900 size-4 shrink-0"
                />
                {t('form.requestDescription')}
              </label>
              {!state.requestDescription && (
                <>
                  <label className={LABEL} htmlFor={fid('description')}>
                    {t('places.description')}
                  </label>
                  <textarea
                    {...control('description', true)}
                    rows={6}
                    maxLength={descriptionMax}
                    onPaste={(event) =>
                      preserveLongPaste(event, (description) => set({ description }))
                    }
                    dir="auto"
                    value={state.description}
                    onChange={(e) => set({ description: e.target.value })}
                  />
                  <p id={`${fid('description')}-hint`} className={HINT}>
                    {t('places.descriptionHint')} {counter(state.description, descriptionMax)}
                  </p>
                  {errorLine('description')}
                  {hasPlaces ? (
                    <button
                      type="button"
                      className={`${SECONDARY_BUTTON} mt-2`}
                      data-same-as-first
                      onClick={() =>
                        set({
                          description: state.places[0]!.description,
                          requestDescription: Boolean(state.places[0]!.requestDescription),
                        })
                      }
                    >
                      {t('places.sameAsFirst')}
                    </button>
                  ) : null}
                </>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <div>
                <button
                  type="button"
                  className={SECONDARY_BUTTON}
                  data-add-place
                  disabled={!ready || full || !!descriptionError}
                  onClick={addThisPlace}
                >
                  {t('places.add')}
                </button>
              </div>
              <p className={HINT}>
                {full ? t('places.full', { max: MAX_PLACES_PER_SUBMISSION }) : t('places.addHint')}
              </p>
            </div>
          </fieldset>

          {/* The places already added: each paid with the others on one reference. */}
          {hasPlaces ? (
            <section
              aria-labelledby={fid('places-title')}
              data-places
              className="border-ink-100 bg-surface-raised flex flex-col gap-3 border p-4"
            >
              <h3 id={fid('places-title')} className={legend}>
                {t('places.title', { count: state.places.length })}
              </h3>
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {state.places.map((place, index) => (
                  <li
                    key={`${place.issue.issueId}-${place.number}`}
                    data-place-row
                    className="border-ink-100 flex flex-wrap items-start justify-between gap-3 border-b pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <p className="text-ink-900 text-sm font-semibold">
                        <span className="text-ink-500">{index + 1}. </span>
                        {placeText(place)}
                      </p>
                      {place.price !== null ? (
                        <p className="text-ink-700 text-sm">
                          {t('numbers.price', {
                            amount: formatMoney(place.price, place.currency, locale),
                          })}
                        </p>
                      ) : null}
                      <p className="text-ink-500 text-sm" dir="auto">
                        {place.requestDescription
                          ? t('form.requestDescription')
                          : firstLine(place.description) || t('places.noDescription')}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={SECONDARY_BUTTON}
                      aria-label={t('places.removeLabel', { n: index + 1 })}
                      onClick={() => dropPlace(index)}
                    >
                      {t('places.remove')}
                    </button>
                  </li>
                ))}
              </ol>
              {total ? (
                <p className="text-ink-900 text-sm font-semibold" data-places-total>
                  {t('places.total', {
                    count: state.places.length,
                    amount: formatMoney(total.amount, total.currency, locale),
                  })}
                </p>
              ) : null}
              <p className={HINT}>{t('places.together')}</p>
              {/* On the tablet the number, description and "Add this place"
                  show once a size is chosen, and adding a place clears the
                  size for the next one: say where to start (4 December 2026). */}
              {salesView && !state.layout && !full ? (
                <p className="text-ink-900 text-sm" data-add-another>
                  {t('places.addAnother')}
                </p>
              ) : null}
              {errorLine('places')}
            </section>
          ) : null}

          {/* The business */}
          <fieldset
            data-part={3}
            hidden={part !== stages[3]}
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

            {printTitleMax > 0 && (
              <div>
                <label className={LABEL} htmlFor={fid('printTitle')}>
                  {t('places.printTitle')}
                </label>
                <input
                  {...control('printTitle', true)}
                  type="text"
                  dir="auto"
                  autoComplete="off"
                  required={titleRequired}
                  maxLength={printTitleMax}
                  placeholder={fallbackTitle}
                  value={state.printTitle}
                  onPaste={(event) => preserveLongPaste(event, (printTitle) => set({ printTitle }))}
                  onChange={(event) => set({ printTitle: event.target.value })}
                />
                <p id={`${fid('printTitle')}-hint`} className={HINT}>
                  {t(titleRequired ? 'places.titleLongName' : 'places.titleHint')}{' '}
                  {counter(state.printTitle || printTitle, printTitleMax)}
                </p>
                {errorLine('printTitle')}
              </div>
            )}
            {!salesView && (
              <div>
                <label className={LABEL} htmlFor={fid('tagline')}>
                  {t('form.tagline')}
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
                  {t('form.taglineHint')} {counter(state.tagline, TAGLINE_MAX)}
                </p>
                {errorLine('tagline')}
              </div>
            )}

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
                  // A section whose only kind is itself (Services, Other: 2
                  // December 2026) is one choice, not a group of one.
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

          {/* Where */}
          <fieldset
            data-part={4}
            hidden={part !== stages[4]}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={`${legend} mb-1`}>{t('form.locationLegend')}</legend>

            {/* One branch or several (11 December 2026; reworked 21 December
                2026). The owner is not asked to understand the magazine: the
                city of each page decides (form-model branchStarts), and only a
                page in the same city as an earlier branch asks whether it is
                the same branch. A preview shows what the website will have.
                Each branch gets its own website page and QR code
                (hooks/splitFormBranches). No address is asked: the owner picks
                each branch on Google Maps from the dashboard. */}
            {(() => {
              const sent = placesToSend(state, pick)
              const business = state.name.trim() || t('branches.yourBusiness')
              const keys = sent.map((place) => addedPlaceKey(place))
              const home = branchStarts(state, sent)
              const starts = home.flatMap((h, i) => (h === i ? [i] : []))
              const several = starts.length > 1
              const cityOf = (place: AddedPlace) =>
                cityLabel(place.city, locale) || governorateLabel(place.governorate, locale)
              // Every place is a branch of its brand, named by its city (22
              // December 2026). True whether the brand is new or on Vardenia
              // already, which only the team decides, so no listing name is
              // promised here. A kind with no brand (historic sites) shows the
              // business name.
              const branded = canHaveBrand(state.kind ? [state.kind] : [])
              // The brand drops a town the owner typed ("Burger King Saida" is
              // the Burger King brand), as the publish does (ownBrandName).
              const brandName = sent[0]
                ? brandNameFor(business, [
                    cityLabel(sent[0].city, 'en'),
                    governorateLabel(sent[0].governorate, 'en'),
                    cityLabel(sent[0].city, locale),
                  ])
                : business
              const nameOf = (start: number) => (branded ? cityOf(sent[start]!) : business)
              const pagesOf = (start: number) => {
                const list = home.flatMap((h, i) => (h === start ? [i + 1] : []))
                return list.length > 1
                  ? t('branches.pages', { pages: list.join(', ') })
                  : t('branches.onePage', { n: list[0]! })
              }
              const choose = (key: string, value: string) =>
                setState((current) => ({
                  ...current,
                  branchOf: { ...current.branchOf, [key]: value },
                }))
              const preview = (
                <div
                  className="border-ink-100 bg-surface-raised flex flex-col gap-2 rounded-md border p-4 text-sm"
                  data-locations-summary
                  aria-live="polite"
                >
                  <p className="text-ink-500 text-xs font-semibold uppercase tracking-wide">
                    {t('branches.previewTitle')}
                  </p>
                  {branded ? (
                    <p className="text-ink-900">{t('branches.underBrand', { name: brandName })}</p>
                  ) : null}
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {starts.map((start) => (
                      <li key={start} className="flex flex-col">
                        <strong className="text-ink-900" dir="auto">
                          {branded ? t('branches.branchIn', { city: nameOf(start) }) : business}
                        </strong>
                        <span className="text-ink-700">
                          {sent.length > 1 ? `${pagesOf(start)} · ` : ''}
                          {several ? t('branches.previewOwn') : t('branches.previewOne')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
              if (sent.length <= 1) {
                // One page: its magazine place beside its website page, so the
                // owner sees both (22 December 2026). Several pages are listed
                // one by one below, each with its place.
                const place = sent[0]
                return (
                  <>
                    {place ? (
                      <div
                        className="border-ink-100 bg-surface-raised flex flex-col gap-2 rounded-md border p-4 text-sm"
                        data-magazine-summary
                      >
                        <p className="text-ink-500 text-xs font-semibold uppercase tracking-wide">
                          {t('branches.magazineTitle')}
                        </p>
                        <p className="flex flex-col [overflow-wrap:anywhere]">
                          <strong className="text-ink-900">{cityOf(place)}</strong>
                          <span className="text-ink-700">{placeText(place, true)}</span>
                        </p>
                      </div>
                    ) : null}
                    {preview}
                    <p className={HINT}>{t('branches.addressHint')}</p>
                  </>
                )
              }
              return (
                <>
                  <p className="text-ink-700 text-sm">
                    {t('branches.intro', { count: sent.length, name: business })}
                  </p>
                  <ol className="m-0 flex list-none flex-col gap-4 p-0" data-branch-choices>
                    {sent.map((place, index) => {
                      const key = keys[index]!
                      const isStart = home[index] === index
                      const earlier = starts.filter((start) => start < index)
                      const sameCity = earlier.find(
                        (start) =>
                          sent[start]!.governorate === place.governorate &&
                          sent[start]!.city === place.city,
                      )
                      // Asked when the page shares a city with an earlier
                      // branch, or when the owner opened the choice.
                      const ask = index > 0 && (sameCity !== undefined || branchChosen(state, key))
                      const option = (value: string, title: string, hint?: string) => (
                        <label
                          key={value}
                          className="border-ink-100 has-[:checked]:border-cedar-900 has-[:checked]:bg-surface-raised has-[:focus-visible]:outline-gold-500 flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                        >
                          <input
                            type="radio"
                            name={`location-${key}`}
                            value={value}
                            checked={
                              value === 'new'
                                ? isStart
                                : !isStart && home[index] === keys.indexOf(value)
                            }
                            onChange={() => choose(key, value)}
                            className={`${CHECK} mt-0.5`}
                          />
                          <span className="flex flex-col">
                            <span className="text-ink-900 text-sm font-semibold" dir="auto">
                              {title}
                            </span>
                            {hint ? <span className="text-ink-500 text-sm">{hint}</span> : null}
                          </span>
                        </label>
                      )
                      return (
                        <li
                          key={key}
                          className="border-ink-100 flex flex-col gap-3 rounded-md border p-4"
                          data-branch-page={index + 1}
                        >
                          <p className="text-ink-700 text-sm [overflow-wrap:anywhere]">
                            <span className="text-ink-900 font-semibold">
                              {t('branches.page', { n: index + 1 })}
                            </span>
                            {' · '}
                            <strong className="text-ink-900">{cityOf(place)}</strong>
                            <span className="text-ink-500"> · {placeText(place, true)}</span>
                          </p>
                          {ask ? (
                            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
                              <legend className="text-ink-900 mb-2 text-sm font-semibold">
                                {sameCity !== undefined
                                  ? t('branches.sameCity', { city: cityOf(place), name: business })
                                  : t('branches.which')}
                              </legend>
                              {earlier.map((start) =>
                                option(
                                  keys[start]!,
                                  t('branches.sameAs', { n: start + 1, name: nameOf(start) }),
                                ),
                              )}
                              {option(
                                'new',
                                t('branches.newBranch', { name: business }),
                                t('branches.newBranchHint'),
                              )}
                            </fieldset>
                          ) : (
                            <div className="flex flex-col items-start gap-1">
                              <p className="text-ink-700 text-sm">
                                {index === 0 ? t('branches.firstPage') : t('branches.autoNew')}{' '}
                                <strong className="text-ink-900" dir="auto">
                                  {nameOf(index)}
                                </strong>
                              </p>
                              {index > 0 ? (
                                <button
                                  type="button"
                                  className="text-cedar-900 text-sm underline underline-offset-4"
                                  onClick={() => choose(key, keys[earlier[0] ?? 0]!)}
                                >
                                  {t('branches.sameLink')}
                                </button>
                              ) : null}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                  {preview}
                  <p className={HINT}>{t('branches.addressHint')}</p>
                </>
              )
            })()}
          </fieldset>

          {/* Details */}
          <fieldset
            data-part={5}
            hidden={part !== stages[5]}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={`${legend} mb-1`}>{t('form.detailsLegend')}</legend>

            {/* How the owner pays Vardenia (28 November 2026), not what guests
                pay with: one choice, required. The terms and the payment
                emails follow it. */}
            <fieldset
              className="m-0 min-w-0 border-0 p-0"
              aria-describedby={message('payVardenia') ? `${fid('payVardenia')}-error` : undefined}
            >
              <legend className={LABEL}>{t('form.payVardeniaLegend')}</legend>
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
                {t('form.publicPhone')}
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
                {t('form.publicPhoneHint')}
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
            data-part={6}
            hidden={part !== stages[6]}
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
          >
            <legend className={legend}>{t('form.ownerLegend')}</legend>
            <p className={`${HINT} -mt-4`}>{t('form.ownerHint')}</p>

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
                {t('form.ownerPhoneHint')}
              </p>
              {errorLine('ownerPhone')}
            </div>
          </fieldset>

          {/* Renders nothing until a site key is set. See components/Turnstile. */}
          <Turnstile onToken={setTurnstileToken} handle={turnstile} locale={locale} />

          <div className="flex flex-col gap-3">
            {/* Next to the button, where the owner is looking when it answers. */}
            {problem ? (
              <p className={NOTICE_ERROR} role="alert">
                {problem}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              {part > 0 ? (
                <button
                  type="button"
                  className={SECONDARY_BUTTON}
                  onClick={() => goToPart(part - 1)}
                >
                  {t('form.back')}
                </button>
              ) : null}
              {part < lastStage ? (
                <button
                  type="button"
                  className={PRIMARY_BUTTON}
                  disabled={!!requirement}
                  aria-describedby={
                    descriptionNotice
                      ? `${fid('description')}-error`
                      : requirement
                        ? fid('next-needs')
                        : undefined
                  }
                  onClick={() => goToPart(part + 1)}
                >
                  {t('flow.next')}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canNext}
                  aria-describedby={canNext || busy ? undefined : fid('next-needs')}
                  className={PRIMARY_BUTTON}
                >
                  {busy ? t('form.sending') : t('form.submitRequest')}
                </button>
              )}
            </div>
            {(requirement && !issueNotice && !descriptionNotice) ||
            (part === lastStage && !canNext && !busy) ? (
              <p id={fid('next-needs')} role="status" className={HINT}>
                {requirement ?? t('flow.nextNeeds')}
              </p>
            ) : null}
          </div>
        </fieldset>
      </form>
      {salesView && (
        <aside data-live-preview aria-labelledby={fid('preview-title')}>
          <div data-preview-heading>
            <h2 id={fid('preview-title')}>{t('sales.previewTitle')}</h2>
            {(previewPlace?.issue ?? state.issue) && (
              <span>{(previewPlace?.issue ?? state.issue)?.title}</span>
            )}
          </div>
          <p data-preview-note role="note">
            {t('sales.previewNote')}
          </p>
          {previewPlace ? (
            <IssuePagePreview
              issueId={previewPlace.issue.issueId}
              number={previewPlace.number}
              locale={locale}
              draft={{
                number: previewPlace.number,
                name: printTitle,
                tagline: '',
                // The section the chosen kind belongs to, as the listing will print it
                // (the server saves the same: categoryOfKind; 4 December 2026).
                category: categoryOfKind(state.kind) ?? '',
                governorate: previewPlace.governorate,
                // No street address (team feedback, 1 Dec 2026) and no phone
                // number (4 Dec 2026) on the preview.
                address: '',
                hours: '',
                phone: '',
                description: previewPlace.description.trim(),
                photoUrl: null,
              }}
            />
          ) : (
            // Team feedback, 1 Dec 2026: no All Lebanon cover by default. The
            // chosen issue's page, or a blank page asking for an issue.
            <IssuePagePreview
              issueId={state.issue?.issueId ?? null}
              number={null}
              locale={locale}
              draft={null}
            />
          )}
        </aside>
      )}
    </div>
  )
}
