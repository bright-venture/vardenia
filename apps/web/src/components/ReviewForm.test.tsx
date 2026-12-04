// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ReviewForm } from './ReviewForm'

/**
 * The review form is only for a guest who may use it (restaurant booking Task
 * 12, N3). The listing page is prerendered and cannot know the reader, so the
 * form asks /reviews/eligibility itself, after the page loads, and renders
 * nothing unless the answer is yes. Refusals on submit read as what they are.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../lib/report-client', () => ({ reportClientError: vi.fn() }))
const { reportClientError } = await import('../lib/report-client')

const messages = getMessages('en') as unknown as {
  review: Record<string, string>
  common: { error: string }
}

let root: Root | undefined
let container: HTMLDivElement

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

async function mount(fetcher: (url: string, init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetcher))
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <ReviewForm businessId={10} locale="en" />
      </NextIntlClientProvider>,
    )
  })
}

beforeEach(() => {
  document.cookie = 'vd_session=c'
  vi.mocked(reportClientError).mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  document.cookie = 'vd_session=; max-age=0'
  vi.unstubAllGlobals()
})

const eligible = async (url: string) =>
  url.startsWith('/reviews/eligibility') ? answer(200, { eligible: true }) : answer(500, {})

async function submitWith(response: Response) {
  await mount(async (url) =>
    url.startsWith('/reviews/eligibility') ? answer(200, { eligible: true }) : response,
  )
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[role=radio]')!.click()
  })
  const textarea = container.querySelector('textarea')!
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    set.call(textarea, 'A lovely evening.')
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

describe('the empty-state line', () => {
  it('does not claim a booking is needed (walk-in listings are open)', () => {
    expect(messages.review.none).toBe('No reviews yet.')
  })
})

describe('who sees the review form', () => {
  it('shows nothing, and asks nothing, to a signed-out reader', async () => {
    document.cookie = 'vd_session=; max-age=0'
    await mount(eligible)
    expect(container.innerHTML).toBe('')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows the form to a guest with a completed booking here', async () => {
    await mount(eligible)
    expect(container.querySelector('form')).not.toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      '/reviews/eligibility?business=10',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })

  it.each(['not-eligible', 'not-found'])('shows no form when the answer is %s', async (code) => {
    await mount(async () => answer(200, { eligible: false, code }))
    expect(container.querySelector('form')).toBeNull()
  })

  it('tells a guest who already reviewed, instead of showing the form', async () => {
    await mount(async () => answer(200, { eligible: false, code: 'already-reviewed' }))
    expect(container.querySelector('form')).toBeNull()
    expect(container.textContent).toContain(messages.review.alreadyReviewed)
  })

  it('shows no form when the check fails', async () => {
    await mount(async () => answer(500, { eligible: false, code: 'error' }))
    expect(container.querySelector('form')).toBeNull()
  })

  it('shows no form when the connection drops, without reporting a bug', async () => {
    await mount(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(container.querySelector('form')).toBeNull()
    expect(reportClientError).not.toHaveBeenCalled()
  })
})

describe('the gate applies to every kind of listing (lead decision, Task 12)', () => {
  // The island is kind-blind: it asks /reviews/eligibility by business id and
  // the server applies the rule, so a hotel or guest house is gated like a
  // restaurant. The kind is not an input here; one test per answer.
  it('eligible: shows the form', async () => {
    await mount(async () => answer(200, { eligible: true }))
    expect(container.querySelector('form')).not.toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('not eligible: shows no form', async () => {
    await mount(async () => answer(200, { eligible: false, code: 'not-eligible' }))
    expect(container.querySelector('form')).toBeNull()
  })

  it('already reviewed: shows the note instead of the form', async () => {
    await mount(async () => answer(200, { eligible: false, code: 'already-reviewed' }))
    expect(container.querySelector('form')).toBeNull()
    expect(container.textContent).toContain(messages.review.alreadyReviewed)
  })
})

describe('server errors are not reported twice', () => {
  it('a 500 in our JSON shape (the route already reported it) is not reported by the client', async () => {
    await submitWith(answer(500, { ok: false, code: 'error' }))
    expect(reportClientError).not.toHaveBeenCalled()
  })

  it('a 500 that is not our JSON (a platform error page) is reported', async () => {
    await submitWith(new Response('<html>Bad gateway</html>', { status: 502 }))
    expect(reportClientError).toHaveBeenCalledTimes(1)
  })

  it('an eligibility 500 in our shape is not reported; a non-JSON one is', async () => {
    await mount(async () => answer(500, { eligible: false, code: 'error' }))
    expect(reportClientError).not.toHaveBeenCalled()
    act(() => root?.unmount())
    container.remove()
    await mount(async () => new Response('<html>x</html>', { status: 502 }))
    expect(reportClientError).toHaveBeenCalledTimes(1)
  })
})

describe('refusals on submit read as what they are', () => {
  it.each([
    [403, 'not-eligible', 'notEligible'],
    [409, 'already-reviewed', 'alreadyReviewed'],
  ])('%i %s shows its own line, never "something went wrong"', async (status, code, key) => {
    await submitWith(answer(status, { ok: false, code }))
    const alert = container.querySelector('[role=alert]')!
    expect(alert.textContent).toBe(messages.review[key])
    expect(alert.textContent).not.toBe(messages.common.error)
    expect(reportClientError).not.toHaveBeenCalled()
  })

  it('an unexpected server error says the generic line', async () => {
    await submitWith(answer(500, { ok: false, code: 'error' }))
    expect(container.querySelector('[role=alert]')!.textContent).toBe(messages.common.error)
  })

  it('a thrown fetch is reported with the real error', async () => {
    const boom = new TypeError('Failed to fetch')
    await mount(async (url) => {
      if (url.startsWith('/reviews/eligibility')) return answer(200, { eligible: true })
      throw boom
    })
    await act(async () => container.querySelector<HTMLButtonElement>('[role=radio]')!.click())
    const textarea = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        'Nice.',
      )
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(reportClientError).toHaveBeenCalledWith(boom, 'review.form')
  })
})
