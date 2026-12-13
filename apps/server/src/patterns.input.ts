import { BadRequestException } from '@nestjs/common'
import { fileTypeFromBuffer } from 'file-type'
import { extractStepStitchCount } from './pattern-stitch-count.js'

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

function sizingNumber(value: unknown, field: string, min: number, max: number, decimals: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) ||
      value < min || value > max || Number(value.toFixed(decimals)) !== value) {
    throw new BadRequestException(field + ' 항목을 ' + min + '~' + max + ' 범위에서 ' +
      (decimals ? '소수점 둘째 자리까지' : '정수로') + ' 입력해 주세요.')
  }
  return value
}

function parseRound(value: unknown) {
  const { label, description, color } = record(value)
  const name = text(label, '단 이름', 110)
  const annotated = name.match(/^(\d{1,3}(?:\s*[~～–-]\s*\d{1,3})?\s*단)\s*[(（]([\p{L}#][^()（）\r\n]{0,59})[)）]$/u)
  return {
    label: text(annotated?.[1] ?? name, '단 이름', 40),
    description: text(description, '단 설명', 2000),
    color: color == null || color === '' ? annotated?.[2].trim() ?? null : text(color, '단 색상', 60),
  }
}

function sizingOption<const T extends string>(value: unknown, choices: readonly T[], field: string): T {
  if (typeof value !== 'string' || !choices.some((choice) => choice === value)) {
    throw new BadRequestException(field + ' 값이 올바르지 않습니다.')
  }
  return value as T
}

function sizingText(value: unknown, field: string, max: number) {
  return value == null || value === '' ? '' : text(value, field, max)
}

function parseSizingConfig(value: unknown, stepCount: number) {
  if (value == null) return value
  const config = record(value)
  const method = sizingOption(config.method, ['free', 'magic-ring', 'chain', 'flat'], '뜨는 방식')
  if (method === 'free') return null
  const stitch = sizingOption(config.stitch, ['single', 'half-double', 'double'], '뜨기 기법')
  const ringStart = sizingNumber(config.ringStart, '매직링 시작 코', 2, 10000, 0)
  const automaticFields = config.automatic == null ? undefined : record(config.automatic)
  const kind = automaticFields && sizingOption(automaticFields.kind, ['general', 'drawstring-pouch', 'brim-bonnet'], '자동 사이즈 계산 방식')
  const automatic = kind === 'general' ? { kind } : kind && { kind, scaleTies: automaticFields?.scaleTies }
  const presets = automatic && 'scaleTies' in automatic
  if (presets && (method !== 'magic-ring' || typeof automatic.scaleTies !== 'boolean')) {
    throw new BadRequestException('자동 사이즈 조절 설정이 올바르지 않습니다.')
  }
  if (!Array.isArray(config.stages) || config.stages.length !== stepCount ||
      (presets ? config.stages.some(stage => stage !== null) : !config.stages.some(Boolean))) {
    throw new BadRequestException('사이즈 조절에 쓸 계산 단계를 한 개 이상 입력해 주세요.')
  }
  const responses = ['full', 'gentle', 'fixed'] as const
  const strands = sizingNumber(config.strands, '합사 겹 수', 1, 10, 0)
  let hasPrevious = false
  const stages = config.stages.map((value) => {
    if (value == null) return null
    const stage = record(value)
    const start = sizingNumber(stage.start, '시작 코', method === 'chain' && !hasPrevious ? 3 : 1, 10000, 0)
    if (typeof stage.linked !== 'boolean' || stage.linked && !hasPrevious) {
      throw new BadRequestException('이전 계산 단계가 있는 경우에만 코 수를 이어받을 수 있습니다.')
    }
    hasPrevious = true
    if (!Array.isArray(stage.rounds) || stage.rounds.length < 1 || stage.rounds.length > 100) {
      throw new BadRequestException('계산 단계에는 1~100개의 단을 입력해 주세요.')
    }
    const setSize = sizingNumber(stage.setSize, '반복 세트 단 수', 1, stage.rounds.length, 0)
    if (stage.rounds.length % setSize) throw new BadRequestException('단 수를 반복 세트 크기의 배수로 맞춰 주세요.')
    if (stage.preserveDescription !== undefined && typeof stage.preserveDescription !== 'boolean') {
      throw new BadRequestException('원본 단 설명 사용 값을 확인해 주세요.')
    }
    if (stage.fixedRoundCount !== undefined && typeof stage.fixedRoundCount !== 'boolean') {
      throw new BadRequestException('단 수 고정 값을 확인해 주세요.')
    }
    if (stage.restartRoundNumber !== undefined && typeof stage.restartRoundNumber !== 'boolean') {
      throw new BadRequestException('단 번호 다시 시작 값을 확인해 주세요.')
    }
    if (stage.measureHeight !== undefined && typeof stage.measureHeight !== 'boolean') {
      throw new BadRequestException('세로 높이 계산 값이 올바르지 않습니다.')
    }
    return {
      start,
      linked: stage.linked,
      offset: sizingNumber(stage.offset, '남기는 코 수', 0, 9999, 0),
      offsetResponse: sizingOption(stage.offsetResponse, responses, '남기는 코의 크기 반응'),
      restartRoundNumber: stage.restartRoundNumber === true,
      measureHeight: stage.measureHeight === true,
      setSize,
      repeatOverride: stage.repeatOverride == null ? undefined
        : sizingNumber(stage.repeatOverride, '이 단계의 반복 배수', 1, 100, 0),
      fixedRoundCount: stage.fixedRoundCount === true,
      preserveDescription: stage.preserveDescription === true,
      stitchesPerCell: stage.stitchesPerCell == null ? undefined
        : sizingNumber(stage.stitchesPerCell, '1칸당 코 수', 1, 100, 0),
      rounds: stage.rounds.map((value) => {
        const round = record(value)
        if (typeof round.ends !== 'boolean') throw new BadRequestException('양끝 줄임 값을 확인해 주세요.')
        if (round.excludeFromAutoRepeat !== undefined && typeof round.excludeFromAutoRepeat !== 'boolean') {
          throw new BadRequestException('단의 반복 배수 자동 계산 제외 값을 확인해 주세요.')
        }
        if (round.fixedRoundCount !== undefined && typeof round.fixedRoundCount !== 'boolean') {
          throw new BadRequestException('개별 단의 1회 유지 값을 확인해 주세요.')
        }
        return {
          count: sizingNumber(round.count, '단 코 수', 1, 10000, 0),
          type: sizingOption(round.type, ['increase', 'straight', 'decrease'], '단 유형'),
          repeat: sizingNumber(round.repeat, '단 반복 배수', 0, 100, 0),
          excludeFromAutoRepeat: round.excludeFromAutoRepeat === true,
          fixedRoundCount: round.fixedRoundCount === true,
          ends: round.ends,
          response: sizingOption(round.response, responses, '크기 반응'),
          exception: sizingText(round.exception, '예외 메모', 500),
        }
      }),
    }
  })
  if (config.autoRepeat !== undefined && typeof config.autoRepeat !== 'boolean') {
    throw new BadRequestException('반복 배수 자동 계산 값을 확인해 주세요.')
  }
  return {
    method, stitch, ringStart, strands, stages,
    automatic,
    autoRepeat: config.autoRepeat === true,
    repeat: sizingNumber(config.repeat, '기본 반복 배수', 1, 100, 0),
    rowGauge: config.rowGauge == null ? null : sizingNumber(config.rowGauge, '단 게이지', 1, 200, 2),
    yarnHookMm: strands === 1 ? null : sizingNumber(config.yarnHookMm, '합사 굵기의 권장 바늘(mm)', 1.4, 15, 2),
    recommendedHook: sizingText(config.recommendedHook, '권장 코바늘 범위', 120),
  }
}

function parseDraft({
  title, steps, materials, stitchGlossary, hookSizeMm, gaugeStitchesPer10cm, baseYarnWeightG, sizingConfig,
}: Record<string, unknown>, requireHook: boolean) {
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > 30) {
    throw new BadRequestException('설명은 1~30단계까지 등록할 수 있습니다.')
  }
  if (!Array.isArray(materials) || materials.length > 30) {
    throw new BadRequestException('준비물은 30개까지 등록할 수 있습니다.')
  }
  const glossary = typeof stitchGlossary === 'string' ? stitchGlossary.trim() || null : stitchGlossary
  const parsedSteps = steps.map((step) => {
    const fields = typeof step === 'string' ? { title: null, description: step } : record(step)
    if (fields.rounds !== undefined && (!Array.isArray(fields.rounds) || fields.rounds.length > 100)) {
      throw new BadRequestException('한 단계에 단을 최대 100개까지 등록할 수 있습니다.')
    }
    const rounds = Array.isArray(fields.rounds) ? fields.rounds.map(parseRound) : null
    const generalDescription = rounds?.length && (fields.description == null || fields.description === '')
      ? '' : text(fields.description, '단계 설명', 2000)
    const description = [generalDescription, ...(rounds ?? []).map(({ label, description }) => label + ': ' + description)]
      .filter(Boolean).join('\n')
    return {
      title: typeof step === 'string' ? null : text(fields.title, '단계 제목', 120),
      description,
      generalDescription: rounds ? generalDescription : null,
      rounds,
      stitchCount: extractStepStitchCount(description),
    }
  })
  return {
    title: text(title, '제목', 120),
    stitchGlossary: glossary == null ? glossary : text(glossary, '뜨개 기호·용어', 4000),
    hookSizeMm: !requireHook && hookSizeMm === undefined
      ? undefined : sizingNumber(hookSizeMm, '코바늘 굵기(mm)', 0.5, 30, 2),
    sizingConfig: parseSizingConfig(sizingConfig, steps.length),
    baseYarnWeightG: baseYarnWeightG == null
      ? baseYarnWeightG : sizingNumber(baseYarnWeightG, '기준 실 무게(g)', 0.01, 100000, 2),
    baseStitchCount: parsedSteps.find(({ stitchCount }) => stitchCount !== null)?.stitchCount ?? null,
    gaugeStitchesPer10cm: gaugeStitchesPer10cm == null
      ? gaugeStitchesPer10cm : sizingNumber(gaugeStitchesPer10cm, '실측 게이지', 1, 200, 2),
    steps: parsedSteps,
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
  return parseDraft(parsePayload(value), true)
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
  return { draft: parseDraft(payload, false), retainedImages: retainedImages as number[] }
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
