import { defaultRound, defaultSizing, defaultStage, stitchRepeats } from './pattern-resize'
import type { RoundType, SizingConfig, SizingRound, SizingStage, Stitch } from './pattern-resize'
import type { PatternRound, PatternStepDetail } from './patterns-api'

function cellsInStep(description: string) {
  const match = description.match(/1\s*칸\s*(?:당\s*|=\s*(?:[^=\r\n.]*=\s*)?)(\d+)\s*코/u)
  const cells = Number(match?.[1])
  return cells >= 1 && cells <= 100 ? cells : undefined
}

function sourceCount(description: string, stitchesPerCell?: number) {
  const totals = new Set<number>()
  for (const match of description.matchAll(/(?:\(\s*(?:총\s*)?(\d+)\s*(코|칸)\s*\)|(?:총|합계)\s*(\d+)\s*(코(?!바늘|씩|당)|칸|HDC|DC|SC|X|T|F)(?![a-z\d]))/giu)) {
    const unit = match[2] ?? match[4]
    if (unit === '칸' && stitchesPerCell == null) continue
    totals.add(Number(match[1] ?? match[3]) * (unit === '칸' ? stitchesPerCell! : 1))
  }
  const stitchOnly = description.trim().match(/^(?:(?:매직\s*링|MR)(?:에| 안에)?\s*)?(\d+)\s*(?:코|HDC|DC|SC|X|T|F)(?:\s*$|\s*[→—])/iu)
  if (!totals.size && stitchOnly) totals.add(Number(stitchOnly[1]))
  const count = [...totals][0]
  return totals.size === 1 && count >= 1 && count <= 10000 ? count : 0
}

function openingRingCount(text: string) {
  const match = text.match(/^\s*(?:[※*]\s*)?(?:매직\s*링|MR\b)(?:\s*(?:안에|에))?(?:\s*(?:짧은뜨기|한길긴뜨기|긴뜨기))?\s*(\d+)\s*(?:코|X|F|T|SC|DC|HDC)(?![a-z\d])/imu)
  const value = Number(match?.[1])
  return value >= 2 && value <= 10000 ? value : 0
}

export function roundType(previous: number | undefined, count: number): RoundType {
  if (!previous || !count || previous === count) return 'straight'
  return count > previous ? 'increase' : 'decrease'
}

export function draftStage(detail: PatternStepDetail, stitchesPerCell = cellsInStep(detail.description)): SizingStage {
  const counts = detail.rounds.map(round => sourceCount(round.description, stitchesPerCell))
  const firstStartsRing = /매직\s*링|\bMR\b/iu.test(detail.rounds[0]?.description ?? '')
  return {
    ...defaultStage, start: counts[0] || defaultStage.start, preserveDescription: true, stitchesPerCell,
    rounds: detail.rounds.map((round, index) => ({
      ...defaultRound, count: counts[index], type: roundType(counts[index - 1], counts[index]),
      response: index === 0 && firstStartsRing ? 'fixed' : 'full',
      fixedRoundCount: index === 0 && firstStartsRing ||
        index === detail.rounds.length - 1 && /(?:마무리|실을?\s*(?:자르|숨기)|실\s*정리)/u.test(round.description),
    })),
  }
}

function numberedRound(round: PatternRound) {
  return /^(?:제\s*)?\d+\s*단$/u.test(round.label.trim())
}

function writtenNumber(label: string | undefined) {
  return Number(label?.match(/\d+/u)?.[0])
}

export function makeSizingDraft(details: PatternStepDetail[], titles: string[] = []): SizingConfig {
  const declaredCells = details.map(detail => cellsInStep(detail.description)).filter(value => value != null)
  const commonCells = new Set(declaredCells).size === 1 ? declaredCells[0] : undefined
  const stages = details.map((detail, index) => {
    if (!detail.rounds.length || !detail.rounds.every(numberedRound)) return null
    const stage = draftStage(detail, cellsInStep(detail.description) ?? commonCells)
    const first = stage.rounds[0]
    if (first && first.count === 0) {
      const ring = openingRingCount(detail.rounds[0].description) || openingRingCount(detail.description)
      if (ring) {
        stage.start = ring
        stage.rounds = updateDraftRound(stage.rounds, 0, { count: ring, response: 'fixed', fixedRoundCount: true })
      }
    }
    const title = titles[index] ?? ''
    if ((/마무리|테두리|자수/u.test(title) || /(?:^|\s)(?:끈|스트랩)(?:\s*$|\s*\()/u.test(title)) &&
        stage.rounds.every(round => round.count === stage.rounds[0].count)) stage.fixedRoundCount = true
    return stage.rounds.some(round => round.count > 0) ? stage : null
  })
  const firstIndex = stages.findIndex(Boolean)
  const first = stages[firstIndex]
  const firstSource = details[firstIndex]
  const firstRow = firstSource?.rounds[0]?.description ?? ''
  const startText = [firstRow, firstSource?.description ?? ''].join('\n')
  const stitch: Stitch = /한길긴뜨기|\d+\s*(?:F|DC)\b/iu.test(firstRow) ? 'double'
    : /긴뜨기|\d+\s*(?:T|HDC)\b/iu.test(firstRow) ? 'half-double' : 'single'
  const chain = Number(startText.match(/^\s*(?:시작\s*)?사슬\s*(\d+)\s*코\s*(?:로\s*시작|$)/mu)?.[1])
  const ring = first?.rounds[0].count ?? 0
  const method = ring >= 2 && /매직\s*링|\bMR\b/iu.test(startText) ? 'magic-ring'
    : first && chain >= 3 && chain * 2 === first.rounds[0].count ? 'chain' : 'flat'
  if (first && method === 'chain') first.start = chain
  if (first && method === 'magic-ring') first.rounds[0] = { ...first.rounds[0], response: 'fixed', fixedRoundCount: true }
  if (first && method === 'flat' && details.length === 1) first.measureHeight = true

  for (let index = firstIndex + 1; firstIndex !== -1 && index < stages.length; index++) {
    const stage = stages[index]
    const preceding = stages[index - 1]
    if (!stage) continue
    const label = details[index].rounds[0].label
    const previousLabel = details[index - 1].rounds.at(-1)?.label
    stage.restartRoundNumber = writtenNumber(label) === 1
    const precedingCount = preceding?.rounds.at(-1)?.count ?? 0
    const offset = precedingCount - stage.rounds[0].count
    const writtenOffset = Number(details[index].description.match(/(\d+)\s*코[^.\r\n]{0,45}(?:뜨지\s*않|남기고|제외|빼고)/u)?.[1])
    if (preceding && !stage.restartRoundNumber && stage.rounds[0].count > 0 &&
        writtenNumber(label) === writtenNumber(previousLabel) + 1 &&
        (offset === 0 || offset > 0 && offset === writtenOffset)) {
      stage.linked = true
      if (offset) {
        stage.offset = offset
        stage.offsetResponse = 'fixed'
      }
    }
  }

  const increases = first?.rounds.slice(1).flatMap((round, index) => {
    const previous = first.rounds[index].count
    return round.count > previous && previous > 0 ? [round.count - previous] : []
  }) ?? []
  const regularIncrease = increases.length && increases[0] <= 100 && increases.every(delta => delta === increases[0])
  return {
    ...defaultSizing, method, stitch, ringStart: method === 'magic-ring' ? ring : stitchRepeats[stitch],
    repeat: method === 'magic-ring' && regularIncrease ? increases[0] : stitchRepeats[stitch],
    stages, autoRepeat: true, automatic: { kind: 'general' },
  }
}

export function updateDraftRound(rounds: SizingRound[], index: number, fields: Partial<SizingRound>) {
  const changed = rounds.map((round, position) => position === index ? { ...round, ...fields } : round)
  if (fields.count === undefined) return changed
  // A revised total affects the change from the previous row and the change into the next row.
  for (const position of [index, index + 1]) {
    const round = changed[position]
    if (round) changed[position] = { ...round, type: roundType(changed[position - 1]?.count, round.count) }
  }
  return changed
}
