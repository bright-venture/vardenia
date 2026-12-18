import type { ClipboardEvent } from 'react'

/** Native maxlength silently drops the end of an oversized paste. Keep the
 * complete draft for editing and let placement validation block saving it. */
export function preserveLongPaste(
  event: ClipboardEvent<HTMLTextAreaElement>,
  update: (draft: string) => void,
) {
  const { value, selectionStart, selectionEnd, maxLength } = event.currentTarget
  const inserted = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
  if (!inserted || value.length - (selectionEnd - selectionStart) + inserted.length <= maxLength)
    return
  event.preventDefault()
  update(value.slice(0, selectionStart) + inserted + value.slice(selectionEnd))
}
