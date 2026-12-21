import type { Locale } from '@vardenia/i18n'
import { fieldErrors } from '@vardenia/core/booking-request'
import { contactProblemCode } from '@vardenia/core/contact'
import type { PageLayout } from '@vardenia/core/page-layouts'
import {
  DUPLICATE_PLACE_MESSAGE,
  MAX_PLACES_PER_SUBMISSION,
  SUBMISSION_EMAIL_MESSAGE,
  placeSubmissionSchema,
} from '@vardenia/core/place-submission'
import type { OpenIssue } from './use-place-issues'

/**
 * The "add your place" form as data: its state, what it sends, and how the
 * schema's answers map back onto its inputs. Pure, so it is tested without a
 * browser; PlaceSubmissionForm only renders it.
 *
 * The state is plain strings and booleans, NOT typed against the schema's input
 * type: zod 4 marks the preprocess-wrapped keys (publicPhone and the other
 * contact fields) as required there. The object sent is built as `unknown` and
 * checked with safeParse, which is what the server does too.
 */

/**
 * One magazine place the owner added to the form (1 December 2026): its issue,
 * place in that issue, layout, number and the description printed with it.
 * The price is what the picker showed when it was added, for the running
 * total only: the server prices every place again from the issue.
 */
export interface AddedPlace {
  issue: OpenIssue
  governorate: string
  city: string
  layout: PageLayout
  number: number
  description: string
  requestDescription?: boolean
  /** The layout's price in this block when added; null when the picker had none. */
  price: number | null
  currency: string
}

export { MAX_PLACES_PER_SUBMISSION }

export interface FormState {
  /** How much of the magazine is bought; null until chosen. Decides the price and the slots offered. */
  layout: PageLayout | null
  /**
   * The magazine issue, chosen first (27 November 2026); null until chosen.
   * Its coverage decides the place asked next: a governorate and one of its
   * cities (All Lebanon; the city since 18 December 2026, so two locations in
   * one region get their own names), or a city of the issue's own governorate.
   */
  issue: OpenIssue | null
  /**
   * The places already added (1 December 2026), in the order chosen. The
   * fields above (issue, place, layout) and the picked number are the place
   * being chosen now; `description` is the text printed with that place.
   */
  places: AddedPlace[]
  /**
   * Which branch each place after the first prints (11 December 2026), by
   * place key (placeKey), as the owner chose it: 'new' for another branch, or
   * the key of an earlier place it is the same branch as. Missing: decided by
   * the city (branchStarts, 21 December 2026).
   */
  branchOf?: Record<string, string>
  name: string
  printTitle: string
  tagline: string
  description: string
  requestDescription: boolean
  kind: string
  governorate: string
  city: string
  address: string
  /** How the owner will pay Vardenia; '' until chosen. */
  payVardenia: '' | 'whish' | 'cash'
  publicPhone: string
  instagram: string
  facebook: string
  ownerName: string
  ownerEmail: string
  ownerPhone: string
}

/** The listing number the owner picked, with the issue it belongs to. */
export interface NumberPick {
  issue: number
  number: number
}

export function initialFormState(): FormState {
  return {
    layout: null,
    issue: null,
    places: [],
    name: '',
    printTitle: '',
    tagline: '',
    description: '',
    requestDescription: false,
    kind: '',
    governorate: '',
    city: '',
    address: '',
    payVardenia: '',
    publicPhone: '',
    instagram: '',
    facebook: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
  }
}

/**
 * A new issue: its place is chosen again (an issue for one governorate fixes
 * the governorate to its own), and the layout goes with it, since the sizes on
 * sale and their prices are the issue's.
 */
export function withIssue(state: FormState, issue: OpenIssue | null): FormState {
  if (issue?.issueId === state.issue?.issueId) return state
  return {
    ...state,
    issue,
    governorate: issue?.coverage === 'governorate' ? (issue.governorate ?? '') : '',
    city: '',
    layout: null,
  }
}

/**
 * A new place of the issue (a governorate of an All Lebanon issue, or a city
 * of an issue for one governorate) has its own block: the layout goes.
 */
export function withPlace(state: FormState, place: string): FormState {
  if (state.issue?.coverage === 'governorate') {
    if (place === state.city) return state
    return { ...state, city: place, layout: null }
  }
  if (place === state.governorate) return state
  return { ...state, governorate: place, city: '', layout: null }
}

/**
 * The city of an All Lebanon place (18 December 2026). It names the location
 * and is printed with it; the numbers are the governorate's block, so the
 * layout and number already chosen stay.
 */
export function withCity(state: FormState, city: string): FormState {
  if (city === state.city) return state
  return { ...state, city }
}

/**
 * The place being chosen, once it is complete: an issue, its place (a
 * governorate, or a city for an issue for one governorate), a layout and a
 * number picked in that issue. Null while anything is missing.
 */
export function editorPlace(
  state: FormState,
  pick: NumberPick | null,
  price: { amount: number; currency: string } | null = null,
): AddedPlace | null {
  const issue = state.issue
  if (!issue || !state.layout || !pick || pick.issue !== issue.issueId) return null
  const byCity = issue.coverage === 'governorate'
  if (!state.city || (!byCity && !state.governorate)) return null
  return {
    issue,
    governorate: state.governorate,
    city: state.city,
    layout: state.layout,
    number: pick.number,
    description: state.requestDescription ? '' : state.description,
    ...(state.requestDescription && { requestDescription: true }),
    price: price?.amount ?? null,
    currency: price?.currency ?? '',
  }
}

const samePlace = (a: { issue: OpenIssue; number: number }, issueId: number, number: number) =>
  a.issue.issueId === issueId && a.number === number

/** The numbers of one issue already added to the form, so the picker leaves them out. */
export function chosenNumbers(state: FormState, issueId: number | null): number[] {
  if (issueId === null) return []
  return state.places.filter((p) => p.issue.issueId === issueId).map((p) => p.number)
}

/** Whether one more place can be added (the form holds at most MAX_PLACES_PER_SUBMISSION). */
export const canAddMore = (state: FormState) => state.places.length < MAX_PLACES_PER_SUBMISSION

/**
 * The place being chosen moves into the list. The issue and its place stay,
 * so the next one is quick to pick; the layout and description are cleared
 * (the caller drops the picked number). Unchanged when the place is not
 * complete, already in the list, or the list is full.
 */
export function addPlace(state: FormState, place: AddedPlace | null): FormState {
  if (!place || !canAddMore(state)) return state
  if (state.places.some((p) => samePlace(p, place.issue.issueId, place.number))) return state
  return {
    ...state,
    places: [...state.places, place],
    layout: null,
    description: '',
    requestDescription: false,
  }
}

/** A place taken off the list (the owner's Remove, or a refusal from the server). */
export function removePlace(state: FormState, index: number): FormState {
  if (index < 0 || index >= state.places.length) return state
  return { ...state, places: state.places.filter((_, i) => i !== index) }
}

/**
 * Every place the form will send, in order: the ones added, then the place
 * being chosen when it is complete and not already one of them (pressing Next
 * with a filled place includes it).
 */
export function placesToSend(state: FormState, pick: NumberPick | null): AddedPlace[] {
  const editing = editorPlace(state, pick)
  if (!editing) return state.places
  if (state.places.some((p) => samePlace(p, editing.issue.issueId, editing.number))) {
    return state.places
  }
  if (!canAddMore(state)) return state.places
  return [...state.places, editing]
}

/** The running total of the places added, in their currency; null with none priced. */
export function placesTotal(
  places: readonly AddedPlace[],
): { amount: number; currency: string } | null {
  const priced = places.filter((p) => p.price !== null)
  if (priced.length === 0) return null
  const cents = priced.reduce((sum, p) => sum + Math.round((p.price as number) * 100), 0)
  return { amount: cents / 100, currency: priced[0]!.currency }
}

/** A place's key: its issue and number, unique on one form. */
export const placeKey = (place: Pick<AddedPlace, 'issue' | 'number'>) =>
  `${place.issue.issueId}-${place.number}`

/** Where a place is: its magazine region and city. */
const whereOf = (place: Pick<AddedPlace, 'governorate' | 'city'>) =>
  `${place.governorate}/${place.city}`

/**
 * Which branch each place prints (21 December 2026): for each place, the
 * index of the place that starts its branch (0 is the first branch; a place
 * that starts a branch points at itself).
 *
 * The owner's choice wins. Without one, the city decides: a place in the city
 * of an earlier branch is that branch, and a place in another city is another
 * branch (a Burger King in Zahle and one in Baabda are two branches). A choice
 * pointing at a place no longer on the list, or a later one, is ignored.
 */
export function branchStarts(
  state: Pick<FormState, 'branchOf'>,
  places: readonly Pick<AddedPlace, 'issue' | 'number' | 'governorate' | 'city'>[],
): number[] {
  const keys = places.map(placeKey)
  const home: number[] = []
  places.forEach((place, i) => {
    if (i === 0) return home.push(0)
    const choice = state.branchOf?.[keys[i]!]
    if (choice === 'new') return home.push(i)
    const at = choice ? keys.indexOf(choice) : -1
    if (at >= 0 && at < i) return home.push(home[at]!)
    const sameCity = home.findIndex(
      (start, j) => start === j && whereOf(places[j]!) === whereOf(place),
    )
    home.push(sameCity >= 0 ? sameCity : i)
  })
  return home
}

/** Whether the owner chose the branch of this place (else the city decided). */
export function branchChosen(state: Pick<FormState, 'branchOf'>, key: string): boolean {
  return Boolean(state.branchOf?.[key])
}

/**
 * What a place after the first prints, as the route reads it: another branch,
 * the same branch as an earlier place (the position of the place that starts
 * it, 1 for the first), or nothing (the first branch).
 */
export function branchData(
  state: Pick<FormState, 'branchOf'>,
  places: readonly Pick<AddedPlace, 'issue' | 'number' | 'governorate' | 'city'>[],
  index: number,
): Record<string, unknown> {
  if (index === 0) return {}
  const start = branchStarts(state, places)[index]!
  if (start === index) return { newBranch: true }
  return start > 0 ? { samePlaceAs: start + 1 } : {}
}

/** One place as the route reads it in morePlaces. */
function placeData(place: AddedPlace): Record<string, unknown> {
  return {
    issue: place.issue.issueId,
    governorate: place.governorate,
    ...(place.city ? { city: place.city } : {}),
    layout: place.layout,
    listingNumber: place.number,
    ...(place.requestDescription
      ? { requestDescription: true }
      : { description: place.description }),
  }
}

/**
 * The object the route validates. The first place goes in the top-level
 * fields, as the form always sent its one place, and the others in
 * `morePlaces` (1 December 2026). With nothing added yet, the place being
 * chosen is the first place, complete or not, so its missing parts are
 * reported on its own inputs.
 */
export function buildSubmission(
  state: FormState,
  pick: NumberPick | null,
  locale: Locale,
): { data: unknown } {
  const places = state.places.length > 0 ? placesToSend(state, pick) : []
  const [first, ...more] = places
  const cityOf = (issue: OpenIssue | null, city: string) => (issue && city ? { city } : {})
  const data: Record<string, unknown> = {
    name: state.name,
    ...(state.printTitle.trim() ? { printTitle: state.printTitle.trim() } : {}),
    tagline: state.tagline,
    ...((first ?? state).requestDescription
      ? { requestDescription: true }
      : { description: (first ?? state).description }),
    kind: state.kind,
    governorate: first ? first.governorate : state.governorate,
    // Every issue asks the city: All Lebanon too since 18 December 2026.
    ...(first ? cityOf(first.issue, first.city) : cityOf(state.issue, state.city)),
    address: state.address,
    ...(state.payVardenia ? { payVardenia: state.payVardenia } : {}),
    publicPhone: state.publicPhone,
    instagram: state.instagram,
    facebook: state.facebook,
    ownerName: state.ownerName,
    ownerEmail: state.ownerEmail,
    ownerPhone: state.ownerPhone,
    locale,
  }
  if (first) {
    data.layout = first.layout
    data.issue = first.issue.issueId
    data.listingNumber = first.number
    if (more.length > 0) {
      data.morePlaces = more.map((place, i) => ({
        ...placeData(place),
        ...branchData(state, places, i + 1),
      }))
    }
    return { data }
  }
  if (state.layout) data.layout = state.layout
  if (pick) {
    data.issue = pick.issue
    data.listingNumber = pick.number
  }
  // The issue chosen first is the one that counts.
  if (state.issue) data.issue = state.issue.issueId
  return { data }
}

/**
 * The input a schema path belongs to: the number points at the number
 * picker, every other path (the issue included) names its input.
 */
export function formErrorKey(path: string): string {
  const [head] = path.split('.')
  if (head === 'listingNumber') return 'number'
  // A problem with one of the added places shows by the list of places.
  if (head === 'morePlaces') return 'places'
  return head || '_'
}

/** Schema errors (path to message) keyed by input, first message kept. */
export function normaliseErrors(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [path, message] of Object.entries(raw)) {
    const key = formErrorKey(path)
    if (!(key in out)) out[key] = message
  }
  return out
}

export type ErrorKind =
  'required' | 'tooLong' | 'email' | 'link' | 'phone' | 'duplicatePlace' | 'invalid'

/**
 * Which translated sentence a schema message stands for. The schema's own words
 * are English and never shown; anything unrecognised is "check this". Every
 * match is exact: a contact message is read back to its code by core contact
 * (contactProblemCode), the others are the schema's exported messages. The
 * message is what both the local check and the server's field errors carry.
 */
export function errorKind(message: string): ErrorKind {
  if (message === 'required') return 'required'
  if (message === 'too long') return 'tooLong'
  const contact = contactProblemCode(message)
  if (contact) return contact
  if (message === SUBMISSION_EMAIL_MESSAGE) return 'email'
  if (message === DUPLICATE_PLACE_MESSAGE) return 'duplicatePlace'
  return 'invalid'
}

export function checkSubmission(
  state: FormState,
  pick: NumberPick | null,
  locale: Locale,
  printTitleMax = 0,
): { ok: true; data: unknown } | { ok: false; errors: Record<string, string> } {
  const { data } = buildSubmission(state, pick, locale)
  const parsed = placeSubmissionSchema.safeParse(data)
  const errors = parsed.success ? {} : normaliseErrors(fieldErrors(parsed.error))
  if (printTitleMax > 0) {
    const title = state.printTitle.trim()
    if (title.length > printTitleMax) errors.printTitle = 'too long'
    else if (!title && state.name.trim().length > printTitleMax) errors.printTitle = 'required'
  }
  // An unchosen select fails as "not available" or an enum error; to the
  // owner it is simply not filled in yet.
  for (const key of ['kind', 'governorate', 'city', 'layout'] as const) {
    if (errors[key] && !state[key]) errors[key] = 'required'
  }
  // Places already added: the place being chosen is optional now (it goes
  // with the form only once complete), so its unfilled inputs are not errors.
  if (state.places.length > 0) {
    for (const key of ['issue', 'governorate', 'city', 'layout', 'number'] as const) {
      delete errors[key]
    }
    if (Object.keys(errors).length === 0) return { ok: true, data }
    return { ok: false, errors }
  }
  // The place depends on the issue, which the schema cannot see: with no
  // issue nothing else is asked; an All Lebanon issue asks the governorate
  // and one of its cities; an issue for one governorate fixes the governorate
  // and asks the city.
  if (!state.issue) {
    errors.issue = 'required'
    delete errors.governorate
    delete errors.city
  } else if (state.issue.coverage === 'governorate') {
    delete errors.governorate
    if (!state.city) errors.city = 'required'
  } else {
    if (!state.governorate) errors.governorate = 'required'
    if (!state.city) errors.city = 'required'
  }
  if (Object.keys(errors).length === 0) return { ok: true, data }
  return { ok: false, errors }
}
