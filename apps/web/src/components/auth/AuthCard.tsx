import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Link } from '../../i18n/routing'

/** Shared sign-in shell; existing forms own authentication and validation. */
export async function AuthCard({
  mode,
  icon: Icon,
  title,
  subtitle,
  eyebrow,
  children,
}: {
  /** A lucide icon, drawn in the badge above the title. */
  icon: LucideIcon
  mode: 'sign-in' | 'sign-up' | 'forgot' | 'reset'
  title: string
  /** One line on what this account is for. */
  subtitle?: string
  /** Used by the partner screens, which have to say who they are for. */
  eyebrow?: string
  children: ReactNode
}) {
  const t = await getTranslations('account')
  const partner = Boolean(eyebrow)
  return (
    <main className="vd-auth" data-entry={mode} data-audience={eyebrow ? 'partner' : 'reader'}>
      {/* No photograph (designer, 29 Nov 2026): the form alone, centred. */}
      <div className="vd-auth-card">
        {/* Two doors, one page (designer, 29 Nov 2026): readers and business
            owners each have their own sign-in, chosen here. */}
        {mode === 'sign-in' ? (
          <nav className="vd-auth-switch" aria-label={t('audienceLabel')}>
            <Link href="/account/login" aria-current={partner ? undefined : 'page'}>
              {t('audienceCustomer')}
            </Link>
            <Link href="/partner/login" aria-current={partner ? 'page' : undefined}>
              {t('audienceBusiness')}
            </Link>
          </nav>
        ) : null}
        <div className="vd-auth-heading flex flex-col items-center text-center">
          {/*
            The badge is square with a hairline, like every other bounded thing
            on the site. `aria-hidden` because it is a picture of the page's own
            title - a screen reader announcing "log in image" before the heading
            "Sign in" says the same thing twice.
          */}
          <span
            aria-hidden
            className="vd-auth-icon border-ink-100 bg-surface-base text-gold-700 grid size-14 place-items-center rounded-md border"
          >
            <Icon className="size-6" strokeWidth={1.5} />
          </span>

          {eyebrow ? (
            <p className="text-gold-700 mt-6 font-mono text-[11px] uppercase tracking-[0.16em]">
              {eyebrow}
            </p>
          ) : null}

          <h1 className={`text-ink-900 text-3xl ${eyebrow ? 'mt-2' : 'mt-6'}`}>{title}</h1>

          {subtitle ? (
            <p className="text-ink-500 mt-3 max-w-[34ch] text-sm leading-relaxed">{subtitle}</p>
          ) : null}
        </div>

        <div className="mt-8">{children}</div>

        {/* A reader can always carry on without an account (29 Nov 2026). */}
        {!partner && (mode === 'sign-in' || mode === 'sign-up') ? (
          <p className="mt-6 text-center">
            <Link
              href="/"
              className="text-ink-500 hover:text-ink-900 text-sm underline underline-offset-4"
            >
              {t('skip')}
            </Link>
          </p>
        ) : null}
      </div>
    </main>
  )
}
