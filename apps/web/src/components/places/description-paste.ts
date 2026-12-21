import type { ClipboardEvent } from 'react'

/** Native maxlength silently drops the end of an oversized paste. Keep the
 * complete draft for editing and let placement validation block saving it. */
export function preserveLongPaste(
  event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>,
  update: (draft: string) => void,
) {
  const { value, selectionStart, selectionEnd, maxLength } = event.currentTarget
  if (selectionStart === null || selectionEnd === null) return
  const inserted = event.clipboardData
    .getData('text/plain')
    .replace(/\r\n?|\n|\u2028|\u2029/g, event.currentTarget.tagName === 'INPUT' ? ' ' : '\n')
  if (!inserted || value.length - (selectionEnd - selectionStart) + inserted.length <= maxLength)
    return
  event.preventDefault()
  update(value.slice(0, selectionStart) + inserted + value.slice(selectionEnd))
}
