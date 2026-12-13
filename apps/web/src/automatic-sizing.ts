import { readBonnetRules, resizeBonnet } from './bonnet-sizing'
import { defaultRound, defaultSizing, defaultStage, resizePattern } from './pattern-resize'
import type { PilotSizing, SizingConfig, SizingStage } from './pattern-resize'
import type { Pattern, PatternRound, PatternStepDetail } from './patterns-api'

type SizingSource = Pick<Pattern, 'stepDetails' | 'stepTitles'>

function roundTotal(round: PatternRound) {
  const totals = [...round.description.matchAll(/\(\s*(?:총\s*)?(\d+)\s*코\s*\)/gu)]
  return Number(totals.at(-1)?.[1])
}

function repeatCount(text: string) {
  return Number(text.match(/×\s*(\d+)/u)?.[1])
}

function readDrawstringRules(source: SizingSource) {
  const details = source.stepDetails ?? []
  const [base, body, opening, ties] = details
  if (details.length !== 4 || !base.rounds[0] || !body.rounds.length || opening.rounds.length !== 3 ||
      !ties.rounds.some(({ label }) => /^끈\s*\d+$/u.test(label))) return null
  const ringStart = Number(base.rounds[0].description.match(/매직\s*링\s*(\d+)\s*X\b/iu)?.[1])
  const baseCounts = base.rounds.map(roundTotal)
  const repeat = baseCounts[1] - ringStart
  if (!(ringStart >= 2 && repeat >= 1) || baseCounts.some((count, index) => count !== ringStart + index * repeat)) return null
  const end = baseCounts.at(-1)!
  const holes = repeatCount(opening.rounds[0].description)
  if (!/스킵|건너뛰기/u.test(opening.rounds[0].description) || !/마무리/u.test(opening.rounds[2].description) || holes * 2 !== end ||
      repeatCount(opening.rounds[1].description) !== holes || [...body.rounds, ...opening.rounds].some(round => roundTotal(round) !== end)) return null
  if (!ties.rounds.some(({ description }) => description.includes(opening.rounds[0].label + ' 구멍 ' + holes + '개'))) return null

  const stages: (SizingStage | null)[] = [base, body, opening].map((detail, stageIndex) => ({
    ...defaultStage,
    start: roundTotal(detail.rounds[0]),
    linked: stageIndex !== 0,
    preserveDescription: true,
    fixedRoundCount: stageIndex === 2,
    rounds: detail.rounds.map((round, position) => ({
      ...defaultRound, count: roundTotal(round),
      type: stageIndex === 0 && position > 0 ? 'increase' : 'straight',
      fixedRoundCount: stageIndex === 1 && /뒤이랑|\bBLO\b/iu.test(round.description),
    })),
  }))
  return { ringStart, repeat, end, holes, stages: [...stages, null] }
}

export function readAutomaticRules(source: SizingSource, kind: PilotSizing['kind']) {
  const pouch = kind !== 'brim-bonnet' && readDrawstringRules(source)
  if (pouch) return { kind: 'drawstring-pouch' as const, ...pouch }
  const bonnet = kind !== 'drawstring-pouch' && readBonnetRules(source)
  if (bonnet) return { kind: 'brim-bonnet' as const, ...bonnet }
  return null
}

export function automaticConfig(rules: NonNullable<ReturnType<typeof readAutomaticRules>>, stageCount: number, scaleTies = true): SizingConfig {
  return {
    ...defaultSizing, method: 'magic-ring', ringStart: rules.ringStart,
    stitch: rules.kind === 'drawstring-pouch' ? 'single' : 'double',
    repeat: rules.kind === 'drawstring-pouch' ? rules.repeat : rules.increment,
    stages: Array.from({ length: stageCount }, () => null),
    automatic: { kind: rules.kind, scaleTies },
  }
}

function bonnetDisplay(pattern: Pattern, rules: NonNullable<ReturnType<typeof readBonnetRules>>, scale: number,
  sized: ReturnType<typeof resizeBonnet>, scaleTies: boolean) {
  const stepTitles = [...(pattern.stepTitles ?? [])]
  const stepDetails = [...(pattern.stepDetails ?? [])]
  const brim = stepDetails[2]
  if (scale === 1) {
    const [preparation, ...rounds] = brim.rounds
    stepDetails[2] = { rounds, description: [preparation.label + '을 마친 뒤 ' + preparation.description, brim.description].filter(Boolean).join('\n\n') }
    return { ...pattern, stepDetails }
  }

  sized.steps.forEach((rows, index) => {
    if (!rows?.length || !stepTitles[index]) return
    stepTitles[index] = stepTitles[index].replace(/\d+~\d+단/u, rows[0].label.replace(/단$/u, '') + '~' + rows.at(-1)!.label)
    if (index === 1) stepTitles[index] = stepTitles[index].replace(/원형 \d+단 더/u, '원형 ' + rows.length + '단 더')
  })
  const lastBody = sized.steps[1]!.at(-1)!
  stepDetails[2] = {
    ...brim,
    description: lastBody.label + '을 마친 뒤 목 뒤 ' + rules.neck + '코를 남기고 ' + (lastBody.count - rules.neck) +
      '코로 챙을 시작해요. 첫 단부터 ' + rules.cadence + '단마다 늘리고, 양끝 늘림 구간을 유지하면서 가운데 ' +
      rules.middle.repetitions + '구간을 각각 1코씩 늘려요.',
  }
  if (scaleTies && stepDetails[3]) {
    stepDetails[3] = { ...stepDetails[3], description: stepDetails[3].description.replace(
      /^([^\r\n]*끈\s+\d+\s*:[^\r\n]*)$/gmu,
      (line) => line.replace(/(\d+)(\s*코)/gu, (_, digits, unit) => Math.max(1, Math.round(Number(digits) * sized.width / rules.crownEnd)) + unit),
    ) }
  }
  if (stepDetails[4]) stepDetails[4] = {
    ...stepDetails[4],
    description: '아래는 원본 크기의 자수 배치와 단 번호예요. 완성된 보넷에 꽃을 먼저 놓아 보고 간격을 고르게 조절해 주세요.\n\n' +
      stepDetails[4].description,
  }
  return { ...pattern, stepTitles, stepDetails }
}

function pouchDisplay(pattern: Pattern, scale: number, originalHoles: number, scaleTies: boolean,
  steps: ReturnType<typeof resizePattern>['steps']) {
  const details = pattern.stepDetails ?? []
  const eyelet = steps[2]?.[0]
  const holes = eyelet && repeatCount(eyelet.description)
  if (scale === 1 || !holes || !eyelet) return pattern
  const originalLabel = details[2].rounds[0].label
  const stepDetails = details.map((detail, index): PatternStepDetail => index === 3 ? {
    ...detail,
    rounds: detail.rounds.map(round => {
      const linked = round.description.replace(originalLabel + ' 구멍 ' + originalHoles + '개', eyelet.label + ' 구멍 ' + holes + '개')
      const description = scaleTies && /^끈\s*\d+$/u.test(round.label)
        ? linked.replace(/^(\d+)([ \t]*CH)\b/iu, (_, count, unit) => Math.max(1, Math.round(Number(count) * holes / originalHoles)) + unit)
        : linked
      return { ...round, description }
    }),
  } : detail)
  return { ...pattern, stepDetails }
}

export function resizeAutomatic(pattern: Pattern, config: SizingConfig, rules: NonNullable<ReturnType<typeof readAutomaticRules>>, scale: number) {
  const scaleTies = config.automatic && 'scaleTies' in config.automatic ? config.automatic.scaleTies : true
  if (rules.kind === 'brim-bonnet') {
    const result = resizeBonnet(rules, scale)
    return { ...result, display: bonnetDisplay(pattern, rules, scale, result, scaleTies) }
  }
  const result = resizePattern({ ...config, stages: rules.stages, repeat: rules.repeat, ringStart: rules.ringStart },
    pattern.stepDetails?.map(step => step.rounds) ?? [], scale)
  return {
    ...result, height: (result.steps[1]?.length ?? 0) + (result.steps[2]?.length ?? 0),
    display: pouchDisplay(pattern, scale, rules.holes, scaleTies, result.steps),
  }
}
