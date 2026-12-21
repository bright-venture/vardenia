import { describe, expect, it } from 'vitest'
import { isCloudflareAddress } from './cloudflare-ips'

describe('isCloudflareAddress', () => {
  it('knows Cloudflare edge addresses', () => {
    for (const address of [
      '173.245.48.1',
      '162.159.255.254',
      '104.16.0.0',
      '104.23.255.255',
      '172.71.1.1',
      '2606:4700::6810:84e5',
      '2400:cb00:2049:1::a29f:1804',
      '2a06:98c7::1',
    ]) {
      expect(isCloudflareAddress(address), address).toBe(true)
    }
  })

  it('refuses everything else', () => {
    for (const address of [
      '1.1.1.1', // Cloudflare's DNS resolver, not a proxy edge
      '8.8.8.8',
      '104.32.0.1',
      '172.72.0.1',
      '212.98.137.1',
      '2606:4701::1',
      '2a06:98c8::1',
      '::1',
      '',
      'not-an-ip',
      '1.2.3',
      '256.1.1.1',
      '1:2:3:4:5:6:7:8:9',
    ]) {
      expect(isCloudflareAddress(address), address).toBe(false)
    }
    expect(isCloudflareAddress(null)).toBe(false)
    expect(isCloudflareAddress(undefined)).toBe(false)
  })
})
