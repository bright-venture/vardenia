// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { NextIntlClientProvider } from 'next-intl'
import { dirFor, LOCALES } from '@vardenia/i18n'
import { getMessages } from '@vardenia/i18n/messages'
import { AllLebanonReader } from './AllLebanonReader'

describe.each(LOCALES)('All Lebanon reader in %s', (locale) => {
  it.each([false, true])(
    'keeps the print order and translates page controls (wide = %s)',
    async (wide) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      vi.stubGlobal('matchMedia', () => ({
        matches: wide,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
      const element = document.createElement('div')
      element.dir = dirFor(locale)
      const root = createRoot(element)
      const messages = getMessages(locale)
      const images = () =>
        Array.from(element.querySelectorAll('img'), (image) => image.src.split('/').pop())
      try {
        await act(async () => {
          root.render(
            <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Beirut">
              <AllLebanonReader />
            </NextIntlClientProvider>,
          )
        })
        expect(images()).toEqual(['001.webp'])
        const [prev, next] = element.querySelectorAll('button')
        expect(prev?.disabled).toBe(true)
        expect(prev?.getAttribute('aria-label')).toBe(messages.magazineViewer.prev)
        expect(next?.getAttribute('aria-label')).toBe(messages.magazineViewer.next)
        await act(async () => {
          next?.click()
        })
        expect(images()).toEqual(wide ? ['002.webp', '003.webp'] : ['002.webp'])
        expect(element.querySelector('img')?.parentElement?.dir).toBe('ltr')
        await act(async () => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
        })
        expect(images()).toEqual(['001.webp'])
        expect(element.querySelector('label')?.textContent).toBe(messages.magazineViewer.pageInput)
        expect(element.querySelector('[aria-live]')?.textContent).toContain('200')
      } finally {
        await act(async () => {
          root.unmount()
        })
        vi.unstubAllGlobals()
      }
    },
  )
})
