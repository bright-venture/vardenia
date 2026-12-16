/**
 * Is an address one of Cloudflare's own edge servers?
 *
 * Used by `clientIp` (lib/scan-guard) to decide whether `cf-connecting-ip` can
 * be believed. Cloudflare overwrites that header on everything it proxies, so on
 * vardenia.com it is the reader's real address. But every deploy is also served
 * at `*.netlify.app`, which does not pass through Cloudflare, and there the
 * header is whatever the caller typed. A script sending a fresh invented value
 * on each request started a new rate-limit counter every time, so the sign-in,
 * password-reset and email limits never tripped (security audit, 16 December
 * 2026).
 *
 * Netlify's own `x-nf-client-connection-ip` cannot be faked, but behind
 * Cloudflare it holds Cloudflare's address rather than the reader's, so it
 * cannot simply be preferred either: every reader would share a handful of
 * counters. The answer is to believe `cf-connecting-ip` only when the connection
 * Netlify saw came from Cloudflare.
 *
 * The ranges are Cloudflare's published list (cloudflare.com/ips-v4 and
 * /ips-v6). They change rarely. If Cloudflare adds a range and this list is not
 * updated, readers arriving through it are counted under the Cloudflare edge
 * address instead of their own: limits get stricter for them, never looser.
 */

const V4 = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
]

const V6 = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
]

function v4ToBigInt(address: string): bigint | null {
  const parts = address.split('.')
  if (parts.length !== 4) return null
  let value = 0n
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const n = Number(part)
    if (n > 255) return null
    value = (value << 8n) | BigInt(n)
  }
  return value
}

function v6ToBigInt(address: string): bigint | null {
  if (!/^[0-9a-f:]+$/i.test(address)) return null
  const halves = address.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  let value = 0n
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null
    value = (value << 16n) | BigInt(parseInt(group, 16))
  }
  return value
}

function inRange(value: bigint, bits: number, cidr: string, parse: (s: string) => bigint | null) {
  const [base, prefix] = cidr.split('/')
  const start = parse(base!)
  if (start === null) return false
  const shift = BigInt(bits - Number(prefix))
  return value >> shift === start >> shift
}

export function isCloudflareAddress(address: string | null | undefined): boolean {
  if (!address) return false
  const trimmed = address.trim()
  const v4 = v4ToBigInt(trimmed)
  if (v4 !== null) return V4.some((cidr) => inRange(v4, 32, cidr, v4ToBigInt))
  const v6 = v6ToBigInt(trimmed)
  if (v6 !== null) return V6.some((cidr) => inRange(v6, 128, cidr, v6ToBigInt))
  return false
}
