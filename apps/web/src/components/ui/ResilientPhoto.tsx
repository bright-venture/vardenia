'use client'

import { useCallback, useState } from 'react'
import Image, { getImageProps } from 'next/image'
import { PhotoPlaceholder } from './PhotoPlaceholder'

/** The sizes up to the first one as wide as the stored photo. */
export function usefulSizes(srcSet: string, sourceWidth: number): string[] {
  const all = srcSet.split(', ')
  const covers = all.findIndex((entry) => Number(/ (\d+)w$/.exec(entry)?.[1]) >= sourceWidth)
  return covers === -1 ? all : all.slice(0, covers + 1)
}

/** next/image's own markup, without the sizes wider than the photo. */
function SizedPhoto({
  sourceWidth,
  onError,
  ...photo
}: {
  src: string
  alt: string
  sizes: string
  className: string
  sourceWidth: number
  onError: () => void
}) {
  const { props } = getImageProps({ ...photo, fill: true })
  const kept = usefulSizes(props.srcSet ?? '', sourceWidth)
  // As next/image does: a photo that failed before React was ready fires its
  // error again, so the placeholder still replaces it.
  const recheck = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth === 0) node.src = node.getAttribute('src') ?? ''
  }, [])
  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- getImageProps gives both
    <img
      {...props}
      ref={recheck}
      data-vd-photo
      srcSet={kept.join(', ') || undefined}
      src={kept.at(-1)?.replace(/ \d+w$/, '') || props.src}
      onError={onError}
    />
  )
}

/** Preserve the parent's image frame when a real upload cannot be fetched. */
export function ResilientPhoto({
  src,
  alt,
  sizes,
  priority = false,
  className = 'object-cover',
  sourceWidth,
}: {
  src: string
  alt: string
  sizes: string
  priority?: boolean
  className?: string
  /**
   * The stored photo's own width, on the cards. The browser is then offered no
   * size past the first one that covers it: a card photo is 900px wide, and the
   * 1200 to 3840px versions were the same picture stretched. No sharpness is
   * lost, and a card's list of sizes is about half as long.
   */
  sourceWidth?: number
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null)
  if (failedSource === src) {
    // A missing pixel resource must not erase an informative alternative.
    // Empty-alt card artwork remains decorative, just as before the failure.
    return alt.trim() ? (
      <span role="img" aria-label={alt} className="absolute inset-0">
        <PhotoPlaceholder />
      </span>
    ) : (
      <PhotoPlaceholder />
    )
  }

  if (sourceWidth && !priority) {
    return (
      <SizedPhoto
        key={src}
        src={src}
        alt={alt}
        sizes={sizes}
        className={className}
        sourceWidth={sourceWidth}
        onError={() => setFailedSource(src)}
      />
    )
  }

  return (
    <Image
      key={src}
      data-vd-photo
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className={className}
      onError={() => setFailedSource(src)}
    />
  )
}
