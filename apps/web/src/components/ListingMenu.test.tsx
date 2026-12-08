import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ListingMenu } from './ListingMenu'

/**
 * Task 11 (restaurant booking, 4 December 2026): the guest-side "View menu" link.
 *
 * Finding for Step 1, FOUND BY CODE READING, NOT REPRODUCED AGAINST A DATABASE
 * (no database access in this task): the page code that builds the link was
 * already correct (findListingBySlug reads at depth 2, a populated media row
 * carries `url` for a PDF as for a photo, markMediaAttached flips a partner's
 * upload to readable when a listing points at it). What was missing is that no
 * owner could ever attach a menu: the partner form had no control for it, so a
 * restaurant's menu existed only if staff added it in the admin. Where the
 * relation is NOT populated (a file the public may not read, so Payload leaves
 * a bare id) the link is silently absent; the component below must keep
 * showing nothing for a bare id rather than a broken link.
 */
describe('the menu link on a listing', () => {
  const html = (menu: unknown) =>
    renderToStaticMarkup(<ListingMenu menu={menu} title="Menu" label="View menu" />)

  it('links a PDF menu to its file, in a new tab', () => {
    const out = html({ id: 1, url: '/media/menu-abc.pdf', mimeType: 'application/pdf' })
    expect(out).toContain('href="/media/menu-abc.pdf"')
    expect(out).toContain('View menu')
    expect(out).toContain('target="_blank"')
    expect(out).toContain('noopener')
  })

  it('links a photo menu to its file', () => {
    const out = html({ id: 2, url: 'https://cdn.example/menu-abc.webp', mimeType: 'image/webp' })
    expect(out).toContain('href="https://cdn.example/menu-abc.webp"')
  })

  it.each([
    ['no menu', null],
    ['no menu, undefined', undefined],
    ['a bare id (media the public may not read)', 12],
    ['a row with no url', { id: 3 }],
    ['an empty url', { id: 3, url: '' }],
  ])('shows nothing for %s', (_label, menu) => {
    expect(html(menu)).toBe('')
  })

  it.each(['javascript:alert(1)', 'data:text/html,<script>1</script>', '//evil.example/x'])(
    'never links a url that is not this site or https: %s',
    (url) => {
      expect(html({ id: 4, url })).toBe('')
    },
  )
})
