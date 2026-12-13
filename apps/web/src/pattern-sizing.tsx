import { useState } from 'react'
import type { ReactNode } from 'react'
import { resizePattern, stitchNames } from './pattern-resize'
import type { ResizedRound, Stitch } from './pattern-resize'
import type { Pattern } from './patterns-api'
import { readAutomaticRules, resizeAutomatic } from './automatic-sizing'
import { resizedStageText } from './sizing-titles'

const CYC_GUIDE = 'https://craftyarncouncil.com/standards/yarn-weight-system'
const STITCH_COMPARISON = 'https://crochetcharter.com/tools/crochet-gauge-calculator'
// Relative horizontal gauges for a 5 mm hook and worsted yarn in the linked sample.
const referenceStitches = { single: 16, 'half-double': 14, double: 13 }
const referenceRows = { single: 18, 'half-double': 11, double: 8 }
const LACE_GUIDELINE = { minMm: 1.4, maxMm: 1.6, minStitches: 32, maxStitches: 42 }
const HOOK_GUIDELINES = [
  { minMm: 2.25, maxMm: 3.5, minStitches: 21, maxStitches: 32 },
  { minMm: 3.5, maxMm: 4.5, minStitches: 16, maxStitches: 20 },
  { minMm: 4.5, maxMm: 5.5, minStitches: 12, maxStitches: 17 },
  { minMm: 5.5, maxMm: 6.5, minStitches: 11, maxStitches: 14 },
  { minMm: 6.5, maxMm: 9, minStitches: 8, maxStitches: 11 },
  { minMm: 9, maxMm: 15, minStitches: 7, maxStitches: 9 },
]
const MIN_REFERENCE_HOOK_MM = LACE_GUIDELINE.minMm
const MAX_REFERENCE_HOOK_MM = HOOK_GUIDELINES[HOOK_GUIDELINES.length - 1].maxMm

const formatLength = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })

function referenceGauge(minStitches: number, maxStitches: number, adjusted: boolean) {
  // Craft Yarn Council lists gauge in stitches per four inches (10.16 cm).
  const min = minStitches * 10 / 10.16
  const max = maxStitches * 10 / 10.16
  return { min, max, midpoint: (min + max) / 2, adjusted }
}

function estimateGauge(hookSizeMm: number, stitch: Stitch) {
  if (!Number.isFinite(hookSizeMm) || hookSizeMm < MIN_REFERENCE_HOOK_MM || hookSizeMm > MAX_REFERENCE_HOOK_MM) {
    return null
  }
  const laceRatio = referenceStitches[stitch] / referenceStitches.double
  const standardRatio = referenceStitches[stitch] / referenceStitches.single
  if (hookSizeMm <= LACE_GUIDELINE.maxMm) {
    return referenceGauge(LACE_GUIDELINE.minStitches * laceRatio, LACE_GUIDELINE.maxStitches * laceRatio, stitch !== 'double')
  }

  const fineHook = HOOK_GUIDELINES[0]
  if (hookSizeMm < fineHook.minMm) {
    const fraction = (hookSizeMm - LACE_GUIDELINE.maxMm) / (fineHook.minMm - LACE_GUIDELINE.maxMm)
    return referenceGauge(
      LACE_GUIDELINE.minStitches * laceRatio * (1 - fraction) + fineHook.minStitches * standardRatio * fraction,
      LACE_GUIDELINE.maxStitches * laceRatio * (1 - fraction) + fineHook.maxStitches * standardRatio * fraction,
      true,
    )
  }

  const matches = HOOK_GUIDELINES.filter(({ minMm, maxMm }) => hookSizeMm >= minMm && hookSizeMm <= maxMm)
  return referenceGauge(
    Math.min(...matches.map(({ minStitches }) => minStitches)) * standardRatio,
    Math.max(...matches.map(({ maxStitches }) => maxStitches)) * standardRatio,
    stitch !== 'single',
  )
}

const presets = [1, 1.2, 1.5, 2]

export function PatternSizing({ pattern, renderSteps, initialScale = 1 }: {
  pattern: Pattern
  initialScale?: number
  renderSteps: (rows: (ResizedRound[] | null)[] | null, scale: number, display?: Pattern) => ReactNode
}) {
  const [input, setInput] = useState(String(initialScale))
  const config = pattern.sizingConfig
  const kind = config?.automatic?.kind
  const rules = kind && kind !== 'general' ? readAutomaticRules(pattern, kind) : null
  const minimumScale = rules && rules.kind === 'brim-bonnet' ? rules.minimumScale : 0.25
  const requestedScale = Number(input)
  const valid = Number.isFinite(requestedScale) && requestedScale >= minimumScale && requestedScale <= 4
  const scale = valid ? requestedScale : 1
  const automatic = config && rules ? resizeAutomatic(pattern, config, rules, scale) : null
  const manual = config && (!kind || kind === 'general') && config.method !== 'free' && config.stages.some(Boolean)
  const originals = pattern.stepDetails?.map((step) => step.rounds) ?? []
  const calculated = automatic ?? (manual ? resizePattern(config, originals, scale) : null)
  const yarnWeight = pattern.baseYarnWeightG == null ? null : pattern.baseYarnWeightG * (calculated ? scale ** 2 : 1)
  const yarnInfo = yarnWeight == null ? null : (
    <p className="mt-4 rounded-xl bg-field p-3 text-sm font-bold text-ink" aria-live="polite">
      예상 실 소요량 약 {formatLength.format(yarnWeight)} g
    </p>
  )

  if (!config || !calculated) {
    return (
      <>
        <p className="mt-4 text-sm text-muted">이 도안은 사이즈 조절을 지원하지 않아요.</p>
        {yarnInfo}
        {renderSteps(null, 1)}
      </>
    )
  }

  const original = scale === 1 ? calculated : rules ? resizeAutomatic(pattern, config, rules, 1) : resizePattern(config, originals, 1)
  const measuredGauge = pattern.gaugeStitchesPer10cm
  const reference = measuredGauge == null
    ? estimateGauge(Number(config.strands > 1 ? config.yarnHookMm : pattern.hookSizeMm), config.stitch) : null
  const gauge = measuredGauge ?? reference?.midpoint
  const width = gauge == null ? null : calculated.width * 10 / gauge
  const originalWidth = gauge == null ? null : original.width * 10 / gauge
  const rowRatio = referenceRows[config.stitch] / referenceStitches[config.stitch]
  const selectedHeightRows = kind === 'general' ? calculated.steps.reduce((count, rows, index) =>
    count + (config.stages[index]?.measureHeight ? rows?.length ?? 0 : 0), 0) : 0
  const heightRows = selectedHeightRows || calculated.height
  const rowGauge = config.rowGauge ?? ((rules || selectedHeightRows > 0) && gauge != null ? gauge * rowRatio : null)
  const height = rowGauge && heightRows * 10 / rowGauge
  const estimatedRows = config.rowGauge == null && rowGauge != null
  const heightTitle = rules && rules.kind === 'brim-bonnet' ? '예상 옆면 높이' : '예상 세로'
  return (
    <>
      <section className="sizing-section mt-4 rounded-2xl border border-line p-3.5 sm:p-4" aria-label="사이즈 변경">
        <h3 className="text-sm font-bold text-accent-dark">사이즈 변경</h3>
        <p className="mt-2 text-sm text-muted">
          기준 {rules ? original.width : pattern.baseStitchCount ?? original.width}코{originalWidth != null && ' · 예상 약 ' + formatLength.format(originalWidth) + ' cm'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="배율 선택">
          {presets.map((preset) => (
            <button key={preset} type="button" aria-pressed={valid && scale === preset}
              className={'button ' + (valid && scale === preset ? 'button--primary' : 'button--quiet')}
              onClick={() => setInput(String(preset))}>{preset}배</button>
          ))}
        </div>
        <label className="mt-3 block max-w-48">직접 배율 입력
          <input type="number" min={minimumScale} max={4} step="any" inputMode="decimal" value={input}
            aria-invalid={!valid} onChange={(event) => setInput(event.target.value)} />
        </label>
        {!valid && <p className="mt-1 text-xs text-error">{minimumScale}~4배 사이를 입력해 주세요.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
          <div className="rounded-xl bg-field p-3">
            <p className="text-sm font-bold">{config.method === 'magic-ring' ? '예상 둘레' : '예상 가로'}</p>
            {width != null ? <>
              <p className="mt-1 text-lg font-extrabold">약 {formatLength.format(width)} cm</p>
              <p className="mt-1 text-xs text-muted">
                {reference
                  ? '예상 범위 ' + formatLength.format(calculated.width * 10 / reference.max) + '–' +
                    formatLength.format(calculated.width * 10 / reference.min) + ' cm'
                  : measuredGauge != null && '실측 게이지 · 10 cm당 ' + measuredGauge.toLocaleString('ko-KR') + '코'}
              </p>
            </> : <p className="mt-1 text-xs text-muted">기준 바늘 굵기의 참고 게이지가 없어요.</p>}
          </div>
          <div className="rounded-xl bg-field p-3">
            <p className="text-sm font-bold">{heightTitle}</p>
            {height != null ? <>
              <p className="mt-1 text-lg font-extrabold">약 {formatLength.format(height)} cm</p>
              <p className="mt-1 text-xs text-muted">
                {estimatedRows
                  ? (kind === 'general' ? '선택한 단계 ' : rules && rules.kind === 'brim-bonnet' ? '원형 옆면 ' : '몸통과 입구 ') + heightRows + '단 · 자동 추정'
                  : '단 게이지 기준 참고 범위(±10%) ' + formatLength.format(height * 0.9) + '–' + formatLength.format(height * 1.1) + ' cm'}
              </p>
            </> : <p className="mt-1 text-xs text-muted">
              {kind === 'general' && !selectedHeightRows ? '도안에서 높이를 만드는 단계를 지정하면 예상 높이를 표시해요.'
                : '등록된 단 게이지나 참고 범위가 있으면 세로 길이를 표시해요.'}
            </p>}
          </div>
        </div>
        {calculated.rounded && <p className="mt-2 text-xs font-bold text-accent-dark" role="status">
          {calculated.adjustedCount != null ? '반복 배수에 맞춰 ' + calculated.adjustedCount + '코로 맞췄어요.' : '반복 세트에 맞춰 단 수를 반올림했어요.'}
        </p>}
        {(reference || estimatedRows) && <p className="mt-2 text-xs leading-relaxed text-muted">
          {reference && config.strands > 1 && '합사용 권장 바늘을 적용했어요. '}
          {stitchNames[config.stitch]} 기준 추정치예요. 실과 손땀에 따라 실제 길이가 달라질 수 있어요.{' '}
          {reference && <a href={CYC_GUIDE} target="_blank" rel="noreferrer" className="underline">Craft Yarn Council</a>}
          {(reference?.adjusted || estimatedRows) && <>
            {reference && ' · '}<a href={STITCH_COMPARISON} target="_blank" rel="noreferrer" className="underline">기법별 보정 참고</a>
          </>}
        </p>}
      </section>
      {yarnInfo}
      {renderSteps(kind && scale === 1 ? null : calculated.steps, scale,
        automatic?.display ?? resizedStageText(pattern, config, calculated.steps, scale))}
    </>
  )
}
