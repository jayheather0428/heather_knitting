import type { PatternRound } from './patterns-api'
import { lastWrittenRoundNumber, nextRoundNumber } from './pattern-rounds'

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
  excludeFromAutoRepeat?: boolean
  fixedRoundCount?: boolean
}
export type SizingStage = {
  start: number
  linked: boolean
  offset: number
  offsetResponse: Response
  setSize: number
  repeatOverride?: number
  restartRoundNumber?: boolean
  measureHeight?: boolean
  fixedRoundCount?: boolean
  preserveDescription?: boolean
  stitchesPerCell?: number
  rounds: SizingRound[]
}
export type PilotSizing = { kind: 'drawstring-pouch' | 'brim-bonnet'; scaleTies: boolean }
export type AutomaticSizing = PilotSizing | { kind: 'general' }
export type SizingConfig = {
  method: SizingMethod
  stitch: Stitch
  ringStart: number
  repeat: number
  autoRepeat?: boolean
  rowGauge: number | null
  strands: number
  yarnHookMm: number | null
  recommendedHook: string
  stages: (SizingStage | null)[]
  automatic?: AutomaticSizing
}

export const stitchRepeats = { single: 6, 'half-double': 8, double: 12 } as const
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

export type ResizedRound = PatternRound & { count: number; original: number; stitchesPerCell?: number; warning?: string }

function commonDivisor(first: number, second: number) {
  let a = first
  let b = second
  while (b) [a, b] = [b, a % b]
  return a
}

function commonMultiple(first: number, second: number) {
  return first / commonDivisor(first, second) * second
}

function radialIncrement(source: SizingRound[], start: number) {
  const increases = source.slice(1).flatMap((row, index) => {
    const prior = index === 0 ? start : source[index].count
    return prior > 0 && row.count > prior ? [row.count - prior] : []
  })
  const first = increases[0]
  return first && first <= 100 && increases.every(delta => delta === first) ? first : undefined
}

export function inferSizingRepeat(config: SizingConfig) {
  let repeat = 0
  const firstStage = config.stages.findIndex((stage) => stage?.rounds.length)
  const first = config.stages[firstStage]
  if (config.automatic?.kind === 'general' && config.method === 'magic-ring' && first && first.repeatOverride == null &&
      !first.rounds.some(round => round.excludeFromAutoRepeat || round.exception.trim())) {
    const increment = radialIncrement(first.rounds, config.ringStart)
    if (increment) return increment
  }
  config.stages.forEach((stage, stageIndex) => {
    if (!stage || stage.repeatOverride != null) return
    stage.rounds.forEach((round, index, rounds) => {
      const previous = rounds[index - 1]
      if (!previous || previous.exception.trim() || round.exception.trim() || round.response === 'fixed' ||
          previous.excludeFromAutoRepeat || round.excludeFromAutoRepeat) return
      const previousCount = stageIndex === firstStage && index === 1 && config.method === 'magic-ring'
        ? config.ringStart : previous.count
      if (!Number.isInteger(previousCount) || !Number.isInteger(round.count) || previousCount < 1 || round.count < 1) return
      const difference = Math.abs(round.count - previousCount)
      if (difference) repeat = commonDivisor(repeat, difference)
    })
  })
  return repeat >= 1 && repeat <= 100 ? repeat : null
}

export function formatRoundCount(count: number, stitchesPerCell?: number) {
  if (stitchesPerCell == null) return count + '코'
  const cells = Math.floor(count / stitchesPerCell)
  const remaining = count % stitchesPerCell
  return cells ? cells + '칸 · ' + count + '코' + (remaining ? ' (' + remaining + '코 남음)' : '') : count + '코'
}

function resizeDescription(description: string, original: number, count: number, stitchesPerCell?: number) {
  if (original === count) return description
  const cells = stitchesPerCell == null ? null : original / stitchesPerCell
  const resizedCells = stitchesPerCell == null ? null : Math.floor(count / stitchesPerCell)
  const leftover = stitchesPerCell == null ? 0 : count % stitchesPerCell
  const formatQuantity = (value: number, digits: string) => digits.includes(',') ? value.toLocaleString('ko-KR') : String(value)
  return description
    .replace(/(?<![a-z\d])(?<!\d[.,])((?:총|합계)[ \t]*)?(\d{1,3}(?:,\d{3})+|\d+)([ \t]*)(T|F|E|X|V|A|W|CH|SL|K|BLO|FLO|SC|HDC|DC|TR|DTR|SS)(?![a-z\d])/giu,
      (match, total, digits, space, symbol) => {
        const quantity = Number(digits.replaceAll(',', ''))
        if (!total && (quantity <= 2 || quantity !== original && quantity !== cells)) return match
        const target = quantity === cells && resizedCells != null ? resizedCells : count
        return (total ?? '') + formatQuantity(target, digits) + space + symbol
      })
    .replace(/((?:총|합계)\s*)(\d{1,3}(?:,\d{3})+|\d+)(?=\s*(?:$|,(?!\d)|[)）\]]))/gu,
      (_, prefix, digits) => prefix + formatQuantity(count, digits))
    .replace(/(?<![\d.,])(총\s*)?(\d+)(\s*)(코|칸)(?!바늘|씩|마다|당)/gu, (match, total, digits, space, unit) => {
      const quantity = Number(digits)
      if (unit === '코') return total || quantity === original ? (total ?? '') + count + space + unit : match
      if (cells != null && resizedCells != null) {
        if (!total && quantity !== cells) return match
        const amount = leftover ? resizedCells + space + unit + ' + ' + leftover + '코' : resizedCells + space + unit
        return (total ?? '') + amount
      }
      return total || quantity > 1
        ? (total ?? '') + Math.max(1, Math.round(quantity * count / original)) + space + unit
        : match
    })
    .replace(/([)）\]］}][ \t]*)?([×*][ \t]*)(\d{1,3}(?:,\d{3})+|\d+)(?![a-z\d]|[.,]\d|\s*[코칸])/giu,
      (match, group, operator, digits) => {
        const repeats = Number(digits.replaceAll(',', ''))
        // Outside a bracketed motif, keep the existing rule for repetitions matching the known cell count.
        if (!repeats || (!group && !(operator.startsWith('×') && !leftover && repeats === cells))) return match
        return (group ?? '') + operator + formatQuantity(Math.max(1, Math.round(repeats * count / original)), digits)
      })
}

function routine(previous: number, count: number, stitch: string, ends: boolean, unit = '코') {
  const delta = count - previous
  if (!delta) return unit === '칸' ? '그대로 ' + count + '칸'
    : '한 코에 ' + stitch + ' 1코씩 (' + count + '코)'
  const changes = Math.abs(delta)
  if (delta > previous || (delta < 0 && previous < changes * 2)) return ''
  const consumed = delta > 0 ? 1 : 2
  const action = delta > 0 ? '늘림' : '줄임'
  function groups(input: number, times: number) {
    if (!times) return input ? input + unit : ''
    const quotient = Math.floor(input / times) - consumed
    const remainder = input % times
    const phrase = (plain: number) => unit === '칸'
      ? plain > 0 ? '[그대로 ' + plain + '칸, ' + action + ' 1칸]' : '[' + action + ' 1칸]'
      : plain > 0 ? '(' + plain + '코, ' + action + ')' : action
    return [times > remainder ? phrase(quotient) + ' × ' + (times - remainder) : '',
      remainder ? phrase(quotient + 1) + ' × ' + remainder : ''].filter(Boolean).join(', ')
  }
  if (ends && delta < 0 && changes < 2) return ''
  const body = ends && delta < 0 ? ['시작에서 줄임', groups(previous - 4, changes - 2), '끝에서 줄임'].filter(Boolean).join(', ')
    : groups(previous, changes)
  return body + ' (' + count + unit + ')'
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

function resizeStageRows(source: SizingRound[], scale: number, setSize: number) {
  const indexes: number[] = []
  let start = 0
  let rounded = false

  function appendBlock(first: number, end: number, blockSize: number) {
    if (end === first) return
    const rows = source.slice(first, end)
    const blockIndexes = verticalRows(rows, scale, blockSize)
    rounded ||= blockIndexes.length !== Math.max(1, Math.round(rows.length * scale))
    indexes.push(...blockIndexes.map((index) => first + index))
  }

  function appendFlexibleRows(end: number) {
    const firstCompleteSet = Math.ceil(start / setSize) * setSize
    const endOfCompleteSets = Math.floor(end / setSize) * setSize
    if (firstCompleteSet >= endOfCompleteSets) {
      appendBlock(start, end, 1)
      return
    }
    appendBlock(start, firstCompleteSet, 1)
    appendBlock(firstCompleteSet, endOfCompleteSets, setSize)
    appendBlock(endOfCompleteSets, end, 1)
  }

  source.forEach((round, index) => {
    if (!round.fixedRoundCount) return
    appendFlexibleRows(index)
    indexes.push(index)
    start = index + 1
  })
  appendFlexibleRows(source.length)
  return { indexes, rounded }
}

export function resizePattern(config: SizingConfig, originals: PatternRound[][], scale: number) {
  let previousEnd: number | undefined
  let previousRound: number | undefined
  let rounded = false
  let adjustedCount: number | undefined
  let width = 0
  let height = 0
  const baseRepeat = (config.autoRepeat ? inferSizingRepeat(config) : null) ?? config.repeat
  const firstStage = config.stages.findIndex((stage) => stage?.rounds.length)
  const calculated = config.stages.map((stage, index) => {
    const original = originals[index] ?? []
    if (!stage?.rounds.length) {
      previousRound = lastWrittenRoundNumber(previousRound, original)
      return null
    }
    const source = stage.rounds
    const firstRound = nextRoundNumber(stage.restartRoundNumber ? undefined : previousRound, original)
    const stageRepeat = stage.repeatOverride ?? baseRepeat
    const first = index === firstStage
    const offset = scaled(stage.offset, scale, stage.offsetResponse)
    const linkedStart = stage.linked && previousEnd != null ? Math.max(1, previousEnd - offset) : null
    const chain = first && config.method === 'chain'
    const circle = first && config.method === 'magic-ring'
    const preserveDescription = stage.preserveDescription === true
    const stitchesPerCell = preserveDescription ? stage.stitchesPerCell : undefined
    const start = circle ? config.ringStart : chain ? Math.max(3, scaled(stage.start, scale, source[0].response)) * 2
      : linkedStart ?? Math.max(1, scaled(source[0].count, scale, source[0].response))
    const firstIncrease = source.findIndex(({ type }) => type === 'increase')
    const lastIncrease = source.reduce((last, row, position) => row.type === 'increase' ? position : last, -1)
    const general = config.automatic?.kind === 'general'
    const regularIncrease = !general || radialIncrement(source, start) === stageRepeat
    const crown = circle && firstIncrease >= 0 && regularIncrease &&
      source.every(({ type, response, exception, ends, repeat, fixedRoundCount }, position) =>
        type !== 'decrease' && !exception && !ends && response !== 'gentle' &&
        (!general || position === 0 || response !== 'fixed') &&
        (type !== 'increase' || (!repeat || repeat === stageRepeat) && response !== 'fixed' && (!fixedRoundCount || position === 0)))

    let previous = start
    function makeRow(sourceIndex: number, count: number, position: number, instruction: string, addedIncrease = false) {
      const entry = source[sourceIndex]
      const written = original[sourceIndex]?.description
      const preserved = !addedIncrease && preserveDescription && written?.trim() ? written : undefined
      if (addedIncrease) {
        if (stitchesPerCell && previous % stitchesPerCell === 0 && count % stitchesPerCell === 0) {
          instruction = routine(previous / stitchesPerCell, count / stitchesPerCell, stitchNames[config.stitch], false, '칸') || instruction
        }
        instruction ||= '이 단의 목표 수는 ' + formatRoundCount(count, stitchesPerCell) + '예요. 늘림 배치를 확인해 주세요.'
      }
      const originalCount = preserved && circle && sourceIndex === 0 ? start : entry.count
      const warning = entry.exception || (!instruction && !preserved ? '자동으로 배분하기 어려운 단이에요. 원본을 확인해 주세요.' : undefined)
      const result: ResizedRound = {
        label: firstRound + position + '단', count, original: originalCount, stitchesPerCell,
        color: original[sourceIndex]?.color ?? null,
        description: warning ? written || instruction || originalCount + '코'
          : preserved ? resizeDescription(preserved, originalCount, count, stitchesPerCell) : instruction,
        warning,
      }
      if (warning) result.count = originalCount
      previous = result.count
      return result
    }

    let rounds: ResizedRound[]
    if (crown && scale !== 1 && !stage.fixedRoundCount) {
      const reach = Math.max(...source.map(({ count }) => count))
      const increment = stitchesPerCell ? commonMultiple(stageRepeat, stitchesPerCell) : stageRepeat
      const desired = scaled(reach, scale, 'full')
      const growth = source.flatMap(({ type }, i) => (i === 0 || type === 'increase') ? [i] : [])
      const pauses = general ? source.flatMap(({ type }, i) => i > 0 && i < lastIncrease && type === 'straight' ? [i] : []) : []
      const tail = source.slice(lastIncrease + 1)
      const tailSelection = general && tail.length > 0 ? resizeStageRows(tail, scale, tail.length % stage.setSize === 0 ? stage.setSize : 1) : null
      const straight = general
        ? tailSelection?.indexes.map(i => i + lastIncrease + 1) ?? []
        : source.flatMap(({ type }, i) => i > 0 && type === 'straight' ? [i] : [])
      const increases = Math.min(Math.max(0, 399 - straight.length - pauses.length), Math.max(0, Math.round((desired - start) / increment)))
      const final = start + increases * increment
      rounded ||= final !== desired || tailSelection?.rounded === true
      if (final !== desired) adjustedCount = final
      const pausesByIncrease = new Map<number, number[]>()
      for (const sourceIndex of pauses) {
        const remaining = growth.filter(position => position > sourceIndex).length
        const nextIncrease = Math.min(increases, Math.max(1, increases - remaining + 1))
        pausesByIncrease.set(nextIncrease, [...(pausesByIncrease.get(nextIncrease) ?? []), sourceIndex])
      }
      rounds = []
      for (let i = 0; i <= increases; i++) {
        const holds = pausesByIncrease.get(i) ?? []
        if (i !== 0) {
          for (const sourceIndex of holds) rounds.push(makeRow(sourceIndex, previous, rounds.length, routine(previous, previous, stitchNames[config.stitch], false)))
        }
        const count = start + i * increment
        const sourceIndex = growth[Math.min(i, growth.length - 1)]
        rounds.push(makeRow(sourceIndex, count, rounds.length, i ? routine(previous, count, stitchNames[config.stitch], false)
          : '매직링에 ' + stitchNames[config.stitch] + ' ' + start + '코', i >= growth.length))
        if (i === 0) {
          for (const hold of holds) rounds.push(makeRow(hold, previous, rounds.length, routine(previous, previous, stitchNames[config.stitch], false)))
        }
      }
      for (const sourceIndex of straight) {
        rounds.push(makeRow(sourceIndex, previous, rounds.length, routine(previous, previous, stitchNames[config.stitch], false)))
      }
    } else {
      const selection = stage.fixedRoundCount ? { indexes: source.map((_, position) => position), rounded: false }
        : resizeStageRows(source, scale, stage.setSize)
      const { indexes } = selection
      rounded ||= selection.rounded
      rounds = indexes.map((sourceIndex, position) => {
        const row = source[sourceIndex]
        let count = position === 0 ? start : Math.max(1, (row.response === 'fixed' ? 0 : linkedStart ?? 0) + scaled(
          linkedStart == null || row.response === 'fixed' ? row.count : row.count - source[0].count, scale, row.response,
        ))
        if (scale !== 1 && row.response !== 'fixed' && (position > 0 || !circle && !chain && linkedStart == null)) {
          const rowRepeat = position > 0 && row.type !== 'straight' ? row.repeat || stageRepeat : 1
          const repeat = stitchesPerCell ? commonMultiple(rowRepeat, stitchesPerCell) : rowRepeat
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
        return makeRow(sourceIndex, count, position, instruction,
          row.type === 'increase' && sourceIndex === indexes[position - 1])
      })
    }
    previousEnd = rounds.at(-1)?.count ?? previousEnd
    previousRound = firstRound + rounds.length - 1
    if (!general || config.method !== 'magic-ring' || first) {
      width = Math.max(width, ...(chain ? [rounds[0].count / 2] : rounds.map(({ count }) => count)))
    }
    height += rounds.length
    return rounds
  })
  return { steps: calculated, width, height, rounded, adjustedCount }
}
