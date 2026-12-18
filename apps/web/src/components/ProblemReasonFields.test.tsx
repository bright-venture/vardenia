// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ProblemReasonFields } from './ProblemReasonFields'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let container: HTMLDivElement

async function mount(props: Parameters<typeof ProblemReasonFields>[0] = {}) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')}>
        <ProblemReasonFields {...props} />
      </NextIntlClientProvider>,
    )
  })
}
const select = () => container.querySelector('select[name="reason"]') as HTMLSelectElement
const amount = () => container.querySelector('input[name="amount"]') as HTMLInputElement | null
const choose = async (value: string) =>
  act(async () => {
    select().value = value
    select().dispatchEvent(new Event('change', { bubbles: true }))
  })

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
})

describe('ProblemReasonFields', () => {
  it('offers a required dropdown with the two reasons and no amount yet', async () => {
    await mount()
    expect(select().required).toBe(true)
    expect([...select().options].map((o) => o.value)).toEqual([
      '',
      'did-not-come',
      'amount-differs',
    ])
    expect(amount()).toBeNull()
  })

  it('asks for the amount, required, only when the amount differs', async () => {
    await mount()
    await choose('amount-differs')
    expect(amount()?.required).toBe(true)
    await choose('did-not-come')
    expect(amount()).toBeNull()
  })

  it('leaves out "the amount differs" when the bill is fixed', async () => {
    await mount({ fixedBill: true })
    expect([...select().options].map((o) => o.value)).toEqual(['', 'did-not-come'])
  })

  it('reports what the guest chose', async () => {
    const onChange = vi.fn()
    await mount({ onChange })
    await choose('amount-differs')
    expect(onChange).toHaveBeenLastCalledWith({ reason: 'amount-differs', amount: '' })
  })
})
