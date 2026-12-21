import type { ReactNode } from 'react'
import './customer.css'

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return <div className="reader-area">{children}</div>
}
