import { getImageProps } from 'next/image'

/**
 * A storefront photo sized for the slot it sits in. The browser picks the smallest WebP that fills
 * `sizes`, so a card on a phone downloads tens of kilobytes instead of the full upload.
 * Layout stays with the stylesheet: no width or height attributes are written.
 */
export function Photo({ src, alt = '', sizes, priority = false, lazy = true }: { src: string; alt?: string; sizes: string; priority?: boolean; lazy?: boolean }) {
  const { props } = getImageProps({ src, alt, sizes, width: 1200, height: 900, quality: 75 })
  const { width: _width, height: _height, style: _style, ...img } = props
  return <img {...img} alt={alt} decoding="async" fetchPriority={priority ? 'high' : undefined} loading={priority || !lazy ? 'eager' : 'lazy'} />
}
