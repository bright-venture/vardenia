import { describe, expect, it, vi } from 'vitest'
import type { EmailAdapter } from 'payload'
import { isTooFastError, withSmtpRetry } from './smtp-retry'

const TOO_FAST = new Error(
  'Data command failed: 550 5.7.0 Too many emails per second. Please upgrade your plan',
)

const adapterFailing = (failures: Error[]) => {
  const send = vi.fn(async () => {
    const next = failures.shift()
    if (next) throw next
    return { id: 'sent' }
  })
  const adapter: EmailAdapter<unknown> = () => ({
    name: 'nodemailer',
    defaultFromAddress: 'a@vardenia.com',
    defaultFromName: 'Vardenia',
    sendEmail: send,
  })
  return { adapter, send }
}

const run = async (failures: Error[], delays = [2000, 4000]) => {
  const { adapter, send } = adapterFailing(failures)
  const sleep = vi.fn(async () => {})
  const result = withSmtpRetry(adapter, delays, sleep)({ payload: {} as never })
  return { send, sleep, sendEmail: () => result.sendEmail({ to: 'a@b.com', subject: 'Hi' }) }
}

describe('waiting when Mailtrap says too many emails per second', () => {
  it('recognises the Mailtrap refusal and nothing else', () => {
    expect(isTooFastError(TOO_FAST)).toBe(true)
    expect(isTooFastError(new Error('535 Authentication failed'))).toBe(false)
  })

  it('sends once when nothing goes wrong', async () => {
    const { send, sleep, sendEmail } = await run([])
    await expect(sendEmail()).resolves.toEqual({ id: 'sent' })
    expect(send).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('waits and sends again after a too-fast refusal', async () => {
    const { send, sleep, sendEmail } = await run([TOO_FAST])
    await expect(sendEmail()).resolves.toEqual({ id: 'sent' })
    expect(send).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(2000)
  })

  it('gives up after the last wait and passes the error on', async () => {
    const { send, sendEmail } = await run([TOO_FAST, TOO_FAST, TOO_FAST])
    await expect(sendEmail()).rejects.toThrow('Too many emails per second')
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('does not retry any other error, such as a wrong password', async () => {
    const { send, sendEmail } = await run([new Error('535 Authentication failed')])
    await expect(sendEmail()).rejects.toThrow('535')
    expect(send).toHaveBeenCalledTimes(1)
  })
})
