import type { PatternRound } from './patterns-api'

export type SizingMethod = 'free' | 'magic-ring' | 'chain' | 'flat'
export type Stitch = 'single' | 'half-double' | 'double'
export type Response = 'full' | 'gentle' | 'fixed'
export type RoundType = 'increase' | 'straight' | 'decrease'
export type SizingRound = {
  count: number
  type: RoundType
  repeat: number
  ends: boolean
  response: Response
  exception: string
}
export type SizingStage = {
  start: number
  linked: boolean
  offset: number
  offsetResponse: Response
  setSize: number
  rounds: SizingRound[]
}
export type SizingConfig = {
  method: SizingMethod
  stitch: Stitch
  ringStart: number
  repeat: number
  rowGauge: number | null
  strands: number
  yarnHookMm: number | null
  recommendedHook: string
  stages: (SizingStage | null)[]
}

export const ringStarts = { single: 6, 'half-double': 8, double: 12 } as const
export const stitchNames = { single: '짧은뜨기', 'half-double': '긴뜨기', double: '한길긴뜨기' } as const
export const defaultSizing: SizingConfig = {
  method: 'free', stitch: 'double', ringStart: 12, repeat: 12, rowGauge: null, strands: 1,
  yarnHookMm: null, recommendedHook: '', stages: [],
}
export const defaultStage: SizingStage = {
  start: 12, linked: false, offset: 0, offsetResponse: 'gentle', setSize: 1, rounds: [],
}
export const defaultRound: SizingRound = {
  count: 12, type: 'straight', repeat: 0, ends: false, response: 'full', exception: '',
}

function scaled(value: number, scale: number, response: Response) {
  const factor = response === 'fixed' ? 1 : response === 'gentle' ? 1 + (scale - 1) / 2 : scale
  return Math.round(value * factor)
}

export function generateSizingRounds(start: number, count: number, type: RoundType, repeat: number) {
  const direction = type === 'increase' ? 1 : type === 'decrease' ? -1 : 0
  return Array.from({ length: count }, (_, index) => ({
    ...defaultRound, count: Math.max(1, start + index * repeat * direction), type, repeat,
  }))
}

export type ResizedRound = PatternRound & { count: number; original: number; warning?: string }

function routine(previous: number, count: number, stitch: string, ends: boolean) {
  const delta = count - previous
  if (!delta) return '한 코에 ' + stitch + ' 1코씩 (' + count + '코)'
  const changes = Math.abs(delta)
  if (delta > previous || (delta < 0 && previous < changes * 2)) return ''
  const consumed = delta > 0 ? 1 : 2
  const action = delta > 0 ? '늘림' : '줄임'
  function groups(input: number, times: number) {
    if (!times) return input ? input + '코' : ''
    const quotient = Math.floor(input / times) - consumed
    const remainder = input % times
    const phrase = (plain: number) => plain > 0 ? '(' + plain + '코, ' + action + ')' : action
    return [times > remainder ? phrase(quotient) + ' × ' + (times - remainder) : '',
      remainder ? phrase(quotient + 1) + ' × ' + remainder : ''].filter(Boolean).join(', ')
  }
  if (ends && delta < 0 && changes < 2) return ''
  const body = ends && delta < 0 ? ['시작에서 줄임', groups(previous - 4, changes - 2), '끝에서 줄임'].filter(Boolean).join(', ')
    : groups(previous, changes)
  return body + ' (' + count + '코)'
}

function verticalRows(source: SizingRound[], scale: number, setSize: number) {
  const target = Math.min(Math.floor(400 / setSize) * setSize, Math.max(setSize, Math.round(source.length * scale / setSize) * setSize))
  if (target === source.length) return source.map((_, index) => index)
  if (setSize > 1 && source.length % setSize === 0 && !source.some((round) => round.exception)) {
    const sets = source.length / setSize
    return Array.from({ length: target }, (_, index) =>
      Math.min(sets - 1, Math.floor(Math.floor(index / setSize) * source.length / target)) * setSize + index % setSize,
    )
  }
  const fixed = new Set(source.flatMap((round, index) => round.exception ? [index] : []))
  const result = Array.from({ length: target }, (_, index) => Math.floor(index * source.length / target))
    .filter((index, position, all) => !fixed.has(index) || all.indexOf(index) === position)
  for (const index of fixed) if (!result.includes(index)) result.push(index)
  return result.sort((a, b) => a - b)
}

export function resizePattern(config: SizingConfig, originals: PatternRound[][], scale: number) {
  let previousEnd: number | undefined
  let rounded = false
  let adjustedCount: number | undefined
  let width = 0
  let height = 0
  const steps = config.stages.map((stage) => stage)
  const firstStage = steps.findIndex(Boolean)
  const calculated = steps.map((stage, index) => {
    if (!stage?.rounds.length) return null
    const source = stage.rounds
    const original = originals[index] ?? []
    const first = index === firstStage
    const offset = scaled(stage.offset, scale, stage.offsetResponse)
    const linkedStart = stage.linked && previousEnd != null ? Math.max(1, previousEnd - offset) : null
    const chain = first && config.method === 'chain'
    const circle = first && config.method === 'magic-ring'
    const start = circle ? config.ringStart : chain ? Math.max(3, scaled(stage.start, scale, source[0].response)) * 2
      : linkedStart ?? Math.max(1, scaled(source[0].count, scale, source[0].response))
    const crown = circle && source.some(({ type }) => type === 'increase') &&
      source.every(({ type, response, exception, ends, repeat }) => type !== 'decrease' && !exception && !ends && response !== 'gentle' &&
        (type !== 'increase' || (!repeat || repeat === config.repeat) && response !== 'fixed'))

    let previous = start
    function makeRow(sourceIndex: number, count: number, position: number, instruction: string) {
      const entry = source[sourceIndex]
      const warning = entry.exception || (!instruction ? '자동으로 배분하기 어려운 단이에요. 원본을 확인해 주세요.' : undefined)
      const result: ResizedRound = {
        label: position + 1 + '단', count, original: entry.count,
        color: original[sourceIndex]?.color ?? null,
        description: warning ? original[sourceIndex]?.description || instruction || entry.count + '코' : instruction,
        warning,
      }
      if (warning) result.count = entry.count
      previous = result.count
      return result
    }

    let rounds: ResizedRound[]
    if (crown && scale !== 1) {
      const reach = Math.max(...source.map(({ count }) => count))
      const increment = config.repeat
      const desired = scaled(reach, scale, 'full')
      const final = start + Math.max(0, Math.round((desired - start) / increment)) * increment
      rounded ||= final !== desired
      if (final !== desired) adjustedCount = final
      const increases = Math.min(399, (final - start) / increment)
      const growth = source.flatMap(({ type }, i) => (i === 0 || type === 'increase') ? [i] : [])
      rounds = Array.from({ length: increases + 1 }, (_, i) => {
        const count = start + i * increment
        const sourceIndex = growth[Math.min(i, growth.length - 1)]
        return makeRow(sourceIndex, count, i, i ? routine(previous, count, stitchNames[config.stitch], false)
          : '매직링에 ' + stitchNames[config.stitch] + ' ' + start + '코')
      })
      const straight = source.flatMap(({ type }, i) => i > 0 && type === 'straight' ? [i] : [])
      for (const sourceIndex of straight) {
        if (rounds.length >= 400) break
        rounds.push(makeRow(sourceIndex, previous, rounds.length, routine(previous, previous, stitchNames[config.stitch], false)))
      }
    } else {
      const indexes = verticalRows(source, scale, stage.setSize)
      rounded ||= indexes.length !== Math.max(1, Math.round(source.length * scale))
      rounds = indexes.map((sourceIndex, position) => {
        const row = source[sourceIndex]
        let count = position === 0 ? start : Math.max(1, (row.response === 'fixed' ? 0 : linkedStart ?? 0) + scaled(
          linkedStart == null || row.response === 'fixed' ? row.count : row.count - source[0].count, scale, row.response,
        ))
        if (position > 0 && row.type !== 'straight' && row.response !== 'fixed' && scale !== 1) {
          const repeat = row.repeat || config.repeat
          const adjusted = Math.max(repeat, Math.round(count / repeat) * repeat)
          rounded ||= count !== adjusted
          if (count !== adjusted) adjustedCount = adjusted
          count = adjusted
        }
        const length = start / 2
        const instruction = position !== 0 ? routine(previous, count, stitchNames[config.stitch], row.ends)
          : circle ? '매직링에 ' + stitchNames[config.stitch] + ' ' + count + '코'
          : chain ? '사슬 ' + length + '코. 한쪽 ' + (length - 2) + '코, 끝에 3코, 반대쪽 ' + (length - 3) + '코, 시작 쪽에 2코를 떠요. (' + count + '코)'
          : linkedStart != null && offset ? '이전 단계 끝에서 ' + offset + '코를 남기고 ' + stitchNames[config.stitch] + ' (' + count + '코)'
          : routine(previousEnd ?? count, count, stitchNames[config.stitch], row.ends)
        return makeRow(sourceIndex, count, position, instruction)
      })
    }
    previousEnd = rounds.at(-1)?.count ?? previousEnd
    width = Math.max(width, ...(chain ? [rounds[0].count / 2] : rounds.map(({ count }) => count)))
    height += rounds.length
    return rounds
  })
  return { steps: calculated, width, height, rounded, adjustedCount }
}
