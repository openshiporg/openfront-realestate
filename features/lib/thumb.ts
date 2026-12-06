/**
 * A small copy of one of the site's own photos, for places that show it as a thumbnail.
 * `width` must be one the image resizer serves (64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200).
 * Photos hosted elsewhere are returned unchanged.
 */
export function thumbUrl(src: string | null | undefined, width: 64 | 96 | 128 | 256 | 384 | 640 | 750 | 828 | 1080 | 1200) {
  if (!src) return ''
  return src.startsWith('/') && !src.startsWith('//') ? `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75` : src
}
