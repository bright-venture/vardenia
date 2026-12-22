// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AnnouncementBar } from './AnnouncementBar'
import { DiscoveryMenu } from './DiscoveryMenu'

vi.mock('../../i18n/routing', async () => ({
  Link: (await import('next/link')).default,
  usePathname: () => '/',
}))
vi.mock('../motion-preference', () => ({ useJourneyMotion: () => [false] }))
vi.mock('../editorial/useDesktopEdition', () => ({ useDesktopViewport: () => true }))

describe('navigation link cues', () => {
  it('keeps menu links, descriptions and badges without decorative arrows', () => {
    const panel = document.createElement('div')
    panel.innerHTML = renderToStaticMarkup(
      <DiscoveryMenu
        title="Discover"
        body=""
        layout="links"
        items={[{ name: 'Stay', href: '/stay', description: 'Hotels', badge: 'Coming soon' }]}
        footer={{ label: 'All places', href: '/directory' }}
      />,
    )
    expect([...panel.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      '/stay',
      '/directory',
    ])
    expect(panel.querySelector('strong')?.textContent).toContain('Stay')
    expect(panel.textContent).toContain('Coming soon')
    expect(panel.textContent).toContain('Hotels')
    expect(panel.textContent).toContain('All places')
    expect(panel.querySelector('a svg')).toBeNull()
    expect(panel.textContent).not.toMatch(/[↗↖]/)
  })

  it('retains both announcement controls and marks only new-tab destinations', () => {
    const bar = document.createElement('div')
    bar.innerHTML = renderToStaticMarkup(
      <AnnouncementBar
        label="News"
        previousLabel="Previous"
        nextLabel="Next"
        items={[
          { text: 'Issues', href: '/magazine' },
          { text: 'Social', href: 'https://example.org', external: true },
        ]}
      />,
    )
    expect(bar.querySelector('a[href="/magazine"]')?.textContent).toBe('Issues')
    expect(bar.querySelector('a[href="/magazine"] svg')).toBeNull()
    expect(bar.querySelector('a[target="_blank"] svg[aria-hidden="true"]')).not.toBeNull()
    expect(bar.querySelectorAll('button[aria-label] svg')).toHaveLength(2)
  })
})
