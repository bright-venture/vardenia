/**
 * Every hour, completes the visits whose guest did not scan the owner's
 * code within 24 hours of the bill being entered, and tells each guest. The
 * work is done by the site itself, at POST /booking/visit/auto-complete
 * (apps/web/src/lib/visit-confirmation.ts); this only knocks.
 *
 * A Netlify scheduled function: it runs on the published production deploy
 * only, never on previews or locally. Needs two environment variables, both
 * available to Functions: NEXT_PUBLIC_SITE_URL (already set) and CRON_SECRET.
 *
 * Its output is under Netlify > Logs > Functions > auto-complete-visits.
 */
export default async (): Promise<Response> => {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || '').replace(/\/$/, '')
  const secret = process.env.CRON_SECRET?.trim()

  if (!site || !secret) {
    console.error(
      'auto-complete-visits: NEXT_PUBLIC_SITE_URL or CRON_SECRET is not set; nothing done.',
    )
    return new Response('not configured', { status: 500 })
  }

  try {
    const response = await fetch(`${site}/booking/visit/auto-complete`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'user-agent': 'vardenia-scheduler' },
    })
    const body = await response.text()
    // A 403 with an HTML body is Cloudflare challenging the call, not the site
    // refusing it: allow /booking/visit/auto-complete through in Cloudflare's WAF.
    console.log(`auto-complete-visits: ${response.status} ${body.slice(0, 200)}`)
    return new Response(null, { status: response.ok ? 200 : 502 })
  } catch (error) {
    console.error('auto-complete-visits: request failed', error)
    return new Response(null, { status: 502 })
  }
}

// Hourly at minute 45 since 24 December 2026 (every 15 minutes before): a visit
// completes up to an hour after its 24 hours rather than 15 minutes, and each
// run wakes two functions, so that is 144 fewer requests a day.
export const config = { schedule: '45 * * * *' }
