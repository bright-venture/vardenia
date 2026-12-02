'use client'

import { INPUT, INPUT_ERROR } from '../formStyles'

/**
 * A phone number with its country beside it (team feedback, 1 Dec 2026).
 *
 * Front end only: the value is still one string, "+961 70 123 456", exactly
 * what the field held before, so the server's phone rule (digits, spaces, +,
 * - and parentheses, 6 to 20 characters) and everything downstream are
 * unchanged. A number pasted with its own + code keeps it.
 */
const COUNTRIES = [
  ['LB', '+961'],
  ['AE', '+971'],
  ['SA', '+966'],
  ['QA', '+974'],
  ['KW', '+965'],
  ['BH', '+973'],
  ['OM', '+968'],
  ['JO', '+962'],
  ['EG', '+20'],
  ['CY', '+357'],
  ['TR', '+90'],
  ['FR', '+33'],
  ['GB', '+44'],
  ['DE', '+49'],
  ['IT', '+39'],
  ['ES', '+34'],
  ['BE', '+32'],
  ['CH', '+41'],
  ['SE', '+46'],
  ['US', '+1'],
  ['CA', '+1'],
  ['BR', '+55'],
  ['AU', '+61'],
  ['NG', '+234'],
  ['CI', '+225'],
] as const

/** Splits a stored value into its dial code and the rest. */
function split(value: string): { code: string; rest: string } {
  const v = value.trim()
  if (!v.startsWith('+')) return { code: '+961', rest: v }
  // Longest code first, so +961 is not read as +9...
  const match = [...COUNTRIES]
    .map(([, code]) => code)
    .sort((a, b) => b.length - a.length)
    .find((code) => v === code || v.startsWith(code + ' ') || v.startsWith(code))
  return match ? { code: match, rest: v.slice(match.length).trim() } : { code: '', rest: v }
}

export function PhoneWithCountry({
  id,
  name,
  value,
  onChange,
  invalid,
  describedBy,
  required,
  maxLength,
  countryLabel,
  locale,
}: {
  id: string
  name: string
  value: string
  onChange: (value: string) => void
  invalid: boolean
  describedBy?: string
  required?: boolean
  /** The whole value's limit, code included. */
  maxLength: number
  countryLabel: string
  locale: string
}) {
  const { code, rest } = split(value)
  const names = (() => {
    try {
      return new Intl.DisplayNames([locale], { type: 'region' })
    } catch {
      return null
    }
  })()
  const join = (c: string, r: string) => (r ? (c ? `${c} ${r}` : r) : '')

  return (
    <div className="mt-1.5 flex gap-2" dir="ltr">
      <select
        aria-label={countryLabel}
        className={`${INPUT} !w-auto max-w-[8.5rem] sm:max-w-[11rem] shrink-0 ${invalid ? INPUT_ERROR : ''}`}
        value={code}
        onChange={(e) => onChange(join(e.target.value, rest))}
      >
        {code === '' ? <option value="">+</option> : null}
        {COUNTRIES.map(([region, dial]) => (
          <option key={region} value={dial}>
            {(names?.of(region) ?? region) + ' ' + dial}
          </option>
        ))}
      </select>
      <input
        id={id}
        name={name}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        required={required}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        maxLength={Math.max(6, maxLength - code.length - 1)}
        className={`${INPUT} min-w-0 flex-1 ${invalid ? INPUT_ERROR : ''}`}
        value={rest}
        onChange={(e) => {
          const typed = e.target.value
          // A full international number pasted in wins over the picker.
          onChange(typed.trim().startsWith('+') ? typed : join(code, typed))
        }}
      />
    </div>
  )
}
