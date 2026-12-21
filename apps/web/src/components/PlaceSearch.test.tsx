// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

/**
 * The suggestion list closes for good once a place is picked (21 December
 * 2026): it used to search again for the picked name and reopen over the
 * region and town fields.
 */

const fetchSuggestions = vi.fn()
vi.mock('../lib/place-search', () => ({
  MIN_QUERY: 3,
  fetchSuggestions: (...args: unknown[]) => fetchSuggestions(...args),
}))

const SUGGESTIONS = [
  { placeId: 'p1', label: 'Burger King, Jal El Dib, Lebanon' },
  { placeId: 'p2', label: 'Whish Money Store, Zalka, Lebanon' },
]

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

async function load() {
  vi.stubEnv('NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY', 'test-key')
  vi.resetModules()
  return (await import('./PlaceSearch')).PlaceSearch
}

const input = () => container.querySelector<HTMLInputElement>('input[role="combobox"]')!
const list = () => container.querySelector('[role="listbox"]')

async function type(value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(input(), value)
    input().dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  fetchSuggestions.mockReset().mockResolvedValue(SUGGESTIONS)
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () => new Response(JSON.stringify({ ok: true, place: { region: 'mount-lebanon' } })),
    ),
  )
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('PlaceSearch', () => {
  it('closes the list after a pick and does not search the picked name again', async () => {
    const PlaceSearch = await load()
    const onPick = vi.fn()
    act(() => root.render(<PlaceSearch onPick={onPick} />))
    await type('Burger King Jal')
    expect(list()).not.toBeNull()
    expect(fetchSuggestions).toHaveBeenCalledTimes(1)

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[role="option"] button')!.click()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(onPick).toHaveBeenCalledWith({ region: 'mount-lebanon' })
    expect(input().value).toBe('Burger King, Jal El Dib, Lebanon')
    expect(list()).toBeNull()
    expect(fetchSuggestions).toHaveBeenCalledTimes(1)

    // Typing again searches again.
    await type('Burger King Zalka')
    expect(fetchSuggestions).toHaveBeenCalledTimes(2)
    expect(list()).not.toBeNull()
  })

  it('closes the list on Escape and when focus leaves the box', async () => {
    const PlaceSearch = await load()
    act(() => root.render(<PlaceSearch onPick={vi.fn()} />))
    await type('Burger King Jal')
    expect(list()).not.toBeNull()
    act(() => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(list()).toBeNull()

    await type('Burger King Jal El')
    expect(list()).not.toBeNull()
    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    })
    expect(list()).toBeNull()
  })

  it('keeps the English suggestion as the address when Google gives it only in Arabic', async () => {
    const place = { region: 'mount-lebanon', address: 'برومانا, رومية، Lebanon' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: true, place }))),
    )
    const PlaceSearch = await load()
    const pick = async (language: string) => {
      const onPick = vi.fn()
      act(() => root.render(<PlaceSearch key={language} language={language} onPick={onPick} />))
      await type('Burger King Jal')
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[role="option"] button')!.click()
      })
      return onPick.mock.calls[0]![0] as { address: string }
    }
    expect((await pick('en')).address).toBe('Burger King, Jal El Dib, Lebanon')
    expect((await pick('ar')).address).toBe('برومانا, رومية، Lebanon')
  })
})
