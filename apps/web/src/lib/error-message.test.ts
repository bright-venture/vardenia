import { describe, expect, it } from 'vitest'
import { UNKNOWN_ERROR_MESSAGE, restoredErrorAnswer } from './error-message'

const unknown = { errors: [{ message: UNKNOWN_ERROR_MESSAGE }] }

/** What the production build hands Payload: our APIError with no name. */
const nameless = (message: string, status = 400, isPublic: boolean | undefined = true) =>
  Object.assign(new Error(message), { name: '', status, isPublic, data: null })

describe('restoredErrorAnswer', () => {
  it('puts back the refusal staff should read', () => {
    const msg = 'This submission was rejected, so it cannot be published.'
    expect(restoredErrorAnswer(nameless(msg), unknown)).toEqual({
      errors: [{ name: 'APIError', message: msg }],
    })
  })

  it("keeps a validation error's field list", () => {
    const err = Object.assign(new Error('The following field is invalid: slug'), {
      name: '',
      status: 400,
      data: { errors: [{ path: 'slug', message: 'Value must be unique' }] },
    })
    expect(restoredErrorAnswer(err, unknown)?.errors[0]).toMatchObject({
      message: 'The following field is invalid: slug',
      data: { errors: [{ path: 'slug' }] },
    })
  })

  it('never reveals a private error (a 500 not marked public)', () => {
    const privateFive = Object.assign(new Error('db password in here'), { name: '', status: 500 })
    expect(restoredErrorAnswer(privateFive, unknown)).toBeNull()
    expect(restoredErrorAnswer(nameless('private', 400, false), unknown)).toBeNull()
    expect(restoredErrorAnswer(Object.assign(new Error('boom'), { name: '' }), unknown)).toBeNull()
  })

  it('shows a 500 that is marked public', () => {
    const msg =
      'The listing could not be published because its partner account could not be created.'
    expect(restoredErrorAnswer(nameless(msg, 500, true), unknown)?.errors[0]?.message).toBe(msg)
  })

  it('leaves every answer that already has its message alone', () => {
    expect(restoredErrorAnswer(nameless('x'), { errors: [{ message: 'Already fine' }] })).toBeNull()
    expect(restoredErrorAnswer(nameless(''), unknown)).toBeNull()
    expect(restoredErrorAnswer(nameless('x'), null)).toBeNull()
  })
})
