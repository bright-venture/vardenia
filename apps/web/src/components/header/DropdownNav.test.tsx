// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DropdownNav, HOVER_CLOSE_DELAY_MS } from './DropdownNav'

const route = vi.hoisted(() => ({ pathname: '/faq' }))
vi.mock('../../i18n/routing', () => ({ usePathname: () => route.pathname }))
let container: HTMLDivElement
let root: Root
const render = () =>
  act(() =>
    root.render(
      <DropdownNav label="Discover" wide>
        <a href="#stay">Stay</a>
        <a href="#directory">Directory</a>
      </DropdownNav>,
    ),
  )
const disclosure = () => container.querySelector('details')!
const summary = () => container.querySelector('summary')!
const open = () => act(() => summary().click())
const pointer = (target: Element, type: string, pointerType = 'mouse') => {
  const event = new Event(type, { bubbles: true })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  act(() => target.dispatchEvent(event))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  route.pathname = '/faq'
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('desktop discovery disclosure', () => {
  it('uses native open/close semantics and connects its summary to the panel', () => {
    render()
    expect(disclosure().open).toBe(false)
    const panel = document.getElementById(summary().getAttribute('aria-controls')!)!
    expect(panel.querySelectorAll('a')).toHaveLength(2)
    open()
    expect(disclosure().open).toBe(true)
    open()
    expect(disclosure().open).toBe(false)
  })

  it('dismisses with Escape and returns focus without reopening', () => {
    render()
    open()
    const link = container.querySelector('a')!
    act(() => link.focus())
    act(() =>
      link.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      ),
    )
    expect(disclosure().open).toBe(false)
    expect(document.activeElement).toBe(summary())
  })

  it('closes on outside pointer input without trapping focus', () => {
    render()
    open()
    pointer(document.body, 'pointerdown')
    expect(disclosure().open).toBe(false)
  })

  it('retains the panel while tabbing within it and closes when focus leaves', () => {
    render()
    open()
    const links = container.querySelectorAll('a')
    act(() => links[0]!.focus())
    act(() => links[1]!.focus())
    expect(disclosure().open).toBe(true)
    const outside = document.createElement('button')
    document.body.append(outside)
    act(() => outside.focus())
    expect(disclosure().open).toBe(false)
    outside.remove()
  })

  it('stays open when a tap moves focus nowhere, so the tapped link still opens (Safari)', () => {
    render()
    act(() => summary().focus())
    open()
    // Safari does not focus a link on a tap: the summary blurs to nothing
    // while the link is pressed, before its click.
    act(() => summary().blur())
    expect(disclosure().open).toBe(true)
    // The link's click then closes the menu as it navigates.
    act(() => container.querySelector('a')!.click())
    expect(disclosure().open).toBe(false)
  })

  it('dismisses on client navigation', () => {
    render()
    open()
    route.pathname = '/stay'
    render()
    expect(disclosure().open).toBe(false)
  })

  it('enhances mouse hover but does not treat touch as hover', () => {
    vi.useFakeTimers()
    render()
    pointer(disclosure(), 'pointerover', 'touch')
    expect(disclosure().open).toBe(false)
    pointer(disclosure(), 'pointerover')
    expect(disclosure().open).toBe(true)
    pointer(disclosure(), 'pointerout')
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS))
    expect(disclosure().open).toBe(false)
    vi.useRealTimers()
  })

  it('stays open while the pointer crosses the gap between the trigger and the panel', () => {
    vi.useFakeTimers()
    render()
    pointer(disclosure(), 'pointerover')
    pointer(disclosure(), 'pointerout')
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS - 100))
    expect(disclosure().open).toBe(true)
    pointer(container.querySelector('a')!, 'pointerover')
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS * 2))
    expect(disclosure().open).toBe(true)
    vi.useRealTimers()
  })

  it('keeps a clicked menu open when the pointer leaves, and a second click closes it', () => {
    vi.useFakeTimers()
    render()
    // With a mouse, hover opens it first; the click then pins it instead of closing it.
    pointer(disclosure(), 'pointerover')
    open()
    expect(disclosure().open).toBe(true)
    pointer(disclosure(), 'pointerout')
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS * 5))
    expect(disclosure().open).toBe(true)
    open()
    expect(disclosure().open).toBe(false)
    vi.useRealTimers()
  })

  it('forgets the pin once the menu is closed, so hover works normally again', async () => {
    vi.useFakeTimers()
    render()
    open()
    pointer(document.body, 'pointerdown')
    expect(disclosure().open).toBe(false)
    await act(async () => vi.advanceTimersByTime(0)) // the native toggle event
    pointer(disclosure(), 'pointerover')
    expect(disclosure().open).toBe(true)
    pointer(disclosure(), 'pointerout')
    act(() => vi.advanceTimersByTime(HOVER_CLOSE_DELAY_MS))
    expect(disclosure().open).toBe(false)
    vi.useRealTimers()
  })
  it('opens only one menu during mixed keyboard and mouse use without hiding focus', () => {
    act(() =>
      root.render(
        <>
          <DropdownNav label="Discover" wide>
            <a href="#stay">Stay</a>
          </DropdownNav>
          <DropdownNav label="Magazine">
            <a href="#issues">Issues</a>
          </DropdownNav>
        </>,
      ),
    )
    const menus = container.querySelectorAll('details')
    const first = menus[0]!
    const second = menus[1]!
    act(() => first.querySelector('summary')!.click())
    act(() => first.querySelector('a')!.focus())
    pointer(first, 'pointerout')
    expect(first.open).toBe(true)
    pointer(second, 'pointerover')
    expect(first.open).toBe(false)
    expect(second.open).toBe(true)
    expect(document.activeElement).toBe(first.querySelector('summary'))
    expect(container.querySelectorAll('details[open]')).toHaveLength(1)
  })

  it('closes peers before a native summary activation', () => {
    act(() =>
      root.render(
        <>
          <DropdownNav label="Discover">
            <a href="#stay">Stay</a>
          </DropdownNav>
          <DropdownNav label="About">
            <a href="#about">About us</a>
          </DropdownNav>
        </>,
      ),
    )
    const menus = container.querySelectorAll('details')
    act(() => menus[0]!.querySelector('summary')!.click())
    act(() => menus[1]!.querySelector('summary')!.click())
    expect(menus[0]!.open).toBe(false)
    expect(menus[1]!.open).toBe(true)
  })
})
