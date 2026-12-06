/** A media item must carry an uploaded image or a link; returns the problem, or null. */
export function mediaSourceProblem({ imageId, url }: { imageId?: string | null; url?: string | null }) {
  if (imageId) return null
  if (url && url.trim()) return null
  return 'Upload a photo or enter a link.'
}

type MediaSource = { image?: { id?: string | null; extension?: string | null } | null; url?: string | null }

const PHOTO_ID = /^[A-Za-z0-9_-]{1,120}$/
const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif']

/** `<id>.<extension>` of an uploaded photo, or null when the name is not one storage could have issued. */
export function parseListingPhotoFile(file: string) {
  const dot = file.lastIndexOf('.')
  const id = dot > 0 ? file.slice(0, dot) : ''
  const extension = dot > 0 ? file.slice(dot + 1) : ''
  return PHOTO_ID.test(id) && PHOTO_EXTENSIONS.includes(extension) ? { id, extension } : null
}

/** The storefront's own permanent address for an uploaded photo (served by /api/media). */
function storedImageUrl(item: MediaSource) {
  const file = `${item.image?.id || ''}.${item.image?.extension || ''}`
  return parseListingPhotoFile(file) ? `/api/media/${file}` : ''
}

/**
 * The public address of a media item: the uploaded photo first, then the older `url` when it is
 * one of the storefront's own /images/real-estate/ paths (`legacyPath` decides that).
 */
export function publicMediaImagePath(item: MediaSource, legacyPath: (url?: string | null) => string) {
  return storedImageUrl(item) || legacyPath(item.url)
}

/** The listing's lead photo: an uploaded cover photo first, then the listing's own image path. */
export function publicHeroImagePath(media: ReadonlyArray<MediaSource & { mediaType?: string | null; isHero?: boolean | null }>, primaryImagePath: string) {
  const cover = media.find(item => item.mediaType === 'photo' && item.isHero && storedImageUrl(item))
  return (cover && storedImageUrl(cover)) || primaryImagePath
}
