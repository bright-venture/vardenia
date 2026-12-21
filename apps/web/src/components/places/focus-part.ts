import { motionAllowed } from '../motion-preference'

// Start keyboard reading at the new section, not below its Next button.
// Keep the progress indicator in view and don't open a phone keyboard.
export function focusPart(form: HTMLFormElement | null) {
  const legend = form?.querySelector<HTMLElement>('[data-part]:not([hidden]) > legend')
  if (legend) {
    legend.tabIndex = -1
    legend.focus({ preventScroll: true })
  }
  form
    ?.closest('[data-place-form]')
    ?.scrollIntoView?.({ behavior: motionAllowed() ? 'smooth' : 'instant', block: 'start' })
}
