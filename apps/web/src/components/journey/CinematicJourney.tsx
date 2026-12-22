'use client'
import { Caveat } from 'next/font/google'
import { filmSources } from '../../lib/film'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Image as PhotoIcon,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { EditionRegions, editionLabel } from './EditionRegions'
import { GOVERNORATES } from '@vardenia/core/regions'
import { startTransition, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { dirFor } from '@vardenia/i18n'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { Link } from '../../i18n/routing'
import { useJourneyMotion } from './browser-state'
import { Coordinates } from './Coordinates'
import { GeographicMap } from './GeographicMap'
import { mapPosition } from './map-projection'
import { useCityAutoplay } from './useCityAutoplay'
import { mountPinnedPhotos } from './pinned-physics'
import { PinnedScenicPhoto } from './PinnedScenicPhoto'
import { useDesktopViewport, useHomeEdition } from '../editorial/useDesktopEdition'
import {
  DESTINATIONS,
  destinationHref,
  sceneDirectoryFor,
  FEATURED_DESTINATIONS,
  matchesFeeling,
  type FeaturedDestination,
  routePath,
  SCENE_PHOTOS,
  type Destination,
  type Feeling,
  type ScenePhoto,
} from './destinations'
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n))
const assets = '/journey/'
// The homepage leaves Raouche out (team, 3 Dec 2026); the rest of the site keeps it.
const HOME_DESTINATIONS = DESTINATIONS.filter((d) => d.id !== 'beirut')
// The photographs on the "Leave room for a detour" postcards.
const POSTCARD_PHOTOS: Record<string, { file: string; alt: string }> = {
  byblos: { file: 'postcard-byblos.webp', alt: 'The old harbour and sea castle of Byblos' },
  bsharri: { file: 'postcard-bsharri.webp', alt: 'Bsharri village on the mountainside' },
  baalbek: { file: 'postcard-baalbek.webp', alt: 'The Temple of Bacchus at Baalbek' },
  tyre: { file: 'postcard-tyre.webp', alt: 'A colourful alley in Tyre' },
  'deir-el-qamar': {
    file: 'deir-el-qamar-village.webp',
    alt: 'Stone houses and red roofs of Deir el Qamar in the evening light',
  },
  broummana: { file: 'postcard-broummana.webp', alt: 'A flowered stone house in Broummana' },
}
// The film from the media bucket when storage is configured; see lib/film.
const FILM_SOURCES = filmSources(process.env.NEXT_PUBLIC_FILM_BASE)
const captionFont = Caveat({
  weight: '500',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-home-handwriting',
})

export function CinematicJourney({
  locale,
  directory,
  connection,
  booklet,
  directoryShown = true,
}: {
  locale: Locale
  directory: ReactNode
  connection: ReactNode
  booklet: ReactNode
  directoryShown?: boolean
}) {
  const t = useTranslations('journey'),
    root = useRef<HTMLDivElement>(null),
    film = useRef<HTMLVideoElement>(null)
  const userPaused = useRef(false)
  // Pressed Play themselves, which overrides holding the film back on a slow line.
  const userStarted = useRef(false)
  const postcards = useRef<HTMLDivElement>(null)
  const [motion, toggleMotion, systemReduced] = useJourneyMotion(),
    [playing, setPlaying] = useState(false),
    [failed, setFailed] = useState(false),
    // The film starts muted: phones and tablets only let a page play sound
    // after a tap. The Sound button is that tap (5 December 2026).
    [sound, setSound] = useState(false)
  const homeEdition = useHomeEdition()
  const citiesShown = !homeEdition
  useEffect(() => {
    const host = root.current
    if (!host || !motion || !homeEdition) return
    return mountPinnedPhotos(host)
  }, [motion, homeEdition])
  const [feeling, setFeeling] = useState<Feeling>('all'),
    [active, setActive] = useState<string>('batroun-harbour')
  const interestBar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const bar = interestBar.current
    const current = bar?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
    if (!bar || !current || typeof ResizeObserver === 'undefined') return
    const position = () => {
      bar.style.setProperty(
        '--interest-x',
        `${current.offsetLeft + current.offsetWidth / 2 - 10}px`,
      )
      bar.style.setProperty('--interest-y', `${current.offsetTop + current.offsetHeight - 6}px`)
    }
    const observer = new ResizeObserver(position)
    observer.observe(bar)
    bar.querySelectorAll('button').forEach((button) => observer.observe(button))
    position()
    return () => observer.disconnect()
  }, [feeling])
  const [cityIndex, setCityIndex] = useState(2)
  const cityRoot = useRef<HTMLElement>(null)
  const [cityHover, setCityHover] = useState(false)
  const [cityFocus, setCityFocus] = useState(false)
  const advanceCity = useCallback(() => {
    setCityIndex((old) => (old + 1) % HOME_DESTINATIONS.length)
  }, [])
  useCityAutoplay(
    cityRoot,
    citiesShown && motion && !cityHover && !cityFocus,
    advanceCity,
    cityIndex,
  )
  const city = HOME_DESTINATIONS[cityIndex]!
  const [flipped, setFlipped] = useState<string[]>([]),
    [pointerMotion, setPointerMotion] = useState(true)
  // The photo face opens on hover or tap in the enhanced layout.
  const desktopPostcards = homeEdition
  const wideViewport = useDesktopViewport()
  const mobilePostcards = homeEdition && !wideViewport
  function browsePostcards(direction: number, animate: boolean) {
    const rail = postcards.current
    if (!rail) return
    const [first, second] = rail.children
    const distance =
      mobilePostcards && first && second
        ? second.getBoundingClientRect().left - first.getBoundingClientRect().left
        : (dirFor(locale) === 'rtl' ? -1 : 1) * rail.clientWidth * 0.85
    rail.scrollBy({
      left: direction * distance,
      behavior: motion && animate ? 'smooth' : 'instant',
    })
  }
  const [hoveredPostcard, setHoveredPostcard] = useState<string | null>(null)
  const [focusedPostcard, setFocusedPostcard] = useState<string | null>(null)
  const ar = locale === 'ar',
    name = (p: Destination | ScenePhoto | FeaturedDestination) =>
      'themes' in p ? t(`featuredPlaces.${p.id}.name`) : ar ? p.ar : p.name,
    region = (p: Destination | FeaturedDestination) => {
      const edition = GOVERNORATES.find(
        (g) => g.slug === p.where || g.cities.some((d) => d.slug === p.where),
      )
      return edition ? editionLabel(edition, ar) : name(p)
    }
  const body = (p: Destination) => t(`${p.id}Body` as 'byblosBody')
  const shown = FEATURED_DESTINATIONS.filter((p) => matchesFeeling(p, feeling))
  const available = shown
  const place = available.find((p) => p.id === active) || available[0]
  /**
   * The film waits for the page. It is 9 MB, and started with the page it
   * took the bandwidth the hero photograph needed, so the first view took
   * seconds to appear. The photograph (also the poster) shows at once; the
   * film begins once the page has loaded and the browser is idle.
   */
  const [pageReady, setPageReady] = useState(false)
  const [poster, setPoster] = useState<string | undefined>(undefined)
  useEffect(() => {
    let cancelled = false
    const ready = () => {
      const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 200))
      idle(() => {
        if (cancelled) return
        // A transition, so React may pause this re-render of the whole page
        // to answer a tap: it switches on photographs, not anything urgent.
        startTransition(() => {
          setPageReady(true)
          setPoster(
            assets +
              (window.matchMedia('(max-width:700px)').matches
                ? 'hero-film-poster-m.webp'
                : 'hero-film-poster.webp'),
          )
        })
      })
    }
    if (document.readyState === 'complete') ready()
    else window.addEventListener('load', ready, { once: true })
    return () => {
      cancelled = true
      window.removeEventListener('load', ready)
    }
  }, [])
  /**
   * The city slider's photographs, fetched as they are needed: the current
   * city and the next one, so the crossfade always has its picture ready, and
   * none before the page has loaded. All six used to sit in the slider at once,
   * near enough the first screen for the browser to fetch every one of them
   * (about 1.8 MB) while the hero was still loading. The city just left stays
   * too, so it can fade out; one seen earlier comes back from the cache.
   */
  const [shownCity, setShownCity] = useState(cityIndex)
  const [leavingCity, setLeavingCity] = useState<number | null>(null)
  if (shownCity !== cityIndex) {
    // Adjusting state while rendering, React's pattern for "remember the
    // previous value": no effect, no extra commit.
    setLeavingCity(shownCity)
    setShownCity(cityIndex)
  }
  const cityLoaded =
    pageReady && citiesShown
      ? [leavingCity, cityIndex, (cityIndex + 1) % HOME_DESTINATIONS.length]
          .filter((index): index is number => index !== null)
          .map((index) => HOME_DESTINATIONS[index]!.id)
      : []
  useEffect(() => {
    const el = film.current
    if (!el || !pageReady) return
    let inView = false,
      cancelled = false
    /**
     * Not on its own on a connection that cannot afford it. The phone cut is
     * 3 MB, which on a slow line or with Data Saver on is most of what the
     * visit costs. The photograph stays, and the film's own Play button still
     * works for anyone who wants it.
     */
    const link = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection
    const thrifty =
      link?.saveData === true || ['slow-2g', '2g', '3g'].includes(link?.effectiveType ?? '')
    const play = () => {
      if (thrifty && !userStarted.current) return
      if (motion && !failed && inView && !document.hidden && !userPaused.current)
        void el.play().catch(() => {
          if (!cancelled) setPlaying(false)
        })
      else el.pause()
    }
    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? false
        play()
      },
      { threshold: 0.15 },
    )
    observer.observe(el)
    document.addEventListener('visibilitychange', play)
    return () => {
      cancelled = true
      observer.disconnect()
      document.removeEventListener('visibilitychange', play)
      el.pause()
    }
  }, [motion, failed, pageReady])
  useEffect(() => {
    const host = root.current
    if (!host) return
    const hero = host.querySelector<HTMLElement>('.vd-hero')!,
      heroTrack = host.querySelector<HTMLElement>('.vd-hero-track')!,
      landscape = host.querySelector<HTMLElement>('.vd-landscape')!,
      path = host.querySelector<SVGPathElement>('.vd-route-progress')!,
      pin = host.querySelector<SVGSVGElement>('.vd-journey-pin')!,
      route = host.querySelector<SVGSVGElement>('.vd-route')!
    let frame = 0,
      dirty = true,
      heroStickyTop = 0,
      stops: { at: number; radius: number }[] = [],
      box = { x: 0, y: 0, width: 1, height: 1 }
    const phone = window.matchMedia('(max-width: 700px)')
    // Some browsers and bots give the route an SVG path without the geometry
    // methods (Sentry JAVASCRIPT-NEXTJS-H, 5 Dec 2026). Then the line stays
    // drawn in full and the pin stays put; the rest of the scroll still runs.
    const drawable =
      typeof path?.getTotalLength === 'function' && typeof path.getPointAtLength === 'function'
    const length = drawable ? path.getTotalLength() : 0
    if (drawable) path.style.strokeDasharray = String(length)
    const measure = () => {
      // The approved overlay header lets the hero begin at zero. Measure its
      // actual sticky position so phones do not begin partway through the fade.
      heroStickyTop = citiesShown
        ? innerWidth < 701
          ? 70
          : 80
        : Number.parseFloat(getComputedStyle(hero).top) || 0
      const r = route.getBoundingClientRect(),
        p = landscape.getBoundingClientRect(),
        den = Math.max(1, landscape.offsetHeight - 380)
      box = { x: r.left - p.left, y: r.top - p.top, width: r.width, height: r.height }
      const positions = [...host.querySelectorAll<HTMLElement>('.vd-scene-photo')]
        .map((el) => {
          let y = 0,
            node: HTMLElement | null = el
          while (node && node !== landscape) {
            y += node.offsetTop
            node = node.offsetParent as HTMLElement | null
          }
          return clamp((y + el.offsetHeight * 0.5 + innerHeight * 0.15 - 240) / den)
        })
        .filter((p) => p > 0.03 && p < 0.97)
        .sort((a, b) => a - b)
      stops = positions.map((at, i) => ({
        at,
        radius: Math.min(
          0.045,
          (at - (positions[i - 1] ?? 0)) * 0.3,
          ((positions[i + 1] ?? 1) - at) * 0.3,
        ),
      }))
      dirty = false
    }
    const update = () => {
      frame = 0
      if (dirty) measure()
      const mobileFilm = phone.matches
      const hr = heroTrack.getBoundingClientRect(),
        p =
          motion && !mobileFilm
            ? clamp(
                (heroStickyTop - hr.top) / Math.max(1, heroTrack.offsetHeight - hero.offsetHeight),
              )
            : 0
      hero.style.setProperty('--vd-copy-out', String(clamp((p - 0.08) / 0.38)))
      hero.style.setProperty('--vd-bridge-in', String(clamp((p - 0.45) / 0.35)))
      hero.style.setProperty('--vd-film-scale', String(1 + p * 0.07))
      const copy = hero.querySelector<HTMLElement>('.vd-hero-copy')!,
        bridge = hero.querySelector<HTMLElement>('.vd-hero-bridge')!
      copy.inert = p > 0.45
      bridge.inert = !mobileFilm && p < 0.65
      bridge.setAttribute('aria-hidden', String(bridge.inert))
      const lr = landscape.getBoundingClientRect()
      let progress = motion
        ? clamp((innerHeight * 0.65 - lr.top - 240) / Math.max(1, landscape.offsetHeight - 380))
        : 1
      const stop = stops.find((s) => Math.abs(progress - s.at) < s.radius)
      if (stop) {
        const d = progress - stop.at,
          u = d / stop.radius
        progress -= d * (1 - u * u) ** 2
      }
      if (drawable) {
        path.style.strokeDashoffset = String(length * (1 - progress))
        const point = path.getPointAtLength(length * progress)
        pin.style.transform = `translate(${box.x + (point.x / 1000) * box.width}px,${box.y + (point.y / 2400) * box.height}px) translate(-50%,-95.2381%)`
      }
      host.querySelectorAll<HTMLElement>('[data-vd-parallax]').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.bottom < -200 || r.top > innerHeight + 200) return
        const shift = motion
          ? clamp((innerHeight * 0.5 - r.top - r.height * 0.5) / innerHeight, -1, 1) *
            Number(el.dataset.vdParallax)
          : 0
        el.style.setProperty('--vd-photo-travel', `${shift}px`)
      })
    }
    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(update)
      },
      resize = () => {
        dirty = true
        schedule()
      }
    const reveals = [...host.querySelectorAll<HTMLElement>('[data-vd-reveal]')]
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.remove('vd-pending')
            observer.unobserve(e.target)
          }
        }),
      { threshold: 0.08 },
    )
    if (motion)
      reveals.forEach((el, i) => {
        if (el.getBoundingClientRect().top > innerHeight) {
          el.classList.add('vd-reveal', 'vd-pending')
          el.style.transitionDelay = (i % 3) * 65 + 'ms'
        }
        observer.observe(el)
      })
    else reveals.forEach((el) => el.classList.remove('vd-pending'))
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', resize)
    window.addEventListener('load', resize)
    const observerSize = new ResizeObserver(resize)
    observerSize.observe(landscape)
    void document.fonts.ready.then(resize)
    // In the next frame rather than now: measuring forces a full layout, and
    // doing it here put that layout inside the page's start-up work, the time
    // a phone cannot respond to a tap. One frame later is soon enough: the page
    // was already painted from the server, and at the top nothing this sets has
    // moved yet.
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      observerSize.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', resize)
      window.removeEventListener('load', resize)
      reveals.forEach((el) => el.classList.remove('vd-pending'))
    }
  }, [motion, citiesShown])
  // Phones and tablets (designer, 1 Dec 2026): the featured destinations as
  // one strip you swipe, every slide the same shape. The map pins and the
  // interest chips still drive it; swiping moves the active place.
  const strip = useRef<HTMLDivElement>(null)
  const stripLock = useRef(0)
  useEffect(() => {
    const el = strip.current
    const i = available.findIndex((p) => p.id === place?.id)
    const slide = el?.children[i] as HTMLElement | undefined
    if (!el || !slide) return
    const left = slide.offsetLeft - ((el.children[0] as HTMLElement)?.offsetLeft ?? 0)
    if (Math.abs(el.scrollLeft - left) < 4) return
    stripLock.current = Date.now()
    el.scrollTo({ left, behavior: motion ? 'smooth' : 'instant' })
  }, [place?.id, feeling, motion]) // eslint-disable-line react-hooks/exhaustive-deps
  const onStripScroll = () => {
    const el = strip.current
    if (!el || el.clientWidth === 0 || Date.now() - stripLock.current < 700) return
    const slide = el.children[0] as HTMLElement | undefined
    const step = slide ? slide.offsetWidth + 12 : el.clientWidth
    const at = Math.min(
      available.length - 1,
      Math.max(0, Math.round(Math.abs(el.scrollLeft) / step)),
    )
    const next = available[at]
    if (next && next.id !== place?.id) {
      setPointerMotion(false)
      setActive(next.id)
    }
  }
  const cycle = (direction: number, pointer: boolean) => {
    setPointerMotion(pointer)
    const i = available.findIndex((p) => p.id === place?.id)
    const next = available[(i + direction + available.length) % available.length]
    if (next) setActive(next.id)
  }
  /*
   * A postcard's picture from the start, held back by the browser's own lazy
   * loading: the postcards are far below the first screen. Waiting for
   * `pageReady` as the photographs above do left these blank grey on phones: in
   * some browser states the picture never arrived, or arrived while the row was
   * off screen and was never drawn (10 November 2026). Linked to the directory
   * by the caller, unless the directory is hidden.
   */
  const postcardImage = (p: Destination) => {
    const own = POSTCARD_PHOTOS[p.id]
    const file = own ? own.file : p.image
    return (
      <img
        src={assets + file}
        srcSet={`${assets + file.replace('.webp', '-m.webp')} 640w, ${assets + file} 1600w`}
        sizes="(max-width:700px) calc(100vw - 72px), 31vw"
        alt={own ? own.alt : p.alt}
        width="1600"
        height="1200"
        loading="lazy"
      />
    )
  }
  // A scene's own photograph (SCENE_PHOTOS) or a destination's.
  const scenePhoto = (id: string, extra: string, shift: number) => {
    const p: ScenePhoto = SCENE_PHOTOS[id] ?? DESTINATIONS.find((d) => d.id === id)!
    if (homeEdition)
      return (
        <PinnedScenicPhoto
          photo={p}
          label={name(p)}
          className={extra}
          ready={pageReady}
          interactive={motion}
          href={directoryShown ? sceneDirectoryFor(id, locale) : undefined}
          dragLabel={
            directoryShown
              ? [t('explorePlace', { name: name(p) }) + '.', motion && t('dragPhoto')]
                  .filter(Boolean)
                  .join(' ')
              : name(p)
          }
        />
      )
    return (
      <figure className={`vd-scene-photo ${extra}`} data-vd-parallax={shift} data-vd-reveal>
        <div className="vd-scene-image">
          <img
            src={pageReady ? assets + p.image : undefined}
            srcSet={
              pageReady
                ? `${assets + p.image.replace('.webp', '-m.webp')} 640w, ${assets + p.image} 1600w`
                : undefined
            }
            sizes="auto, (max-width:700px) calc(100vw - 48px), 60vw"
            alt={p.alt}
            width="1600"
            height="1200"
            loading="lazy"
          />
          <Coordinates place={p} enabled={motion} label={name(p)} />
        </div>
        <figcaption>{name(p)}</figcaption>
      </figure>
    )
  }
  // No "Everywhere" chip (designer, 29 Nov 2026): every place shows until a
  // feeling is picked, and pressing the picked one again shows them all.
  const feelings = [
    ['coast', t('coast')],
    ['mountain', t('mountain')],
    ['heritage', t('heritage')],
    ['nature', t('nature')],
    ['villages', t('villages')],
    ['harbours', t('harbours')],
    ['sunsets', t('sunsets')],
  ] as const
  return (
    <div
      ref={root}
      data-vd-pointer={pointerMotion}
      className={`vd-home ${captionFont.variable} ${motion ? '' : 'vd-motion-off'}`}
    >
      <section className="vd-hero-track" aria-label={t('heroA')}>
        <div className="vd-hero">
          <div className="vd-hero-media">
            {/*
             * A phone gets its own crop of the photograph. The hero fills a tall
             * screen, so a phone only ever showed the middle of the 1600x1200
             * landscape file - and still downloaded all of it, 172 KB, as the
             * largest thing on its first screen. The crop is that middle, 720x1200,
             * at half the weight. Same breakpoint as the phone cut of the film.
             */}
            {/*
             * Asked for at the very top of the page, before the stylesheets and
             * fonts, each crop only where its <source> would choose it. React
             * moves these links into <head>. The photograph is the largest
             * thing on the first screen, and without this a phone started it
             * almost two seconds in (Lighthouse, 10 November 2026).
             */}
            <link
              rel="preload"
              as="image"
              href={assets + 'hero-film-poster-m.webp'}
              media="(max-width:700px)"
              fetchPriority="high"
            />
            <link
              rel="preload"
              as="image"
              href={assets + 'hero-film-poster.webp'}
              media="(min-width:701px)"
              fetchPriority="high"
            />
            <picture>
              <source media="(max-width:700px)" srcSet={assets + 'hero-film-poster-m.webp'} />
              <img
                src={assets + 'hero-film-poster.webp'}
                // The film's own first frame (5 December 2026): the film then
                // takes over without a visible change. It was a Byblos photo,
                // which swapped to the film a moment after the page loaded.
                alt="The opening of the Vardenia film"
                width="1600"
                height="900"
                fetchPriority="high"
              />
            </picture>
            {!failed && (
              <video
                ref={film}
                // Set once mounted, to the same crop the <picture> chose: a
                // poster cannot follow a media query, and the desktop file as
                // a phone's poster downloaded the 172 KB photograph after all.
                // Until then the photograph underneath shows through.
                poster={poster}
                muted
                playsInline
                loop
                preload="none"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onError={(event) => {
                  /**
                   * Only a real failure hides the film. A <source> the browser
                   * skips because its media query does not match - the phone
                   * cut, on any screen wider than 700px - also fires `error`,
                   * and React hands it up to this handler. Treating that as a
                   * failure removed the film for every desktop visitor while
                   * the desktop source was loading perfectly well. So it counts
                   * only when the video itself errs, or no source is left.
                   */
                  const video = event.currentTarget
                  if (
                    event.target === video ||
                    video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
                  ) {
                    setFailed(true)
                  }
                }}
                aria-label={t('filmLabel')}
              >
                <source src={FILM_SOURCES.mobile} type="video/mp4" media="(max-width:700px)" />
                <source src={FILM_SOURCES.desktop} type="video/mp4" />
              </video>
            )}
          </div>
          <div className="vd-hero-shade" />
          <div className="vd-hero-copy">
            <h1>
              {t('heroA')}
              <br />
              {t('heroB')}
            </h1>
            <p>{t('heroBody')}</p>
            <a className="vd-button vd-button-light" href="#ways">
              {t('begin')}
            </a>
          </div>
          <div className="vd-hero-bridge" aria-hidden>
            <h2>
              {t('bridgeA')} <br />
              {t('bridgeB')}
            </h2>
            {/* Designer, 29 Nov 2026: copy sits under the heading; the
                "Let the coast lead you" button was removed. */}
            <div>
              <p>{t('bridgeBody')}</p>
            </div>
          </div>
          <details
            className="vd-film-controls"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.preventDefault()
                event.currentTarget.open = false
                event.currentTarget.querySelector('summary')?.focus({ preventScroll: true })
              }
            }}
          >
            <summary>
              {homeEdition && <Play size={13} fill="currentColor" strokeWidth={0} aria-hidden />}
              {t('film')}
              {homeEdition && <ChevronDown className="vd-film-chevron" size={14} aria-hidden />}
            </summary>
            <div>
              {!failed && (
                <button
                  onClick={() => {
                    const v = film.current
                    if (!v) return
                    if (v.paused) {
                      userPaused.current = false
                      userStarted.current = true
                      void v.play().catch(() => setFailed(true))
                    } else {
                      userPaused.current = true
                      v.pause()
                    }
                  }}
                >
                  {playing ? t('pause') : t('play')}
                </button>
              )}
              <button aria-pressed={motion} disabled={systemReduced} onClick={toggleMotion}>
                {motion ? t('motionOn') : t('motionOff')}
              </button>
            </div>
          </details>
          {!failed && (
            <button
              type="button"
              className="vd-film-sound"
              aria-pressed={sound}
              onClick={() => {
                const v = film.current
                if (!v) return
                const on = !sound
                v.muted = !on
                setSound(on)
                // Asking for sound is asking for the film: play it if it waits
                // (motion off, a slow line, or paused), inside this same tap.
                if (on && v.paused) {
                  userPaused.current = false
                  userStarted.current = true
                  void v.play().catch(() => {
                    v.muted = true
                    setSound(false)
                  })
                }
              }}
            >
              {sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
              {t('sound')}
            </button>
          )}
          <a className="vd-hero-next" href="#ways" aria-label={t('begin')}>
            {homeEdition ? <ArrowDown size={28} strokeWidth={1.4} aria-hidden /> : '↓'}
          </a>
        </div>
      </section>
      <section className="vd-landscape" id="ways" aria-labelledby="vd-ways-title">
        <div className="vd-landscape-map">
          <GeographicMap />
        </div>
        <svg className="vd-route" viewBox="0 0 1000 2400" preserveAspectRatio="none" aria-hidden>
          <path className="vd-route-base" d={routePath} />
          <path className="vd-route-progress" d={routePath} />
        </svg>
        <svg className="vd-journey-pin" viewBox="-16 -40 32 42" aria-hidden>
          <path d="M0 0C-3-6-14-16-14-24a14 14 0 1 1 28 0C14-16 3-6 0 0Z" />
          <circle cx="0" cy="-24" r="5" />
        </svg>
        <div className="vd-journey-intro">
          <h2 id="vd-ways-title" data-vd-reveal>
            {t('introA')}
            <br />
            {t('introB')}
          </h2>
          {/* "Follow the shoreline…" removed at the designer's request, 29 Nov 2026. */}
        </div>
        <div className="vd-trip-scene vd-coast-scene">
          {scenePhoto('beirut-downtown', 'vd-photo-coast', 18)}
          <div className="vd-scene-copy">
            <h3 data-vd-reveal>
              {t('coastA')}
              <br />
              {t('coastB')}
            </h3>
            <p data-vd-reveal>{t('coastBody')}</p>
            {(locale === 'en' || directoryShown) && (
              <Link className="vd-button" href={sceneDirectoryFor('beirut-downtown', locale)}>
                {t('coastLink')}
              </Link>
            )}
          </div>
          {scenePhoto('arz', 'vd-photo-city', -12)}
        </div>
        <div className="vd-trip-scene vd-mountain-scene">
          <div className="vd-scene-copy">
            <h3 data-vd-reveal>
              {t('mountainA')}
              <br />
              {t('mountainB')}
            </h3>
            <p data-vd-reveal>{t('mountainBody')}</p>
            {(locale === 'en' || directoryShown) && (
              <Link className="vd-button" href={sceneDirectoryFor('byblos-harbour', locale)}>
                {t('mountainLink')}
              </Link>
            )}
          </div>
          {scenePhoto('byblos-harbour', 'vd-photo-mountain', 20)}
          {scenePhoto('deir-el-qamar', 'vd-photo-village', -10)}
        </div>
        <p className="vd-journey-outro" data-vd-reveal>
          {t('outro')}
          {!homeEdition && (
            <>
              <br />
              <a href="#stone" aria-label={t('citySlider')}>
                ↓
              </a>
            </>
          )}
        </p>
      </section>
      {citiesShown && (
        <section
          ref={cityRoot}
          className="vd-stone vd-city-slider"
          id="stone"
          aria-label={t('citySlider')}
          aria-roledescription="carousel"
          data-city-motion={motion}
          onPointerDownCapture={() => setCityHover(true)}
          onPointerUpCapture={() => setCityHover(false)}
          onPointerCancel={() => setCityHover(false)}
          onFocusCapture={() => setCityFocus(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setCityFocus(false)
          }}
        >
          <div className="vd-stone-image vd-city-images" aria-hidden>
            {HOME_DESTINATIONS.filter((p) => cityLoaded.includes(p.id)).map((p) => (
              <img
                key={p.id}
                className={p.id === city.id ? 'vd-city-current' : ''}
                src={assets + p.image}
                srcSet={`${assets + p.image.replace('.webp', '-m.webp')} 640w, ${assets + p.image} 1600w`}
                sizes="100vw"
                alt=""
                width="1600"
                height="1200"
                loading="lazy"
              />
            ))}
          </div>
          <div className="vd-stone-shade" />
          <GeographicMap className="vd-stone-map" />
          <div
            className="vd-stone-copy"
            aria-live={cityFocus ? 'polite' : 'off'}
            aria-atomic="true"
          >
            <h2>{name(city)}</h2>
            <p>{city.id === 'baalbek' ? t('stoneBody') : body(city)}</p>
            {directoryShown ? (
              <Link
                className="vd-button vd-button-light"
                href={destinationHref(city, locale)}
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'touch') setCityHover(true)
                }}
                onPointerLeave={() => setCityHover(false)}
              >
                {t('explore')}
              </Link>
            ) : null}
          </div>
          <Coordinates
            key={city.id}
            className="vd-stone-coordinates"
            place={city}
            enabled={motion}
            label={name(city)}
          />
        </section>
      )}
      <section className="vd-atlas" id="destinations">
        {directoryShown && !homeEdition ? (
          <EditionRegions title={t('editionRegions')} arabic={ar} />
        ) : null}
        <div
          className="vd-destination-stage"
          role="group"
          aria-labelledby="vd-featured-destinations-title"
        >
          <div className="vd-destination-images" aria-hidden>
            {FEATURED_DESTINATIONS.map((p) => (
              <img
                key={p.id}
                src={pageReady ? assets + p.image : undefined}
                alt=""
                width="1600"
                height="1200"
                loading="lazy"
                className={place?.id === p.id ? 'vd-current' : ''}
              />
            ))}
          </div>
          <div className="vd-destination-shade" />
          <div className="vd-destination-toolbar">
            {/* Designer, 29 Nov 2026: the heading lives inside the photo
                section, with "Featured destinations" as its subtitle. The
                "You've followed a feeling" line was removed. */}
            <div className="vd-destination-heading">
              <h2 data-vd-reveal>
                {t('atlasA')}
                {locale === 'zh' ? '' : ' '}
                {t('atlasB')}
              </h2>
              <h3 className="vd-featured-destinations-title" id="vd-featured-destinations-title">
                {t('featuredDestinations')}
              </h3>
            </div>
            <div ref={interestBar} className="vd-feelings" role="group" aria-label={t('atlasB')}>
              {feelings.map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={feeling === key}
                  onClick={(e) => {
                    setPointerMotion(e.detail > 0)
                    e.currentTarget.scrollIntoView?.({
                      behavior: motion ? 'smooth' : 'instant',
                      block: 'nearest',
                      inline: 'nearest',
                    })
                    setFeeling(feeling === key ? 'all' : key)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="vd-destination-map">
            <div
              className="vd-map-pins"
              onClick={(event) => {
                if ((event.target as Element).closest('button')) return
                const box = event.currentTarget.getBoundingClientRect()
                const x = ((event.clientX - box.left) / box.width) * 100
                const y = ((event.clientY - box.top) / box.height) * 100
                const nearest = [...FEATURED_DESTINATIONS].sort((a, b) => {
                  const pa = mapPosition(a),
                    pb = mapPosition(b)
                  return (pa.x - x) ** 2 + (pa.y - y) ** 2 - ((pb.x - x) ** 2 + (pb.y - y) ** 2)
                })[0]!
                setPointerMotion(true)
                setFeeling('all')
                setActive(nearest.id)
              }}
            >
              <GeographicMap />
              {FEATURED_DESTINATIONS.map((p) => (
                <button
                  key={p.id}
                  aria-label={`${region(p)} · ${name(p)}`}
                  aria-pressed={place?.id === p.id}
                  style={{
                    left: mapPosition(p).x + '%',
                    top: mapPosition(p).y + '%',
                  }}
                  onClick={(e) => {
                    setPointerMotion(e.detail > 0)
                    setFeeling('all')
                    setActive(p.id)
                  }}
                >
                  <span />
                  {/* Match the place title beside the map. */}
                  <span className="vd-map-city-label">{name(p)}</span>
                </button>
              ))}
            </div>
          </div>
          <div
            className="vd-dest-strip"
            ref={strip}
            onScroll={onStripScroll}
            role="group"
            aria-roledescription="carousel"
            aria-label={t('featuredDestinations')}
            tabIndex={0}
          >
            {available.map((p, index) => (
              <article
                key={p.id}
                className="vd-dest-slide"
                aria-roledescription="slide"
                aria-label={`${index + 1} / ${available.length}`}
              >
                <img
                  src={pageReady ? assets + p.image : undefined}
                  alt=""
                  width="1600"
                  height="1200"
                  loading="lazy"
                />
                <div className="vd-dest-slide-text">
                  <p className="vd-destination-region">{region(p)}</p>
                  <h3>{name(p)}</h3>
                  <p className="vd-dest-slide-body">{t(`featuredPlaces.${p.id}.body`)}</p>
                  {directoryShown ? (
                    <Link className="vd-button vd-button-light" href={destinationHref(p, locale)}>
                      {t('explore')}
                    </Link>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
          {place && (
            <div className="vd-atlas-details" key={place.id} aria-live="polite">
              {homeEdition ? (
                <>
                  <p className="vd-destination-region">{region(place)}</p>
                  <h3>{name(place)}</h3>
                </>
              ) : (
                <>
                  <h3>{region(place)}</h3>
                  <p className="vd-destination-name">{name(place)}</p>
                </>
              )}
              {place.id !== 'barouk-reservoir' && (
                <Coordinates
                  place={place}
                  enabled={!homeEdition && motion && pointerMotion}
                  className="vd-destination-coordinates"
                />
              )}
              <p className="vd-destination-description">{t(`featuredPlaces.${place.id}.body`)}</p>
              <div className="vd-destination-actions">
                {directoryShown ? (
                  <Link className="vd-button vd-button-light" href={destinationHref(place, locale)}>
                    {t('explore')}
                  </Link>
                ) : null}
                {/* Phones and tablets (designer, 1 Dec 2026): plain arrows
                    beside Explore. Only "next" at first; "previous" shows
                    once the reader has moved on from the first place. */}
                {available.length > 1 ? (
                  <span className="vd-dest-arrows">
                    {available.findIndex((p) => p.id === place.id) > 0 ? (
                      <button
                        type="button"
                        aria-label={t('previous')}
                        onClick={(e) => cycle(-1, e.detail > 0)}
                      >
                        <ArrowLeft aria-hidden size={22} className="mx-auto rtl:-scale-x-100" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label={t('next')}
                      onClick={(e) => cycle(1, e.detail > 0)}
                    >
                      <ArrowRight aria-hidden size={22} className="mx-auto rtl:-scale-x-100" />
                    </button>
                  </span>
                ) : null}
              </div>
            </div>
          )}
          <div className="vd-destination-navigation">
            <span aria-live="polite" dir="ltr">
              {place
                ? `${available.findIndex((p) => p.id === place.id) + 1} / ${available.length}`
                : ''}
            </span>
            <div>
              <button
                aria-label={t('previous')}
                disabled={available.length < 2}
                onClick={(e) => cycle(-1, e.detail > 0)}
              >
                <ArrowLeft aria-hidden size={22} className="mx-auto rtl:-scale-x-100" />
              </button>
              <button
                aria-label={t('next')}
                disabled={available.length < 2}
                onClick={(e) => cycle(1, e.detail > 0)}
              >
                <ArrowRight aria-hidden size={22} className="mx-auto rtl:-scale-x-100" />
              </button>
            </div>
          </div>
        </div>
      </section>
      <section className="vd-detours" id="discover" data-desktop-postcards={desktopPostcards}>
        <div className="vd-section-heading">
          {/* One wide line instead of a forced break: the heading read as a
              narrow four-line stack beside the copy. */}
          <h2 data-vd-reveal>
            {t('detourA')} {t('detourB')}
          </h2>
          <p data-vd-reveal>{t('detourBody')}</p>
        </div>
        <div
          className="vd-postcards"
          ref={postcards}
          tabIndex={0}
          role="region"
          aria-label={t('detourA') + ' ' + t('detourB')}
        >
          {HOME_DESTINATIONS.map((p) => {
            const back =
              flipped.includes(p.id) ||
              (desktopPostcards &&
                !mobilePostcards &&
                (hoveredPostcard === p.id || focusedPostcard === p.id))
            const turn = (
              <button
                type="button"
                className="vd-postcard-turn"
                aria-expanded={back}
                aria-label={`${back ? t('front') : t('turn')} · ${name(p)}`}
                onClick={(event) => {
                  setPointerMotion(event.detail !== 0)
                  setHoveredPostcard(null)
                  setFlipped((old) => (back ? old.filter((id) => id !== p.id) : [...old, p.id]))
                }}
              >
                {mobilePostcards && back && <PhotoIcon aria-hidden size={18} />}
                {desktopPostcards && !mobilePostcards && back && (
                  <span className="vd-postcard-return">{t('front')}</span>
                )}
                {!desktopPostcards && `${back ? t('front') : t('turn')} ↶`}
              </button>
            )
            return (
              <article key={p.id} className="vd-postcard" data-selected={back || undefined}>
                <div
                  className={`vd-postcard-photo ${back ? 'vd-flipped' : ''}`}
                  onPointerEnter={(event) => {
                    if (desktopPostcards && event.pointerType === 'mouse') setHoveredPostcard(p.id)
                  }}
                  onPointerLeave={() => {
                    if (desktopPostcards) setHoveredPostcard((id) => (id === p.id ? null : id))
                  }}
                >
                  {desktopPostcards ? turn : null}
                  <div
                    className="vd-postcard-inner"
                    style={{
                      transition:
                        motion && (desktopPostcards || pointerMotion) ? undefined : 'none',
                    }}
                  >
                    <div className="vd-postcard-front" inert={back}>
                      {directoryShown && !desktopPostcards ? (
                        <Link href={destinationHref(p, locale)} aria-label={name(p)}>
                          {postcardImage(p)}
                        </Link>
                      ) : (
                        postcardImage(p)
                      )}
                      <Coordinates
                        place={p}
                        enabled={!desktopPostcards && motion && !back}
                        label={desktopPostcards ? undefined : name(p)}
                      />
                    </div>
                    <div className="vd-postcard-back" inert={!back}>
                      {desktopPostcards ? (
                        <p className="vd-postcard-region">{region(p)}</p>
                      ) : (
                        <span>Vardenia</span>
                      )}
                      <p>{body(p)}</p>
                      {directoryShown ? (
                        <Link
                          className={desktopPostcards ? 'vd-button' : undefined}
                          href={destinationHref(p, locale)}
                          onFocus={() => {
                            if (desktopPostcards) setFocusedPostcard(p.id)
                          }}
                          onBlur={() => {
                            if (desktopPostcards) setFocusedPostcard(null)
                          }}
                        >
                          {desktopPostcards
                            ? t('explorePlace', { name: name(p) })
                            : t('readRegion')}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
                {desktopPostcards ? null : turn}
                <h3>
                  {directoryShown ? (
                    <Link href={destinationHref(p, locale)}>{name(p)}</Link>
                  ) : (
                    name(p)
                  )}
                </h3>
                <p>{body(p)}</p>
              </article>
            )
          })}
        </div>
        {/* Arrows sit under the postcards, centred (design note). */}
        <div className="vd-detours-footer">
          <div className="vd-postcard-controls">
            <button
              type="button"
              aria-label={t('previous')}
              onClick={(event) => browsePostcards(-1, event.detail !== 0)}
            >
              <ArrowLeft aria-hidden size={22} className="mx-auto rtl:-scale-x-100" />
            </button>
            <button
              type="button"
              aria-label={t('next')}
              onClick={(event) => browsePostcards(1, event.detail !== 0)}
            >
              <ArrowRight aria-hidden size={22} className="mx-auto rtl:-scale-x-100" />
            </button>
          </div>
        </div>
      </section>
      {directory}
      {connection}
      {booklet}
    </div>
  )
}
