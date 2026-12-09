/**
 * The three other calls of the big-screen form flow: the price (GET terms),
 * the photo status poll (POST status) and finishing (POST finish). Pure apart
 * from the `fetch` they are handed, so every answer is tested with a fake one.
 *
 * The session token goes in a JSON body only, never the URL, and is never
 * logged or stored here. Server text is never shown (it is English); each
 * outcome is a kind the form turns into a sentence in the page's language.
 */

export const TERMS_URL = '/place-submissions/terms'
export const STATUS_URL = '/place-submissions/status'
export const FINISH_URL = '/place-submissions/finish'

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = JSON.parse(await response.text())
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export interface Terms {
  price: number
  currency: string
  termMonths: number
  termsVersion: string
  /** Two-stage payment (spec v4): the part paid first, to keep the page number. */
  downpaymentPercent: number
  downpaymentAmount: number
  /** Hours to pay the downpayment after sending the form (168 = 7 days). */
  downpaymentDeadlineHours: number
  /** Days to pay the rest after the business is accepted. */
  balanceDeadlineDays: number
  /** Hours to pay the full price on the website-only form (8 December 2026). */
  websitePaymentHours: number
  /**
   * Minutes an unfinished form is held while nobody touches it (Settings).
   * The form resets itself after this long without input, like the server.
   */
  holdMinutes: number
}

/** The hold the form waits for while the Settings have not answered yet. */
export const DEFAULT_HOLD_MINUTES = 30

/**
 * 20 USD as "$20" in the page language; a currency code Intl does not know is
 * shown as text, and no currency at all as the bare amount.
 */
export function formatMoney(value: number, currency: string, locale: string): string {
  if (!currency) return String(value)
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(value)
  } catch {
    return `${value} ${currency}`
  }
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export async function fetchTerms(
  fetchImpl: typeof fetch = fetch,
  /** The started form's token: the server then answers with its draft's own price. */
  sessionToken?: string | null,
): Promise<Terms | null> {
  try {
    const response = await fetchImpl(TERMS_URL, {
      cache: 'no-store',
      credentials: 'same-origin',
      ...(sessionToken ? { headers: { 'x-place-session': sessionToken } } : {}),
    })
    if (!response.ok) return null
    const body = await readJson(response)
    if (
      isNumber(body?.price) &&
      typeof body.currency === 'string' &&
      isNumber(body.termMonths) &&
      typeof body.termsVersion === 'string' &&
      isNumber(body.downpaymentPercent) &&
      isNumber(body.downpaymentAmount) &&
      isNumber(body.downpaymentDeadlineHours) &&
      isNumber(body.balanceDeadlineDays)
    ) {
      // Without the payment terms the step cannot say what is paid when: it
      // reads as "could not load the price" and offers Try again.
      return {
        price: body.price,
        currency: body.currency,
        termMonths: body.termMonths,
        termsVersion: body.termsVersion,
        downpaymentPercent: body.downpaymentPercent,
        downpaymentAmount: body.downpaymentAmount,
        downpaymentDeadlineHours: body.downpaymentDeadlineHours,
        balanceDeadlineDays: body.balanceDeadlineDays,
        // A server from before 8 December 2026 sends none: the default, 72.
        websitePaymentHours:
          isNumber(body.websitePaymentHours) && body.websitePaymentHours > 0
            ? body.websitePaymentHours
            : 72,
        holdMinutes:
          isNumber(body.holdMinutes) && body.holdMinutes > 0
            ? body.holdMinutes
            : DEFAULT_HOLD_MINUTES,
      }
    }
    return null
  } catch {
    return null
  }
}

export type StatusResult =
  | { kind: 'ok'; logoReceived: boolean; heroReceived: boolean; live: boolean }
  /** 404: the session is unknown, closed or gone. */
  | { kind: 'gone' }
  /** Anything else (network, 429, 5xx): try again later, slower. */
  | { kind: 'error' }

export async function postStatus(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<StatusResult> {
  let response: Response
  try {
    response = await fetchImpl(STATUS_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionToken: token }),
      cache: 'no-store',
      credentials: 'same-origin',
    })
  } catch {
    return { kind: 'error' }
  }
  if (response.status === 404) return { kind: 'gone' }
  if (!response.ok) return { kind: 'error' }
  const body = await readJson(response)
  if (!body) return { kind: 'error' }
  return {
    kind: 'ok',
    logoReceived: body.logoReceived === true,
    heroReceived: body.heroReceived === true,
    live: body.live !== false,
  }
}

export type FinishResult =
  | { kind: 'ok'; reference: string }
  | { kind: 'gone' }
  | { kind: 'terms-not-accepted' }
  | { kind: 'photos-missing' }
  | { kind: 'turnstile' }
  | { kind: 'rate-limited' }
  | { kind: 'network' }
  | { kind: 'failed' }
  /**
   * Submit creates the listing (2 December 2026), so a place can be refused
   * here too, as step 3 refuses it: `place` is its index in what was sent.
   */
  | { kind: 'field-errors'; errors: Record<string, string> }
  | { kind: 'number-taken'; place?: number }
  | { kind: 'no-range'; place?: number }
  | { kind: 'too-many-open' }
  /** The website-only form closed meanwhile (no price in the Settings). */
  | { kind: 'not-open' }

export async function postFinish(
  parts: {
    token: string
    turnstileToken: string | null
    locale: string
    /** The whole form, checked as step 3 checked it: the listing is made from it. */
    data?: unknown
    /** "I'll add photos later": send it without the photos it lacks. */
    photosLater?: boolean
  },
  fetchImpl: typeof fetch = fetch,
): Promise<FinishResult> {
  let response: Response
  try {
    response = await fetchImpl(FINISH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionToken: parts.token,
        acceptedTerms: true,
        turnstileToken: parts.turnstileToken,
        locale: parts.locale,
        ...(parts.data !== undefined ? { data: parts.data } : {}),
        ...(parts.photosLater ? { photosLater: true } : {}),
      }),
      credentials: 'same-origin',
    })
  } catch {
    return { kind: 'network' }
  }
  if (response.ok) {
    const body = await readJson(response)
    return typeof body?.reference === 'string'
      ? { kind: 'ok', reference: body.reference }
      : { kind: 'failed' }
  }
  const body = await readJson(response)
  const place =
    typeof body?.place === 'number' && Number.isInteger(body.place) && body.place >= 0
      ? { place: body.place }
      : {}
  switch (response.status) {
    case 404:
      return { kind: 'gone' }
    case 403:
      return { kind: 'turnstile' }
    case 429:
      return body?.code === 'too-many-open' ? { kind: 'too-many-open' } : { kind: 'rate-limited' }
    case 400: {
      const errors =
        body?.errors && typeof body.errors === 'object' && !Array.isArray(body.errors)
          ? Object.fromEntries(
              Object.entries(body.errors as Record<string, unknown>).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string',
              ),
            )
          : null
      return errors && Object.keys(errors).length > 0
        ? { kind: 'field-errors', errors }
        : { kind: 'failed' }
    }
    case 409:
      if (body?.code === 'not-open') return { kind: 'not-open' }
      return { kind: 'number-taken', ...place }
    case 422:
      if (body?.code === 'photos-missing') return { kind: 'photos-missing' }
      if (body?.code === 'terms-not-accepted') return { kind: 'terms-not-accepted' }
      return { kind: 'no-range', ...place }
    default:
      return { kind: 'failed' }
  }
}
