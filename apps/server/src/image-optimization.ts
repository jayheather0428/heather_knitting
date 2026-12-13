import sharp from 'sharp'

export type PatternImageFile = { buffer: Buffer; extension: string; contentType: string }

const MAX_DECODE_PIXELS = 40_000_000
const MAX_PHOTO_EDGE = 2560

function isAnimatedPng(buffer: Buffer) {
  for (let offset = 8; offset + 12 <= buffer.length; offset += buffer.readUInt32BE(offset) + 12) {
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    if (type === 'acTL') return true
    if (type === 'IDAT') return false
  }
  return false
}

export async function optimizeStoredImage(image: PatternImageFile): Promise<PatternImageFile> {
  if (image.contentType === 'image/webp' || image.buffer.length < 48 * 1024) return image
  const isPng = image.contentType === 'image/png'
  if (isPng && isAnimatedPng(image.buffer)) return image
  try {
    const source = sharp(image.buffer, { limitInputPixels: MAX_DECODE_PIXELS }).autoOrient()
    const buffer = isPng
      ? await source.webp({ lossless: true, effort: 4 }).toBuffer()
      : await source.resize({ width: MAX_PHOTO_EDGE, height: MAX_PHOTO_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 88, smartSubsample: true, effort: 4 }).toBuffer()
    return buffer.length <= image.buffer.length * 0.95
      ? { buffer, extension: 'webp', contentType: 'image/webp' }
      : image
  } catch {
    return image
  }
}

export async function resizeDisplayImage(buffer: Buffer, type: string, width: number) {
  const original = { buffer, type }
  if (type === 'image/png' && isAnimatedPng(buffer)) return original
  try {
    const source = sharp(buffer, { limitInputPixels: MAX_DECODE_PIXELS })
    const metadata = await source.metadata()
    if (!metadata.autoOrient.width || metadata.autoOrient.width <= width || (metadata.pages ?? 1) > 1) return original
    const resized = await source.autoOrient().resize({ width, withoutEnlargement: true })
      .webp({ quality: 84, smartSubsample: true, effort: 3 }).toBuffer()
    return resized.length < buffer.length ? { buffer: resized, type: 'image/webp' } : original
  } catch {
    return original
  }
}
