import { BadRequestException } from '@nestjs/common'
import { fileTypeFromBuffer } from 'file-type'

export const MAX_IMAGES = 8
export const MAX_IMAGE_BYTES = 4_000_000
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('도안 정보 형식이 올바르지 않습니다.')
  }
  return value as Record<string, unknown>
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new BadRequestException(field + ' 항목은 1~' + max + '자로 입력해 주세요.')
  }
  return value.trim()
}

function parsePayload(value: unknown) {
  let parsed: unknown
  try {
    parsed = typeof value === 'string' ? JSON.parse(value) : undefined
  } catch {
    throw new BadRequestException('도안 정보 형식이 올바르지 않습니다.')
  }
  return record(parsed)
}

function parseDraft({ title, steps, materials, stitchGlossary }: Record<string, unknown>) {
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > 30) {
    throw new BadRequestException('설명은 1~30단계까지 등록할 수 있습니다.')
  }
  if (!Array.isArray(materials) || materials.length > 30) {
    throw new BadRequestException('준비물은 30개까지 등록할 수 있습니다.')
  }
  const glossary = typeof stitchGlossary === 'string' ? stitchGlossary.trim() || null : stitchGlossary
  return {
    title: text(title, '제목', 120),
    stitchGlossary: glossary == null ? glossary : text(glossary, '뜨개 기호·용어', 4000),
    steps: steps.map((step) => {
      if (typeof step === 'string') {
        return { title: null, description: text(step, '단계 설명', 2000) }
      }
      const { title, description } = record(step)
      return {
        title: text(title, '단계 제목', 120),
        description: text(description, '단계 설명', 2000),
      }
    }),
    materials: materials.map((material) => {
      const { name, details } = record(material)
      return {
        name: text(name, '준비물 이름', 120),
        details: details == null || details === '' ? null : text(details, '준비물 상세', 200),
      }
    }),
  }
}

export function parsePattern(value: unknown) {
  return parseDraft(parsePayload(value))
}

export function parsePatternEdit(value: unknown, newImageCount: number) {
  const payload = parsePayload(value)
  const { retainedImages } = payload
  if (!Array.isArray(retainedImages) || retainedImages.some(
    (position) => !Number.isInteger(position) || position < 1 || position > 2_147_483_647,
  ) || new Set(retainedImages).size !== retainedImages.length) {
    throw new BadRequestException('유지할 이미지 목록이 올바르지 않습니다.')
  }
  if (retainedImages.length + newImageCount > MAX_IMAGES) {
    throw new BadRequestException('이미지는 최대 8장까지 등록할 수 있습니다.')
  }
  return { draft: parseDraft(payload), retainedImages: retainedImages as number[] }
}

export async function validateImages(files: Express.Multer.File[]) {
  const bytes = files.reduce((size, file) => size + file.size, 0)
  if (files.length > MAX_IMAGES || bytes > MAX_IMAGE_BYTES) {
    throw new BadRequestException('이미지는 8장, 전체 4 MB까지 등록할 수 있습니다.')
  }
  return Promise.all(files.map(async ({ buffer }) => {
    const kind = await fileTypeFromBuffer(buffer).catch(() => undefined)
    if (!kind || !IMAGE_TYPES.has(kind.mime)) {
      throw new BadRequestException('JPG, PNG, WebP 이미지 파일만 등록할 수 있습니다.')
    }
    return { buffer, extension: kind.ext, contentType: kind.mime }
  }))
}
