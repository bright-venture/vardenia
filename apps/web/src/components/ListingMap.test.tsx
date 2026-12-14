import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ListingMap } from './ListingMap'

describe('ListingMap', () => {
  it('embeds Google with latitude first, lazily, titled with the place', () => {
    const html = renderToStaticMarkup(
      <ListingMap coordinates={[35.6178, 33.9808]} name="Cafe Nour" />,
    )
    expect(html).toContain(
      'src="https://www.google.com/maps?q=33.9808,35.6178&amp;z=16&amp;output=embed"',
    )
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('title="Cafe Nour"')
  })
})
