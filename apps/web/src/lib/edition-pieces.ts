/**
 * The magazine PDF as fixed one-megabyte pieces (24 December 2026).
 *
 * The reader used to ask for byte ranges, which no CDN keeps, so every reader's
 * every piece ran the server. A numbered piece at its own address is an
 * ordinary file: it can be kept near the readers and in the browser. The bytes
 * are the PDF's own, untouched, so pages look exactly the same.
 *
 * The version is in the address, so a replaced PDF has new addresses and a kept
 * piece can never be mixed into another file. The address ends in `.bin`
 * because Cloudflare only keeps addresses with a file ending it knows.
 *
 * No server imports: the reader uses this in the browser.
 */
export const PIECE_BYTES = 1024 * 1024

export interface EditionPieces {
  /** Address of the pieces, without the number. */
  base: string
  /** The PDF's size in bytes. */
  total: number
}

interface EditionFile {
  id?: number | string | null
  updatedAt?: string | null
  filesize?: number | null
}

export function editionVersion(file: EditionFile): string | null {
  const time = Date.parse(file.updatedAt ?? '')
  return file.id != null && Number.isFinite(time) ? `${file.id}-${time.toString(36)}` : null
}

export function editionPieces(slug: string, file: EditionFile): EditionPieces | null {
  const version = editionVersion(file)
  const total = file.filesize
  if (!version || !total || !Number.isSafeInteger(total) || total <= 0) return null
  return { base: `/read/issue/${encodeURIComponent(slug)}/pieces/${version}`, total }
}

/** `12.bin` is piece 12; anything else is not a piece. */
export function pieceNumber(name: string): number | null {
  const match = /^(0|[1-9]\d{0,3})\.bin$/.exec(name)
  return match ? Number(match[1]) : null
}
