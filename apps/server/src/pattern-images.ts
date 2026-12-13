import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { del, get, put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, extname, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { optimizeStoredImage, resizeDisplayImage } from './image-optimization.js'
import type { PatternImageFile } from './image-optimization.js'

const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

@Injectable()
export class PatternImages {
  private get useBlob() {
    return Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN)
  }

  async save(input: PatternImageFile) {
    const image = await optimizeStoredImage(input)
    const path = 'knitting-patterns/' + randomUUID() + '.' + image.extension
    if (this.useBlob) {
      const blob = await put(path, image.buffer, { access: 'private', contentType: image.contentType })
      return blob.pathname
    }

    const file = this.localFile(path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, image.buffer, { flag: 'wx' })
    return path
  }

  async remove(paths: string[]) {
    if (paths.length === 0) return
    if (this.useBlob) {
      await del(paths)
      return
    }
    await Promise.all(paths.map((path) => unlink(this.localFile(path))))
  }

  async open(path: string, width?: number) {
    const { stream, type } = await this.openOriginal(path)
    if (width == null) return { stream, type }
    const image = await resizeDisplayImage(Buffer.concat(await stream.toArray()), type, width)
    return { stream: Readable.from([image.buffer]), type: image.type }
  }

  private async openOriginal(path: string) {
    if (this.useBlob) {
      const result = await get(path, { access: 'private' })
      if (!result || result.statusCode !== 200) throw new NotFoundException('이미지를 찾을 수 없습니다.')
      return { stream: Readable.fromWeb(result.stream as unknown as import('node:stream/web').ReadableStream), type: result.blob.contentType }
    }

    const file = this.localFile(path)
    const exists = await stat(file).then((entry) => entry.isFile(), () => false)
    if (!exists) throw new NotFoundException('이미지를 찾을 수 없습니다.')
    return { stream: createReadStream(file), type: IMAGE_TYPES[extname(file)] }
  }

  private localFile(path: string) {
    if (process.env.VERCEL === '1') {
      throw new ServiceUnavailableException('이미지 저장소에 연결할 수 없습니다.')
    }
    if (!/^knitting-patterns\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path)) {
      throw new NotFoundException('이미지를 찾을 수 없습니다.')
    }
    return resolve('uploads.local', path)
  }
}
