import QRCode from 'qrcode'
import { normalizeCode } from '@vardenia/core'
import { scanUrl } from './qr-url'

/**
 * Rendering a code as something a printer can use.
 *
 * Everything in here is chosen for paper, not for screens. A code on a screen
 * that fails to scan is a refresh; a code on 20,000 printed copies that fails to
 * scan is the whole print run wasted, so the defaults are deliberately
 * conservative even though they make the code slightly denser.
 */

/**
 * Error correction level Q recovers ~25% of the symbol.
 *
 * Level M (~15%) is the usual default and is fine on a screen. Print earns the
 * upgrade: ink spread, varnish, a fold through the code, a scuffed table tent,
 * or a reader photographing it at an angle in a dim restaurant all eat into the
 * same budget. Q costs a slightly denser grid and buys a code that still works
 * after the physical world has had a go at it.
 */
const ERROR_CORRECTION = 'Q' as const

/**
 * The quiet zone, in modules. Four is the spec minimum and it is not optional.
 *
 * This is the single most common way a printed code dies: a designer sees empty
 * white space, crops it to make the code sit tighter in the layout, and the
 * scanner can no longer find the symbol's edges. Baking the margin into the SVG
 * means cropping it takes deliberate effort rather than happening by default.
 */
const QUIET_ZONE_MODULES = 4

/**
 * Default printed size. Roughly the smallest that scans reliably at arm's length
 * from a phone held over a magazine page.
 *
 * Anything under about 20mm starts failing for readers with older phones or
 * unsteady hands, which is exactly the audience least likely to try twice.
 */
export const DEFAULT_PRINT_MM = 25
export const MIN_PRINT_MM = 15

/**
 * Default printed size on a shirt.
 *
 * Fabric stretches, creases and moves while it is worn, and the code is
 * scanned from a step or two away rather than from a page in the hand. 70mm
 * keeps it readable through all three. `?size=` still overrides it.
 */
export const SHIRT_PRINT_MM = 70

/**
 * Upper bound on printed size.
 *
 * A metre is far beyond any real use - a double-page spread is about 420mm and a
 * window decal rarely passes 200 - but the size comes off a query string, and
 * without a ceiling `?size=99999` produced `width="99999mm"`: a hundred-metre
 * QR code. Harmless in a browser, and a genuinely confusing artefact if it ever
 * reached someone's layout tool.
 */
export const MAX_PRINT_MM = 1000

export type QrFormat = 'svg' | 'png'

export { isPrintSafeBaseUrl, scanUrl } from './qr-url'

/**
 * The two backgrounds a code can be drawn on.
 *
 * `#ffffff` is the printer's default and the safe one: a QR scanner needs light
 * quiet modules under the dark ones, and white guarantees the contrast whatever
 * the code lands on. `#ffffff00` is the same white with its alpha at zero, which
 * node-qrcode reads as "leave the light modules transparent" - the dark part on
 * nothing, for dropping onto a coloured layout or a photograph.
 *
 * # Transparent is not for print, and the callers say so
 *
 * A transparent code printed onto anything but a light, even ground loses the
 * contrast the quiet zone exists to guarantee, and a scanner that could read it
 * on screen fails on the page. So this is offered for placement into artwork,
 * where the designer controls what sits behind it, and the print paths keep the
 * white.
 */
export const QR_LIGHT = '#ffffff'
const LIGHT = QR_LIGHT
const TRANSPARENT_LIGHT = '#ffffff00'

/**
 * Vector, because print scales it.
 *
 * The width and height are rewritten in millimetres so the file lands in a
 * layout tool at its intended physical size instead of some arbitrary pixel
 * count that a designer then has to guess at. The viewBox is left alone, so the
 * code stays infinitely scalable if they do need a different size.
 */
export async function qrSvg(
  code: string,
  {
    siteUrl,
    sizeMm = DEFAULT_PRINT_MM,
    transparent = false,
  }: { siteUrl?: string; sizeMm?: number; transparent?: boolean } = {},
): Promise<string> {
  const svg = await QRCode.toString(scanUrl(code, siteUrl), {
    type: 'svg',
    errorCorrectionLevel: ERROR_CORRECTION,
    margin: QUIET_ZONE_MODULES,
    color: { dark: '#000000', light: transparent ? TRANSPARENT_LIGHT : LIGHT },
  })

  // Clamped at both ends, and NaN falls back rather than reaching the attribute
  // as `width="NaNmm"`.
  const requested = Number.isFinite(sizeMm) ? sizeMm : DEFAULT_PRINT_MM
  const mm = Math.min(MAX_PRINT_MM, Math.max(MIN_PRINT_MM, requested))

  return svg.replace(/^<svg([^>]*)>/, (_match, attrs: string) => {
    const kept = attrs.replace(/\s(width|height)="[^"]*"/g, '').trim()
    // Every piece is space-joined rather than concatenated. Dropping the space
    // after `<svg` yields `<svgxmlns=...`, which is served as image/svg+xml and
    // therefore parsed as strict XML - it fails to render with no useful error.
    return `<svg ${kept} width="${mm}mm" height="${mm}mm">`
  })
}

/**
 * Raster fallback, for slide decks and emails where SVG is awkward.
 *
 * Deliberately not offered as the print path. If this ends up in a magazine at
 * anything above its native size it will print soft, and nobody notices until
 * the proofs arrive.
 */
export async function qrPng(
  code: string,
  {
    siteUrl,
    pixels = 1024,
    transparent = false,
  }: { siteUrl?: string; pixels?: number; transparent?: boolean } = {},
): Promise<Buffer> {
  return QRCode.toBuffer(scanUrl(code, siteUrl), {
    type: 'png',
    errorCorrectionLevel: ERROR_CORRECTION,
    margin: QUIET_ZONE_MODULES,
    width: Math.min(4096, Math.max(64, pixels)),
    color: { dark: '#000000', light: transparent ? TRANSPARENT_LIGHT : LIGHT },
  })
}

/** Rejects anything that is not a well-formed code before it reaches the database. */
export function parseCodeParam(raw: string): string | null {
  return normalizeCode(decodeURIComponent(raw).replace(/\.(svg|png)$/i, ''))
}

/**
 * The format a file extension asks for, if it asks for one.
 *
 * `parseCodeParam` has always stripped `.svg` and `.png` so the lookup works,
 * which made the extension look supported - but nothing read it, so
 * `/qr/K3M9QP2.png` returned an SVG under a .png name. That fails in the worst
 * way for this project: the file downloads happily and only turns out to be
 * wrong inside a layout tool, possibly after it has gone to print.
 *
 * Returns null when there is no extension, so the caller keeps its own default.
 */
export function formatFromParam(raw: string): QrFormat | null {
  const match = /\.(svg|png)$/i.exec(decodeURIComponent(raw))
  const ext = match?.[1]?.toLowerCase()
  return ext === 'png' || ext === 'svg' ? ext : null
}

/**
 * The same two formats, named directly rather than as a file extension.
 *
 * `formatFromParam` above answers "what does this filename ask for" and needs
 * the dot: it exists for `/qr/K3M9QP2.png`. A query string says `?format=png`,
 * with no dot and nothing to strip, and handing that to the other function
 * returns null.
 *
 * That is not hypothetical. The export route did exactly this, and because null
 * falls back to SVG it produced an archive of SVG files for every request that
 * asked for PNG - named `.svg`, so nothing looked wrong until somebody opened
 * the zip. Two functions with distinct names is what stops the next person
 * reaching for the wrong one.
 */
export function formatFromWord(raw: string | null): QrFormat | null {
  const word = (raw ?? '').trim().toLowerCase()
  return word === 'png' || word === 'svg' ? word : null
}

/**
 * A code for an arbitrary address, as an image data URL for a screen.
 *
 * `qrSvg` and `qrPng` encode a stamp code behind the `/g/` scan route; the
 * owner's visit-confirmation code carries its own signed link, so it needs the
 * same encoder settings (level Q, four-module quiet zone, white ground) for a
 * URL that is not a stamp code. Raster, because it goes straight into an
 * `<img>` on a phone held up across a counter.
 */
export async function qrDataUrl(url: string, { pixels = 512 }: { pixels?: number } = {}) {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: ERROR_CORRECTION,
    margin: QUIET_ZONE_MODULES,
    width: Math.min(4096, Math.max(64, pixels)),
    color: { dark: '#000000', light: LIGHT },
  })
}
