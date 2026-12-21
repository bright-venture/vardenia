'use client'

import { useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useTranslations } from 'next-intl'

export function PasswordInput({
  allowReveal = true,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { allowReveal?: boolean }) {
  const [visible, setVisible] = useState(false)
  const t = useTranslations('account')
  if (!allowReveal) return <input {...props} type="password" />
  const Icon = visible ? EyeOff : Eye
  return (
    <div className="reader-password">
      <input {...props} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        aria-controls={props.id}
        aria-label={t(visible ? 'hidePassword' : 'showPassword')}
        disabled={props.disabled}
        onClick={() => setVisible(!visible)}
      >
        <Icon size={18} strokeWidth={1.6} aria-hidden />
      </button>
    </div>
  )
}
