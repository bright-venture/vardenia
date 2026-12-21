/**
 * Opens the main pages once right after a deploy goes live (16 December 2026).
 *
 * Each deploy starts with an empty page cache and a cold server function, so
 * the first reader of each page waited for it to be built: 8.4 seconds for the
 * home page in the Lighthouse run Netlify makes after the deploy. This plugin
 * is that first reader instead. It runs in `onSuccess`, once the deploy is
 * live, asks for the home page in every language and the main section pages in
 * English and Arabic, and never fails the build: a page that is slow or
 * missing is only logged.
 *
 * It asks both addresses of the deploy (its own permalink, which Lighthouse
 * tests, and the branch or production address readers use), because the saved
 * copy is kept per address.
 *
 * Only Netlify's event names may be exported from this file; the helpers are
 * in targets.js.
 */

import { warmOrigins, warmPaths } from './targets.js'

const TIMEOUT_MS = 30_000
const AT_ONCE = 4

async function open(url) {
  const started = Date.now()
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'vardenia-warm-cache' },
    })
    await response.arrayBuffer()
    return `${response.status} ${Date.now() - started} ms ${url}`
  } catch (error) {
    return `failed after ${Date.now() - started} ms ${url}: ${error?.message ?? error}`
  }
}

export const onSuccess = async () => {
  const origins = warmOrigins(process.env)
  if (origins.length === 0) {
    console.log('warm-cache: no deploy address, nothing to open')
    return
  }
  const urls = origins.flatMap((origin) => warmPaths().map((path) => origin + path))
  const queue = [...urls]
  const lines = []
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length > 0) lines.push(await open(queue.shift()))
    }),
  )
  console.log(`warm-cache: opened ${urls.length} pages\n${lines.join('\n')}`)
}
