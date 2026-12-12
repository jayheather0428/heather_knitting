import { useState } from 'react'
import type { ReactNode } from 'react'
import { resizePattern } from './pattern-resize'
import type { ResizedRound } from './pattern-resize'
import type { Pattern } from './patterns-api'

const CYC_GUIDE = 'https://craftyarncouncil.com/standards/yarn-weight-system'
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

const referenceDescriptions = {
  lace: '레이스용 한길긴뜨기 게이지로 계산한 참고치예요. 사용한 뜨기 방법에 따라 실제 길이가 달라질 수 있어요.',
  intermediate: '레이스용 한길긴뜨기와 일반 짧은뜨기 표 사이에서 보간한 추정치예요. 실제 길이와 차이가 날 수 있어요.',
  standard: '짧은뜨기 게이지로 계산한 참고치예요. 실과 손땀에 따라 실제 길이가 달라질 수 있어요.',
}
const formatLength = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })

function gaugePer10cm(minStitches: number, maxStitches: number, source: keyof typeof referenceDescriptions) {
  // Craft Yarn Council lists gauge in stitches per four inches (10.16 cm).
  const min = minStitches * 10 / 10.16
  const max = maxStitches * 10 / 10.16
  return { min, max, midpoint: (min + max) / 2, source }
}

function estimateGauge(hookSizeMm: number) {
  if (!Number.isFinite(hookSizeMm) || hookSizeMm < MIN_REFERENCE_HOOK_MM || hookSizeMm > MAX_REFERENCE_HOOK_MM) {
    return null
  }
  if (hookSizeMm <= LACE_GUIDELINE.maxMm) {
    return gaugePer10cm(LACE_GUIDELINE.minStitches, LACE_GUIDELINE.maxStitches, 'lace')
  }

  const fineHook = HOOK_GUIDELINES[0]
  if (hookSizeMm < fineHook.minMm) {
    const fraction = (hookSizeMm - LACE_GUIDELINE.maxMm) / (fineHook.minMm - LACE_GUIDELINE.maxMm)
    return gaugePer10cm(
      LACE_GUIDELINE.minStitches + fraction * (fineHook.minStitches - LACE_GUIDELINE.minStitches),
      LACE_GUIDELINE.maxStitches + fraction * (fineHook.maxStitches - LACE_GUIDELINE.maxStitches),
      'intermediate',
    )
  }

  const matches = HOOK_GUIDELINES.filter(({ minMm, maxMm }) => hookSizeMm >= minMm && hookSizeMm <= maxMm)
  return gaugePer10cm(
    Math.min(...matches.map(({ minStitches }) => minStitches)),
    Math.max(...matches.map(({ maxStitches }) => maxStitches)),
    'standard',
  )
}

const presets = [1, 1.2, 1.5, 2]

export function PatternSizing({ pattern, renderSteps }: {
  pattern: Pattern
  renderSteps: (rows: (ResizedRound[] | null)[] | null, scale: number) => ReactNode
}) {
  const [input, setInput] = useState('1')
  const config = pattern.sizingConfig
  const requestedScale = Number(input)
  const valid = Number.isFinite(requestedScale) && requestedScale >= 0.25 && requestedScale <= 4
  const scale = valid ? requestedScale : 1
  const calculated = config && config.method !== 'free' && config.stages.some(Boolean)
    ? resizePattern(config, pattern.stepDetails?.map((step) => step.rounds) ?? [], scale) : null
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

  const original = scale === 1 ? calculated : resizePattern(config, pattern.stepDetails?.map((step) => step.rounds) ?? [], 1)
  const gauge = estimateGauge(Number(config.strands > 1 ? config.yarnHookMm : pattern.hookSizeMm))
  const width = gauge && calculated.width * 10 / gauge.midpoint
  const originalWidth = gauge && original.width * 10 / gauge.midpoint
  const height = config.rowGauge && calculated.height * 10 / config.rowGauge
  return (
    <>
      <section className="sizing-section mt-4 rounded-2xl border border-line p-3.5 sm:p-4" aria-label="사이즈 변경">
        <h3 className="text-sm font-bold text-accent-dark">사이즈 변경</h3>
        <p className="mt-2 text-sm text-muted">
          기준 {pattern.baseStitchCount ?? original.width}코{originalWidth != null && ' · 예상 약 ' + formatLength.format(originalWidth) + ' cm'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="배율 선택">
          {presets.map((preset) => (
            <button key={preset} type="button" aria-pressed={valid && scale === preset}
              className={'button ' + (valid && scale === preset ? 'button--primary' : 'button--quiet')}
              onClick={() => setInput(String(preset))}>{preset}배</button>
          ))}
        </div>
        <label className="mt-3 block max-w-48">직접 배율 입력
          <input type="number" min={0.25} max={4} step="any" inputMode="decimal" value={input}
            aria-invalid={!valid} onChange={(event) => setInput(event.target.value)} />
        </label>
        {!valid && <p className="mt-1 text-xs text-error">0.25~4배 사이를 입력해 주세요.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
          <div className="rounded-xl bg-field p-3">
            <p className="text-sm font-bold">{config.method === 'magic-ring' ? '예상 둘레' : '예상 가로'}</p>
            {width != null && gauge ? <>
              <p className="mt-1 text-lg font-extrabold">약 {formatLength.format(width)} cm</p>
              <p className="mt-1 text-xs text-muted">
                예상 범위 {formatLength.format(calculated.width * 10 / gauge.max)}–{formatLength.format(calculated.width * 10 / gauge.min)} cm
              </p>
            </> : <p className="mt-1 text-xs text-muted">기준 바늘 굵기의 참고 게이지가 없어요.</p>}
          </div>
          <div className="rounded-xl bg-field p-3">
            <p className="text-sm font-bold">예상 세로</p>
            {height != null ? <>
              <p className="mt-1 text-lg font-extrabold">약 {formatLength.format(height)} cm</p>
              <p className="mt-1 text-xs text-muted">
                단 게이지 기준 참고 범위(±10%) {formatLength.format(height * 0.9)}–{formatLength.format(height * 1.1)} cm
              </p>
            </> : <p className="mt-1 text-xs text-muted">단 게이지가 등록되면 세로 길이를 표시해요.</p>}
          </div>
        </div>
        {calculated.rounded && <p className="mt-2 text-xs font-bold text-accent-dark" role="status">
          {calculated.adjustedCount != null ? '반복 배수에 맞춰 ' + calculated.adjustedCount + '코로 맞췄어요.' : '반복 세트에 맞춰 단 수를 반올림했어요.'}
        </p>}
        {gauge && <p className="mt-2 text-xs leading-relaxed text-muted">
          {config.strands > 1 && '합사한 실 굵기의 권장 바늘 기준이에요. '}{referenceDescriptions[gauge.source]}{' '}
          <a href={CYC_GUIDE} target="_blank" rel="noreferrer" className="underline">Craft Yarn Council</a>
        </p>}
      </section>
      {yarnInfo}
      {renderSteps(calculated.steps, scale)}
    </>
  )
}
