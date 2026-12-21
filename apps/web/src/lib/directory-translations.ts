import { dirFor, isLocale, type Locale } from '@vardenia/i18n'
import { richTextToPlain, summarise } from './plain-text'
import fr from './directory-translations/fr.json'
import es from './directory-translations/es.json'
import pt from './directory-translations/pt.json'
import ru from './directory-translations/ru.json'
import zh from './directory-translations/zh.json'
import hi from './directory-translations/hi.json'
import bn from './directory-translations/bn.json'
import ur from './directory-translations/ur.json'
import examples from './directory-translations/examples.json'
import credits from './directory-translations/credits.json'

type Translation = {
  title: string
  tagline: string
  description: string
  suggestion?: string
  note?: string
  linkLabels?: string[]
}

// The same public read path serves the directory, saved places, article cards
// and metadata. Never add translated copies of URLs, identifiers or visibility.
const copies: Record<Exclude<Locale, 'en' | 'ar'>, Record<string, Translation>> = {
  fr,
  es,
  pt,
  ru,
  zh,
  hi,
  bn,
  ur,
}

export function translatedCopy(
  slug: string,
  locale: string | undefined,
  links: [string, string][],
) {
  if (!locale || !isLocale(locale) || locale === 'en' || locale === 'ar') return
  const copy = copies[locale][slug]
  if (!copy) return
  return {
    ...copy,
    meta: summarise(copy.description),
    links: links.map(([label, href], i): [string, string] => [copy.linkLabels?.[i] ?? label, href]),
  }
}

export function translatedExample(slug: string, locale: string, description: unknown) {
  if (!isLocale(locale) || !Object.hasOwn(examples.places, slug)) return
  const entry = examples.places[slug as keyof typeof examples.places]
  if (richTextToPlain(description) !== entry.source) return
  return [entry[locale], examples.notices[locale]]
}

// Preserve the original attribution, licence, links and formatting. Only the
// surrounding words are localized, and only for the matching source photograph.
export function translatedCredit(slug: string, locale: string, credit: unknown) {
  if (!isLocale(locale) || locale === 'en' || !Object.hasOwn(credits, slug)) return credit
  const labels = credits[slug as keyof typeof credits][locale]
  const node = credit as { children?: { type?: string; text?: string }[] }
  if (!node.children) return credit
  let i = 0
  return {
    ...node,
    direction: dirFor(locale),
    children: node.children.map((child) =>
      child.type === 'text' ? { ...child, text: labels[i++] ?? child.text } : child,
    ),
  }
}
