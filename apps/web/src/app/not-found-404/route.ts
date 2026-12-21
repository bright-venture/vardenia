import { dirFor, isLocale, type Locale } from '@vardenia/i18n'
import { getMessages } from '@vardenia/i18n/messages'
import { recoveryEditionScript } from '../../lib/recovery-edition'
import { colors } from '@vardenia/tokens'

/**
 * The 404 page, served with a 404 status, for paths the middleware rejects.
 *
 * # Why this exists rather than a status on the rewrite
 *
 * The middleware used to answer an unknown path with
 * `NextResponse.rewrite(url, { status: 404 })`. That works on a local
 * production build and does not work on Netlify: its Next runtime performs the
 * rewrite and drops the status, so every invented URL came back 200 in
 * production while returning 404 on the machine it was tested on.
 *
 * Measured on both, the same three paths:
 *
 *                                 local   netlify
 *     /magazine/no-such-article    404     404
 *     /stay/nothing-here           404     404
 *     /nonsense                    404     200   <- the rewrite status
 *
 * # What that comparison does and does not show
 *
 * An earlier version of this note read the first two as "ordinary pages calling
 * `notFound()`", and concluded that a status from the origin survives Netlify
 * while a status invented by middleware is lost. The conclusion may well be
 * right; the evidence was not. Neither path matches a route at all - there is
 * no `/magazine/[slug]` and no `/stay/[slug]` - so both are Next's own 404 for
 * an unmatched URL, not a page deciding anything.
 *
 * The pages that really do call `notFound()` were checked afterwards and two of
 * them answered 200, for an unrelated reason: a `loading.tsx` above them
 * flushed the response head before the page ran. See the note in
 * magazine/articles/page.tsx.
 *
 * So what is actually established is narrower: middleware cannot set a status
 * on this deployment, and a route handler returning a `Response` with an
 * explicit status is a different mechanism with a much better chance. That
 * remains unverified on Netlify, because it has never been deployed.
 *
 * # Why the markup is here rather than shared with not-found.tsx
 *
 * `app/not-found.tsx` is a React server component that supplies its own
 * document shell, because the route groups mean there is no root layout. It
 * cannot be rendered from a route handler without pulling in the app router's
 * own rendering, so this writes the same document as a string.
 *
 * They are two copies of one page, which is a real cost. not-found-404.test.ts
 * asserts the things a reader and a crawler actually depend on are present in
 * both, so the copies cannot drift silently into saying different things.
 */

export const dynamic = 'force-dynamic'

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Both languages, not one guessed.
 *
 * The URL that reached here may never have resolved to a locale, so there is
 * nothing to read a preference from. Printing both is shorter than being wrong.
 */
const COPY = {
  en: { title: 'Page not found', body: 'That page does not exist.', home: 'Go to the homepage' },
  ar: {
    title: 'الصفحة غير موجودة',
    body: 'هذه الصفحة غير موجودة.',
    home: 'العودة إلى الصفحة الرئيسية',
  },
} as const

function page(locale: Locale): string {
  const messages = locale === 'en' ? undefined : getMessages(locale)
  const title = messages?.missingPage.title ?? COPY.en.title
  const home = messages ? '/' + locale : '/'
  return `<!doctype html>
<html lang="${locale}" dir="${dirFor(locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} - Vardenia</title>
<meta name="robots" content="noindex">
<style>
  body {
    margin: 0; min-height: 100vh; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 1rem; padding: 2rem;
    font-family: ui-sans-serif, system-ui, sans-serif; text-align: center;
    background: ${colors.surface.raised}; color: ${colors.ink[900]};
  }
  /* One h1 per page: the Arabic title below is an h2 that looks the same. */
  h1, .ar h2 { overflow-wrap: anywhere; font-size: 1.5rem; margin: 0; font-weight: 600; }
  p { margin: 0; opacity: 0.75; }
  a { color: inherit; display:inline-flex; min-height:44px; align-items:center; box-sizing:border-box; }
  .ar { direction: rtl; }
  html:is(:lang(ar), :lang(ur), :lang(bn), :lang(hi)) body[data-english-recovery] > h1 { letter-spacing: normal; line-height: 1.4; }
  hr { width: 3rem; border: 0; border-top: 1px solid currentColor; opacity: 0.2; margin: 1rem 0; }
  @media (min-width: 1051px) {
    body[data-english-recovery] { display: grid; align-content: center; justify-content: stretch; grid-template-columns: minmax(0, 1fr) minmax(240px,.65fr); gap: 18px 8vw; margin: auto; max-width: 1140px; text-align: start; box-sizing: border-box; padding: 64px 5vw; background: #faf8f3; color: #111d2d; }
    body[data-english-recovery] > :is(h1,p) { grid-column: 1; opacity: 1; }
    body[data-english-recovery] > h1 { font: 400 clamp(56px,6vw,88px)/1 Georgia,serif; letter-spacing: -.045em; border-top: 2px solid #c7ae7c; padding-top: 26px; }
    body[data-english-recovery] > p a { display:inline-flex; padding: 12px 20px; border-radius:6px; background:#111d2d; color:#faf8f3; text-decoration:none; }
    body[data-english-recovery] > hr { display:none; }
    body[data-english-path] > .ar, body:not([data-english-path]) > p a.vd-recovery-directory { display: none; }
    body[data-english-path] .vd-recovery-directory { display: inline-flex; margin-inline-start: 1rem; background: transparent; color: inherit; text-decoration: underline; }
    body[data-english-recovery] > .ar { grid-column:2; grid-row:1 / span 3; align-self:center; text-align:start; }
  }
</style>
</head>
<body${messages ? ' data-english-recovery data-english-path' : ''}>
  ${messages ? '' : `<script>${recoveryEditionScript}</script>`}
  <h1>${escape(title)}</h1>
  <p>${escape(messages?.missingPage.body ?? COPY.en.body)}</p>
  <p><a href="${home}">${escape(messages?.common.homepage ?? COPY.en.home)}</a><a hidden class="vd-recovery-directory" href="/${locale}/directory">${escape(messages?.directory.browse ?? 'Browse the directory')}</a></p>
  ${
    messages
      ? ''
      : `
  <hr>
  <div class="ar" lang="ar">
    <h2>${escape(COPY.ar.title)}</h2>
    <p>${escape(COPY.ar.body)}</p>
    <p><a href="/ar">${escape(COPY.ar.home)}</a></p>
  </div>`
  }
</body>
</html>`
}

export function GET(request?: Request): Response {
  // Next may pass the original URL here, even after a middleware rewrite.
  const url = request && new URL(request.url)
  const lang =
    request?.headers.get('x-vardenia-recovery-locale') ??
    (url?.pathname === '/not-found-404'
      ? url.searchParams.get('locale')
      : url?.pathname.split('/')[1])
  return new Response(page(lang && isLocale(lang) ? lang : 'en'), {
    status: 404,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Never cached as a real page: the path that reached here is arbitrary.
      'cache-control': 'no-store',
    },
  })
}
