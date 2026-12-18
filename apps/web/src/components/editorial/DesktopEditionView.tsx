import type { ReactNode } from 'react'

/** Switch server-rendered content when the desktop layout is active. */
export function DesktopEditionView({
  desktop,
  children,
}: {
  desktop: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <div className="vd-edition-wide">{desktop}</div>
      <div className="vd-edition-small">{children}</div>
    </>
  )
}
