import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'

/** One slot, including the actual category, wrapped title and description.
 * Keep the artwork, photo and QR position fixed. Use the original type when
 * possible, then tighten the gap before reducing the type proportionally.
 */
export function FittedCopy({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const frame = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const box = frame.current!
    const text = copy.current!
    function fit() {
      const available = box.getBoundingClientRect()
      if (!available.width || !available.height) return
      function fits(scale: number) {
        text.style.setProperty('--copy-scale', String(scale))
        return (
          text.getBoundingClientRect().height <= available.height &&
          text.scrollWidth <= box.clientWidth
        )
      }
      text.style.removeProperty('--copy-gap')
      // Fit the name independently before touching the body. Very wide or
      // legacy titles can still wrap instead of shrinking to an unreadable size.
      const title = text.querySelector<HTMLElement>('[data-print-title]')
      if (title) {
        text.style.setProperty('--copy-scale', '1')
        title.style.removeProperty('--title-scale')
        title.style.whiteSpace = 'nowrap'
        if (title.clientWidth && title.scrollWidth > title.clientWidth) {
          const ratio = (title.clientWidth - 1) / title.scrollWidth
          title.style.setProperty('--title-scale', String(Math.max(10 / 16, ratio)))
        }
        title.style.removeProperty('white-space')
      }
      if (fits(1)) return
      text.style.setProperty('--copy-gap', '1')
      if (fits(1)) return
      let low = 0
      let high = 1
      for (let i = 0; i < 8; i++) {
        const scale = (low + high) / 2
        if (fits(scale)) low = scale
        else high = scale
      }
      text.style.setProperty('--copy-scale', String(low))
    }
    fit()
    // Observe only the fixed frame. Changing the type never resizes it.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    observer?.observe(box)
    document.fonts?.addEventListener('loadingdone', fit)
    window.addEventListener('beforeprint', fit)
    return () => {
      observer?.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
      window.removeEventListener('beforeprint', fit)
    }
  }, [children, style])

  return (
    <div ref={frame} data-copy-frame className="min-h-0 min-w-0 flex-1 [overflow-wrap:anywhere]">
      <div ref={copy} className="flex flex-col" style={style}>
        {children}
      </div>
    </div>
  )
}
