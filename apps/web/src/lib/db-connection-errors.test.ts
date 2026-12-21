import { describe, expect, it, vi } from 'vitest'
import { connectionDrop, retryDeadConnection } from './db-connection-errors'

const withCode = (message: string, code?: string) =>
  Object.assign(new Error(message), code ? { code } : {})

describe('connectionDrop', () => {
  it('reads the four errors Sentry saw on the listing counts', () => {
    expect(connectionDrop(new Error('timeout exceeded when trying to connect'))).toBe('timeout')
    expect(connectionDrop(new Error('(EAUTHTIMEOUT) timeout while waiting for message'))).toBe(
      'timeout',
    )
    expect(connectionDrop(new Error('Connection terminated due to connection timeout'))).toBe(
      'timeout',
    )
    expect(connectionDrop(withCode('write EPIPE', 'EPIPE'))).toBe('dead')
    expect(connectionDrop(new Error('write EPIPE'))).toBe('dead')
  })

  it('knows a reset or a connection that died while idle', () => {
    expect(connectionDrop(withCode('read ECONNRESET', 'ECONNRESET'))).toBe('dead')
    expect(connectionDrop(new Error('Connection terminated unexpectedly'))).toBe('dead')
  })

  it('leaves a real query error alone', () => {
    expect(connectionDrop(withCode('column b.city does not exist', '42703'))).toBeNull()
    expect(connectionDrop(new Error('syntax error at or near "from"'))).toBeNull()
    expect(connectionDrop('EPIPE')).toBeNull()
    expect(connectionDrop(null)).toBeNull()
  })
})

describe('retryDeadConnection', () => {
  it('tries once more after a dead connection', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(withCode('write EPIPE', 'EPIPE'))
      .mockResolvedValueOnce('counted')
    await expect(retryDeadConnection(fn)).resolves.toBe('counted')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('does not try again after a timeout, which already made the reader wait', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new Error('timeout exceeded when trying to connect'))
    await expect(retryDeadConnection(fn)).rejects.toThrow('timeout exceeded')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('tries only once more, and passes a real error straight on', async () => {
    const dead = vi.fn<() => Promise<string>>().mockRejectedValue(withCode('write EPIPE', 'EPIPE'))
    await expect(retryDeadConnection(dead)).rejects.toThrow('EPIPE')
    expect(dead).toHaveBeenCalledTimes(2)

    const broken = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('column missing'))
    await expect(retryDeadConnection(broken)).rejects.toThrow('column missing')
    expect(broken).toHaveBeenCalledTimes(1)
  })
})
