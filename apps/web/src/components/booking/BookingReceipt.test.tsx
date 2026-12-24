// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BookingReceipt } from './BookingReceipt'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

async function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(<BookingReceipt>ABC123</BookingReceipt>)
  })
  return container.querySelector<HTMLElement>('[role="status"]')!
}

describe('BookingReceipt', () => {
  it('brings the reference to the top of the window and takes focus', async () => {
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    const box = await mount()
    expect(scroll).toHaveBeenCalledWith({ block: 'start' })
    expect(scroll.mock.contexts[0]).toBe(box)
    expect(document.activeElement).toBe(box)
    expect(box.textContent).toBe('ABC123')
  })

  // Every service a guest books or requests: none may go back to a plain box.
  it.each([
    'BookingForm.tsx',
    'booking/NightlifeBooking.tsx',
    'rooms/RoomsSection.tsx',
    'StaffRequestForm.tsx',
    'WeddingRequestForm.tsx',
  ])('is what %s shows once a booking is sent', (file) => {
    const source = readFileSync(join(__dirname, '..', file), 'utf8')
    const receipt = source.slice(source.indexOf('if (done) {'))
    expect(receipt.indexOf('<BookingReceipt')).toBeGreaterThan(0)
    expect(receipt.indexOf('<BookingReceipt')).toBeLessThan(receipt.indexOf('done.reference'))
  })
})
