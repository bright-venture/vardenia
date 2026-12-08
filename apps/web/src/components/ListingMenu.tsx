/**
 * The menu on a listing, as a link to the file (the markup the directory page
 * had inline, moved here so it can be tested). A PDF or a photo in the media
 * collection, opened in a new tab rather than embedded: a PDF cannot be shown
 * inline reliably and a menu photo is large.
 *
 * `menu` is the listing's `menu` as the page read it. Only a populated media
 * row has a `url`; a bare id (a file the public may not read, so Payload did
 * not populate it) shows nothing, as does a url that is not on this site or
 * https, so a menu can never become a `javascript:` or `data:` link.
 */
const safeHref = (url: unknown): string | null =>
  typeof url === 'string' && (/^\/(?!\/)/.test(url) || /^https:\/\//i.test(url)) ? url : null

export function ListingMenu({
  menu,
  title,
  label,
}: {
  menu: unknown
  title: string
  label: string
}) {
  const href = menu && typeof menu === 'object' ? safeHref((menu as { url?: unknown }).url) : null
  if (!href) return null
  return (
    <section className="mt-10">
      <h2 className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">{title}</h2>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="border-ink-100 text-ink-900 hover:bg-surface-raised mt-4 inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors"
      >
        {label}
        <span aria-hidden>&#8599;</span>
      </a>
    </section>
  )
}
