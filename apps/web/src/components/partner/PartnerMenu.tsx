'use client'

import { useId, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'

export function PartnerMenu({ label, children }: { label: string; children: ReactNode }) {
  const path = usePathname()
  const [expandedAt, setExpandedAt] = useState<string | null>(null)
  const open = expandedAt === path
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const Icon = open ? X : Menu

  return (
    <div
      className="partner-navigation"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          setExpandedAt(null)
          trigger.current?.focus()
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setExpandedAt(open ? null : path)}
      >
        <Icon size={18} aria-hidden />
        {label}
      </button>
      <div
        id={id}
        data-open={open}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a')) setExpandedAt(null)
        }}
      >
        {children}
      </div>
    </div>
  )
}
