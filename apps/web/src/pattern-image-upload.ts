export async function optimizeUploadPhoto(file: File) {
  if (file.type !== 'image/jpeg' || file.size < 256 * 1024) return file
  let bitmap: ImageBitmap | undefined
  const canvas = document.createElement('canvas')
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88))
    if (!blob || blob.type !== 'image/webp' || blob.size > file.size * 0.95) return file
    return new File([blob], file.name.replace(/\.jpe?g$/i, '') + '.webp', { type: blob.type })
  } catch {
    return file
  } finally {
    bitmap?.close()
    canvas.width = canvas.height = 0
  }
}
