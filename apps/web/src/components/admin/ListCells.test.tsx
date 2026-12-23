import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Bookings } from '../../collections/Bookings'
import { Closures } from '../../collections/Closures'
import { QrCodes } from '../../collections/QrCodes'
import { Reviews } from '../../collections/Reviews'
import { Statements } from '../../collections/Statements'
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
  it('opens the review when it is the first column', () => {
    const html = render({ link: true })
    expect(html).toContain('href="/admin/collections/reviews/7"')
    expect(html).toContain('4 out of 5')
  })

  it('is only the stars in any other column', () => {
    expect(render({ link: false })).not.toContain('href')
  })
})

/** The first column opens the row, and a listing's folder hides the Listing column. */
describe('the lists that open on a folder per listing', () => {
  it.each([Reviews, Closures, Bookings, QrCodes, Statements])(
    '$slug does not lead with the listing',
    (collection) => {
      expect(collection.admin?.defaultColumns?.[0]).not.toBe('business')
    },
  )
})
