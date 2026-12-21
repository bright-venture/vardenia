import { describe, expect, it } from 'vitest'
import { placeSubmissionSchema } from '@vardenia/core/place-submission'
import { submittableKindsByCategory } from '@vardenia/core/taxonomy'
import {
  MAX_PLACES_PER_SUBMISSION,
  addPlace,
  buildSubmission,
  canAddMore,
  checkSubmission,
  chosenNumbers,
  editorPlace,
  errorKind,
  formErrorKey,
  initialFormState,
  normaliseErrors,
  placesToSend,
  placesTotal,
  removePlace,
  withIssue,
  withPlace,
  type FormState,
  branchData,
  branchChosen,
  branchStarts,
} from './form-model'
import type { OpenIssue } from './use-place-issues'

const allLebanon: OpenIssue = {
  issueId: 1,
  title: 'Summer',
  coverage: 'all-lebanon',
  governorate: null,
}
const keserwanOnly: OpenIssue = {
  issueId: 2,
  title: 'Keserwan',
  coverage: 'governorate',
  governorate: 'keserwan',
}

/** A complete form on an All Lebanon issue: a governorate and its city (18 December 2026). */
const filled = (): FormState => ({
  ...initialFormState(),
  issue: allLebanon,
  name: 'Le Petit Jardin',
  kind: 'restaurants',
  governorate: 'keserwan',
  city: 'jbeil',
  address: 'Old Port, Byblos',
  ownerName: 'Rita Haddad',
  ownerEmail: 'rita@example.com',
  ownerPhone: '+961 3 000 000',
  payVardenia: 'whish',
  layout: 'full-page',
})

const pick = { issue: 1, number: 47 }

it('submits a separate magazine title without replacing the listing name', () => {
  const state = {
    ...filled(),
    name: 'The Mediterranean Garden Restaurant and Terrace, Jounieh Bay',
    printTitle: 'Mediterranean Garden',
  }
  expect(checkSubmission(state, pick, 'en', 20)).toMatchObject({
    ok: true,
    data: { name: state.name, printTitle: state.printTitle },
  })
  expect(checkSubmission({ ...state, printTitle: 'W'.repeat(21) }, pick, 'en', 20)).toMatchObject({
    ok: false,
    errors: { printTitle: 'too long' },
  })
  expect(checkSubmission({ ...state, printTitle: '' }, pick, 'en', 20)).toMatchObject({
    ok: false,
    errors: { printTitle: 'required' },
  })
})

/** A complete form on an issue for Keserwan: its city chosen. */
const filledByCity = (): FormState => ({
  ...filled(),
  issue: keserwanOnly,
  governorate: 'keserwan',
  city: 'jbeil',
})
const cityPick = { issue: 2, number: 5 }

describe('choices', () => {
  it('offers the fourteen magazine kinds, grouped by category', () => {
    const slugs = submittableKindsByCategory().flatMap((g) => g.kinds.map((k) => k.slug))
    expect(slugs).toHaveLength(14)
    // Services and Other (2 December 2026): one kind each, named like the section.
    expect(slugs).toContain('services')
    expect(slugs).toContain('other')
    expect(slugs).toContain('guided-tours')
    expect(slugs).not.toContain('car-rental')
  })
})

describe('issue first', () => {
  it('starts with no issue and no place', () => {
    expect(initialFormState()).toMatchObject({ issue: null, governorate: '', city: '' })
  })

  it('a new All Lebanon issue clears the place and the layout', () => {
    const next = withIssue(filledByCity(), allLebanon)
    expect(next).toMatchObject({ issue: allLebanon, governorate: '', city: '', layout: null })
  })

  it('a new issue for one governorate takes that governorate, and clears the city and layout', () => {
    const next = withIssue(filled(), keserwanOnly)
    expect(next).toMatchObject({
      issue: keserwanOnly,
      governorate: 'keserwan',
      city: '',
      layout: null,
    })
  })

  it('choosing the same issue again changes nothing', () => {
    const state = filled()
    expect(withIssue(state, { ...allLebanon })).toBe(state)
  })

  it('a new governorate of an All Lebanon issue clears the layout, and never sets a city', () => {
    const next = withPlace(filled(), 'beirut')
    expect(next).toMatchObject({ governorate: 'beirut', city: '', layout: null })
    const same = filled()
    expect(withPlace(same, 'keserwan')).toBe(same)
  })

  it('a new city of an issue for one governorate clears the layout, keeping the governorate', () => {
    const next = withPlace(filledByCity(), 'jounieh')
    expect(next).toMatchObject({ governorate: 'keserwan', city: 'jounieh', layout: null })
    const same = filledByCity()
    expect(withPlace(same, 'jbeil')).toBe(same)
  })
})

describe('buildSubmission', () => {
  it('builds an object the shared schema accepts', () => {
    const { data } = buildSubmission({ ...filled(), payVardenia: 'cash' }, pick, 'ar')
    const parsed = placeSubmissionSchema.safeParse(data)
    expect(parsed.success).toBe(true)
    expect(parsed.success && parsed.data.payVardenia).toBe('cash')
    expect(data).toMatchObject({
      issue: 1,
      listingNumber: 47,
      locale: 'ar',
      layout: 'full-page',
      kind: 'restaurants',
      payVardenia: 'cash',
    })
    for (const key of ['area', 'category', 'subcategories', 'payments', 'openingHours']) {
      expect(data).not.toHaveProperty(key)
    }
  })

  it('sends the optional description, and the schema accepts it empty or up to 2000', () => {
    const { data } = buildSubmission({ ...filled(), description: 'Seasonal cooking.' }, pick, 'en')
    expect(data).toMatchObject({ description: 'Seasonal cooking.' })
    expect(placeSubmissionSchema.safeParse(data).success).toBe(true)
    const empty = buildSubmission({ ...filled(), description: '' }, pick, 'en').data
    expect(placeSubmissionSchema.safeParse(empty).success).toBe(true)
    const long = buildSubmission({ ...filled(), description: 'x'.repeat(2001) }, pick, 'en').data
    expect(placeSubmissionSchema.safeParse(long).success).toBe(false)
  })

  it('sends the chosen issue, and no number while none is picked', () => {
    const { data } = buildSubmission(filled(), null, 'en')
    expect(data).toMatchObject({ issue: 1 })
    expect(data).not.toHaveProperty('listingNumber')
    const { data: none } = buildSubmission(initialFormState(), null, 'en')
    expect(none).not.toHaveProperty('issue')
  })

  it('sends the city for an All Lebanon issue too, and for an issue for one governorate', () => {
    const { data } = buildSubmission(filled(), pick, 'en')
    expect(data).toMatchObject({ governorate: 'keserwan', city: 'jbeil' })
    const { data: byCity } = buildSubmission(filledByCity(), cityPick, 'en')
    expect(byCity).toMatchObject({ issue: 2, governorate: 'keserwan', city: 'jbeil' })
    expect(placeSubmissionSchema.safeParse(byCity).success).toBe(true)
  })

  it('asks how the owner pays Vardenia before the form can go', () => {
    const { data } = buildSubmission({ ...filled(), payVardenia: '' }, pick, 'en')
    expect(data).not.toHaveProperty('payVardenia')
    const checked = checkSubmission({ ...filled(), payVardenia: '' }, pick, 'en')
    expect(checked.ok).toBe(false)
    expect(!checked.ok && checked.errors.payVardenia).toBeTruthy()
    expect(checkSubmission(filled(), pick, 'en').ok).toBe(true)
  })

  it('sends no layout while none is chosen', () => {
    const { data } = buildSubmission({ ...filled(), layout: null }, pick, 'en')
    expect(data).not.toHaveProperty('layout')
  })

  it('starts with no layout chosen, and never sends a page design', () => {
    expect(initialFormState().layout).toBeNull()
    expect(buildSubmission(filled(), pick, 'en').data).not.toHaveProperty('pageTemplate')
  })
})

describe('checkSubmission', () => {
  it('passes a complete form', () => {
    expect(checkSubmission(filled(), pick, 'en').ok).toBe(true)
  })

  it('passes a complete form on an issue for one governorate', () => {
    expect(checkSubmission(filledByCity(), cityPick, 'en').ok).toBe(true)
  })

  it('reports missing fields under the form keys, and the issue first', () => {
    const result = checkSubmission(initialFormState(), null, 'en')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors.issue).toBe('required')
    expect(result.errors.name).toBe('required')
    // The address is optional since 11 December 2026 (one per branch).
    expect(result.errors.address).toBeUndefined()
    expect(result.errors.ownerEmail).toBeDefined()
    expect(result.errors.number).toBeDefined()
    expect(result.errors.kind).toBe('required')
    expect(result.errors.layout).toBe('required')
    // No issue yet: no place select is shown, so the error is on the issue only.
    expect(result.errors.governorate).toBeUndefined()
    expect(result.errors.city).toBeUndefined()
  })

  it('requires the governorate and its city on an All Lebanon issue', () => {
    const result = checkSubmission({ ...filled(), governorate: '', city: '' }, pick, 'en')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors).toEqual({ governorate: 'required', city: 'required' })
    const noCity = checkSubmission({ ...filled(), city: '' }, pick, 'en')
    expect(!noCity.ok && noCity.errors).toEqual({ city: 'required' })
  })

  it('requires the city on an issue for one governorate', () => {
    const result = checkSubmission({ ...filledByCity(), city: '' }, cityPick, 'en')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors).toEqual({ city: 'required' })
  })

  it("refuses a city that is not the issue governorate's on the city input", () => {
    const result = checkSubmission({ ...filledByCity(), city: 'tyre' }, cityPick, 'en')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(Object.keys(result.errors)).toEqual(['city'])
    expect(result.errors.city).not.toBe('required')
  })

  it('catches a social link on the wrong site, and a bad phone', () => {
    const link = checkSubmission({ ...filled(), facebook: 'https://evil.com/x' }, pick, 'en')
    expect(link.ok).toBe(false)
    if (!link.ok) expect(errorKind(link.errors.facebook!)).toBe('link')
    const phone = checkSubmission({ ...filled(), publicPhone: 'call me' }, pick, 'en')
    expect(phone.ok).toBe(false)
    if (!phone.ok) expect(errorKind(phone.errors.publicPhone!)).toBe('phone')
  })

  it('sends the phone and the two social inputs, and no website', () => {
    const { data } = buildSubmission(
      { ...filled(), publicPhone: '+961 1 234 567', instagram: '@cafe', facebook: '' },
      pick,
      'en',
    )
    expect(data).toMatchObject({ publicPhone: '+961 1 234 567', instagram: '@cafe', facebook: '' })
    expect(data).not.toHaveProperty('website')
    expect(initialFormState()).not.toHaveProperty('website')
  })
})

describe('error keys and kinds', () => {
  it('maps schema paths to the inputs that show them', () => {
    expect(formErrorKey('kind')).toBe('kind')
    expect(formErrorKey('issue')).toBe('issue')
    expect(formErrorKey('listingNumber')).toBe('number')
    expect(formErrorKey('name')).toBe('name')
    expect(formErrorKey('layout')).toBe('layout')
  })

  it('keeps the first message per key', () => {
    expect(normaliseErrors({ listingNumber: 'a', 'listingNumber.x': 'b', issue: 'c' })).toEqual({
      number: 'a',
      issue: 'c',
    })
  })

  it('names the kind of a contact message by its code, never by searching the text', () => {
    // Text that merely mentions https or 6 to 20 is not a contact message.
    expect(errorKind('Use https:// links please')).toBe('invalid')
    expect(errorKind('between 6 to 20 people')).toBe('invalid')
  })

  it('refuses an unknown kind on the kind input', () => {
    const hidden = checkSubmission({ ...filled(), kind: 'spaceport' }, pick, 'en')
    expect(hidden.ok).toBe(false)
    if (!hidden.ok) expect(hidden.errors.kind).toBeDefined()
  })

  it('names the kind of each schema message, and never passes raw text through', () => {
    expect(errorKind('required')).toBe('required')
    expect(errorKind('too long')).toBe('tooLong')
    expect(errorKind('must be an email address')).toBe('email')
    expect(errorKind('Enter an https:// link on facebook.com or fb.com.')).toBe('link')
    expect(errorKind('Use 6 to 20 characters: digits, spaces, +, - and parentheses.')).toBe('phone')
    expect(errorKind('Invalid input: expected number, received undefined')).toBe('invalid')
  })
})

/**
 * Several magazine places on one form (1 December 2026): the first goes in
 * the top-level fields, the others in morePlaces.
 */
describe('more than one place', () => {
  const added = (state: FormState, p: { issue: number; number: number }, description = '') =>
    addPlace(
      { ...state, description },
      editorPlace({ ...state, description }, p, {
        amount: 1000,
        currency: 'USD',
      }),
    )

  it('adds the place being chosen, keeping the issue and place, clearing size and text', () => {
    const next = added(filled(), pick, 'Our Byblos room')
    expect(next.places).toHaveLength(1)
    expect(next.places[0]).toMatchObject({
      number: 47,
      layout: 'full-page',
      description: 'Our Byblos room',
      price: 1000,
    })
    expect(next).toMatchObject({ issue: allLebanon, governorate: 'keserwan', layout: null })
    expect(next.description).toBe('')
  })

  it('adds nothing while the place being chosen is incomplete, or twice', () => {
    expect(editorPlace(filled(), null)).toBeNull()
    expect(editorPlace({ ...filled(), layout: null }, pick)).toBeNull()
    expect(editorPlace(filled(), { issue: 2, number: 47 })).toBeNull()
    const once = added(filled(), pick)
    expect(addPlace(once, editorPlace({ ...once, layout: 'full-page' }, pick)).places).toHaveLength(
      1,
    )
  })

  it('caps the list at the form limit', () => {
    let state = filled()
    for (let n = 1; n <= MAX_PLACES_PER_SUBMISSION + 2; n++) {
      state = addPlace(
        state,
        editorPlace({ ...state, layout: 'full-page' }, { issue: 1, number: n }),
      )
    }
    expect(state.places).toHaveLength(MAX_PLACES_PER_SUBMISSION)
    expect(canAddMore(state)).toBe(false)
  })

  it('removes one place, keeping the others in order', () => {
    const two = added({ ...added(filled(), pick), layout: 'full-page' }, { issue: 1, number: 48 })
    const left = removePlace(two, 0)
    expect(left.places.map((p) => p.number)).toEqual([48])
    expect(removePlace(two, 5)).toBe(two)
  })

  it('lists the numbers already chosen in an issue, for the picker to leave out', () => {
    const two = added({ ...added(filled(), pick), layout: 'full-page' }, { issue: 1, number: 48 })
    expect(chosenNumbers(two, 1)).toEqual([47, 48])
    expect(chosenNumbers(two, 2)).toEqual([])
    expect(chosenNumbers(two, null)).toEqual([])
  })

  it('sends the first place in the top-level fields and the others in morePlaces', () => {
    const one = added(filled(), pick, 'First text')
    // The place being chosen now (Keserwan issue, Jbeil) goes too, though not added.
    const editing = {
      ...one,
      issue: keserwanOnly,
      governorate: 'keserwan',
      city: 'jbeil',
      layout: 'half-page' as const,
      description: 'Second text',
    }
    const { data } = buildSubmission(editing, cityPick, 'en')
    expect(data).toMatchObject({
      issue: 1,
      listingNumber: 47,
      layout: 'full-page',
      governorate: 'keserwan',
      description: 'First text',
      morePlaces: [
        {
          issue: 2,
          governorate: 'keserwan',
          city: 'jbeil',
          layout: 'half-page',
          listingNumber: 5,
          description: 'Second text',
        },
      ],
    })
    // The first place is All Lebanon, and sends its city too (18 December 2026).
    expect(data).toMatchObject({ city: 'jbeil' })
    expect(placeSubmissionSchema.safeParse(data).success).toBe(true)
  })

  it('sends no morePlaces for one place, and leaves an incomplete place being chosen out', () => {
    const one = added(filled(), pick)
    expect(buildSubmission(one, null, 'en').data).not.toHaveProperty('morePlaces')
    expect(buildSubmission(filled(), pick, 'en').data).not.toHaveProperty('morePlaces')
  })

  it('passes with places added and nothing being chosen, without asking for the issue again', () => {
    const one = added(filled(), pick)
    const cleared = { ...one, issue: null, governorate: '', layout: null }
    expect(checkSubmission(cleared, null, 'en').ok).toBe(true)
  })

  it('adds up the total of the places added', () => {
    const two = added({ ...added(filled(), pick), layout: 'full-page' }, { issue: 1, number: 48 })
    expect(placesTotal(two.places)).toEqual({ amount: 2000, currency: 'USD' })
    expect(placesTotal([])).toBeNull()
  })

  it('shows a problem with an added place by the list, and names a repeated number', () => {
    expect(formErrorKey('morePlaces.0.listingNumber')).toBe('places')
    expect(errorKind('this number is already one of your places')).toBe('duplicatePlace')
  })

  it('sends the same place only once when it is also being chosen', () => {
    const one = added(filled(), pick)
    expect(placesToSend({ ...one, layout: 'full-page' }, pick)).toHaveLength(1)
  })
})

describe('branchStarts and branchData (21 December 2026)', () => {
  const issue = { issueId: 7 } as never
  const at = (number: number, city: string, governorate = 'beqaa') =>
    ({ issue, number, governorate, city }) as never
  const zahle = at(1, 'zahle')
  const baabda = at(2, 'baabda', 'matn')
  const zahle2 = at(3, 'zahle')

  it('makes a page in another city another branch, without asking', () => {
    expect(branchStarts({}, [zahle, baabda])).toEqual([0, 1])
    expect(branchData({}, [zahle, baabda], 1)).toEqual({ newBranch: true })
  })

  it('makes a page in the same city the same branch until the owner says otherwise', () => {
    expect(branchStarts({}, [zahle, zahle2])).toEqual([0, 0])
    expect(branchData({}, [zahle, zahle2], 1)).toEqual({})
    const two = { branchOf: { '7-3': 'new' } }
    expect(branchStarts(two, [zahle, zahle2])).toEqual([0, 1])
    expect(branchData(two, [zahle, zahle2], 1)).toEqual({ newBranch: true })
  })

  it('joins a later page to the branch in its city', () => {
    const places = [zahle, baabda, at(4, 'baabda', 'matn')]
    expect(branchStarts({}, places)).toEqual([0, 1, 1])
    expect(branchData({}, places, 2)).toEqual({ samePlaceAs: 2 })
  })

  it("follows the owner's choice over the city", () => {
    const state = { branchOf: { '7-2': '7-1' } }
    expect(branchStarts(state, [zahle, baabda])).toEqual([0, 0])
    expect(branchData(state, [zahle, baabda], 1)).toEqual({})
    expect(branchChosen(state, '7-2')).toBe(true)
    expect(branchChosen({}, '7-2')).toBe(false)
  })

  it('ignores a choice pointing at a later page or one no longer on the list', () => {
    expect(branchStarts({ branchOf: { '7-2': '7-9' } }, [zahle, baabda])).toEqual([0, 1])
    expect(branchStarts({ branchOf: { '7-1': '7-2' } }, [zahle, baabda])).toEqual([0, 1])
  })

  it('sends nothing for the first page', () => {
    expect(branchData({}, [zahle, baabda], 0)).toEqual({})
  })
})
