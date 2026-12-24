// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { MagazineOpening, opensMagazine, SHOW_AFTER_MS, SLOW_AFTER_MS } from './MagazineOpening'

const link = vi.hoisted(() => ({ pending: false }))
vi.mock('next/link', () => ({ useLinkStatus: () => link }))
vi.mock('../../i18n/routing', () => ({
  getPathname: ({ locale, href }: { locale: string; href: string }) => `/${locale}${href}`,
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ISSUE = '/magazine/issues/beirut-2026'
let root: Root
let host: HTMLElement
const parentClick = vi.fn()

function render(pending: boolean, href = ISSUE, locale: 'en' | 'ar' = 'en') {
  link.pending = pending
  act(() =>
    root.render(
      <NextIntlClientProvider locale={locale} messages={getMessages(locale)} timeZone="Asia/Beirut">
        <div onClick={parentClick}>
          <MagazineOpening href={href} />
        </div>
      </NextIntlClientProvider>,
    ),
  )
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const status = () => document.querySelector('[role="status"]')

beforeEach(() => {
  vi.useFakeTimers()
  parentClick.mockClear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('MagazineOpening', () => {
  it('covers the magazine and its issues, and not the placement form', () => {
    for (const href of ['/magazine', '/magazine#archive', ISSUE])
      expect(opensMagazine(href)).toBe(true)
    for (const href of ['/magazine-places', '/magazine/articles', '/directory', '/'])
      expect(opensMagazine(href)).toBe(false)
  })

  it('does not flash on a page that opens quickly', () => {
    render(true)
    wait(SHOW_AFTER_MS - 1)
    expect(status()).toBeNull()
    render(false)
    wait(SLOW_AFTER_MS)
    expect(status()).toBeNull()
  })

  it('stays out of the way of every other link', () => {
    render(true, '/directory')
    wait(SLOW_AFTER_MS)
    expect(status()).toBeNull()
  })

  for (const locale of ['en', 'ar'] as const) {
    it(`shows, then offers another try, then leaves with the page in ${locale}`, () => {
      const { magazine, errorPage } = getMessages(locale)
      render(true, ISSUE, locale)
      wait(SHOW_AFTER_MS)
      expect(status()?.textContent).toBe(magazine.opening)
      expect(document.querySelector('a')).toBeNull()

      wait(SLOW_AFTER_MS)
      expect(status()?.textContent).toContain(magazine.openingSlow)
      const again = document.querySelector('a')
      expect(again?.textContent).toBe(errorPage.tryAgain)
      expect(again?.getAttribute('href')).toBe(`/${locale}${ISSUE}`)

      render(false, ISSUE, locale)
      expect(status()).toBeNull()
    })
  }

  it('keeps taps on the screen from reaching the link again', () => {
    render(true)
    wait(SHOW_AFTER_MS)
    act(() => (status() as HTMLElement).click())
    expect(parentClick).not.toHaveBeenCalled()
  })
})
