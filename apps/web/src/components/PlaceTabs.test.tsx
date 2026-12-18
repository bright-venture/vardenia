// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PlaceTabs } from './PlaceTabs'

const route = vi.hoisted(() => ({ path: '' }))
vi.mock('next/navigation', () => ({ usePathname: () => route.path }))
const places = [
  { id: '2', name: 'QA Test Restaurant' },
  { id: 1, name: 'QA Test Restaurant Batroun' },
]

function render(path: string) {
  route.path = path
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<PlaceTabs places={places} selected="1" label="Your places" />))
  return root
}

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('Partner place picker', () => {
  it.each([
    ['/ar/partner/listing/details', '/ar/partner/listing/details', true],
    ['/partner/statements/243', '/partner/statements', true],
    ['/ar/partner/branches', '/ar/partner', false],
    ['/partner/add-ons', '/partner', false],
  ] as const)('preserves the correct selection and return path on %s', (path, back, active) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = render(path)
    const form = document.querySelector('form')!
    expect(form.getAttribute('action')).toBe('/partner-data/place')
    expect(form.method).toBe('get')
    expect(document.querySelector('summary bdi')?.textContent).toBe(
      active ? places[1]!.name : 'Your places',
    )
    expect(form.querySelector('[aria-current]')?.textContent).toBe(
      active ? places[1]!.name : undefined,
    )
    const other = form.querySelector<HTMLButtonElement>('button[value="2"]')!
    expect(Object.fromEntries(new FormData(form, other))).toEqual({ next: back, id: '2' })
    act(() => root.unmount())
  })

  it('supports keyboard navigation, Escape and dismissal from outside', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = render('/partner')
    const picker = document.querySelector('details')!
    const summary = picker.querySelector('summary')!
    const key = (key: string) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    summary.focus()
    key('ArrowDown')
    expect(picker.open).toBe(true)
    expect(document.activeElement).toBe(picker.querySelector('button'))
    expect(document.activeElement?.getAttribute('aria-current')).toBe('true')
    key('ArrowUp')
    expect(document.activeElement).toBe(picker.querySelector('button[value="2"]'))
    key('Escape')
    expect(picker.open).toBe(false)
    expect(document.activeElement).toBe(summary)
    picker.open = true
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(picker.open).toBe(false)
    act(() => root.unmount())
  })
})
