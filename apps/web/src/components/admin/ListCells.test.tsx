import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { StarsCell } from './ListCells'

type Props = Parameters<typeof StarsCell>[0]
const render = (over: object) =>
  renderToStaticMarkup(
    <StarsCell
      {...({
        cellData: 4,
        collectionSlug: 'reviews',
        rowData: { id: 7 },
        ...over,
      } as never as Props)}
    />,
  )

describe('StarsCell', () => {
  it('opens the review when it is the first column, as inside a listing folder', () => {
    const html = render({ link: true })
    expect(html).toContain('href="/admin/collections/reviews/7"')
    expect(html).toContain('4 out of 5')
  })

  it('is only the stars in any other column', () => {
    expect(render({ link: false })).not.toContain('href')
  })
})
