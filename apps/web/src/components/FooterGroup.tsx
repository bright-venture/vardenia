'use client'

import { useId, useState, type ReactNode } from 'react'

/** Keep one server-rendered list for both layouts. CSS only folds it on phones. */
export function FooterGroup({
  title,
  wide,
  children,
}: {
  title: string
  wide?: boolean
  children: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div className="vd-footer-column" data-wide={wide || undefined}>
      <h3>
        <span>{title}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          {title}
          <span aria-hidden="true" />
        </button>
      </h3>
      <ul id={id}>{children}</ul>
    </div>
  )
}
