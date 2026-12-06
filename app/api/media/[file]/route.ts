import { NextRequest, NextResponse } from 'next/server'
import { keystoneContext } from '@/features/keystone/context'
import { parseListingPhotoFile } from '@/features/keystone/lib/propertyMediaSource'

const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }

/**
 * The permanent address of an uploaded listing photo. Storage hands out short-lived signed links that
 * change on every page render, so browsers, the image resizer and link previews could never keep a copy.
 * A photo's name is random and its bytes never change, so this address is cached for a year.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const photo = parseListingPhotoFile((await params).file)
  if (!photo) return new NextResponse(null, { status: 404 })
  const known = await keystoneContext.prisma.propertyMedia.findFirst({ where: { image_id: photo.id, image_extension: photo.extension }, select: { id: true } })
  if (!known) return new NextResponse(null, { status: 404 })
  const signed = await keystoneContext.images('my_images').getUrl(photo.id, photo.extension as any)
  const upstream = await fetch(signed, { cache: 'no-store' })
  if (!upstream.ok || !upstream.body) return new NextResponse(null, { status: 502 })
  const headers = new Headers({ 'content-type': TYPES[photo.extension], 'cache-control': 'public, max-age=31536000, immutable' })
  const length = upstream.headers.get('content-length')
  if (length) headers.set('content-length', length)
  return new NextResponse(upstream.body, { headers })
}
