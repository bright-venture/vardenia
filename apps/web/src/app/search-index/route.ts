import { isLocale } from '@vardenia/i18n'
import { searchIndex } from '../../lib/search-index'
import { reportError } from '../../lib/report'

/**
 * The instant search index for one language (lib/search-index), as JSON.
 *
 * The same for every reader, so the browser keeps it five minutes and the CDN
 * serves it without running this function, refreshing it in the background.
 * The server cache behind it (tag `businesses`) is cleared when a listing is
 * published, edited or removed.
 */
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const locale = new URL(request.url).searchParams.get('locale') ?? ''
  if (!isLocale(locale)) {
    return Response.json({ ok: false }, { status: 400, headers: { 'cache-control': 'no-store' } })
  }
  try {
    const rows = await searchIndex(locale)
    return Response.json(
      { ok: true, rows },
      {
        headers: {
          'cache-control': 'public, max-age=300, stale-while-revalidate=3600',
          'netlify-cdn-cache-control': 'public, s-maxage=600, stale-while-revalidate=86400',
        },
      },
    )
  } catch (error) {
    await reportError(error, { source: 'search-index' })
    return Response.json({ ok: false }, { status: 500, headers: { 'cache-control': 'no-store' } })
  }
}
