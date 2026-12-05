import { useId, useState } from 'react'
import type { ReactNode } from 'react'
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
const DEFAULT_REFERENCE_HOOK_MM = 4
const MIN_REFERENCE_HOOK_MM = LACE_GUIDELINE.minMm
const MAX_REFERENCE_HOOK_MM = HOOK_GUIDELINES[HOOK_GUIDELINES.length - 1].maxMm
const referenceHookRange = MIN_REFERENCE_HOOK_MM + '–' + MAX_REFERENCE_HOOK_MM + ' mm'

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

export function PatternSizing({ pattern, renderSteps }: {
  pattern: Pattern
  renderSteps: (adjustStitches: ((count: number) => number) | null) => ReactNode
}) {
  const { hookSizeMm, baseStitchCount, gaugeStitchesPer10cm, stepTitles, stepStitchCounts } = pattern
  const options = stepStitchCounts?.flatMap((stitches, index) => stitches === null
    ? []
    : [{ index, stitches, title: stepTitles?.[index] === (index + 1) + '단계' ? undefined : stepTitles?.[index] }]) ?? []
  const stepSelectId = useId()
  const [selectedStep, setSelectedStep] = useState(options[0]?.index)
  const base = options.find(({ index }) => index === selectedStep)?.stitches ?? baseStitchCount
  const [gaugeInput, setGaugeInput] = useState(String(gaugeStitchesPer10cm ?? ''))
  const [targetInput, setTargetInput] = useState('')
  const [referenceHookInput, setReferenceHookInput] = useState(String(DEFAULT_REFERENCE_HOOK_MM))
  const measuredGauge = Number(gaugeInput)
  const target = Number(targetInput)
  const validGauge = measuredGauge >= 1 && measuredGauge <= 200
  const validTarget = target >= 0.1 && target <= 10000
  const savedHookGauge = hookSizeMm == null ? null : estimateGauge(hookSizeMm)
  const showReferenceHook = !gaugeInput && savedHookGauge == null
  const reference = !gaugeInput ? savedHookGauge ?? estimateGauge(Number(referenceHookInput)) : null
  const gauge = validGauge ? measuredGauge : reference?.midpoint
  const baseline = base != null && gauge ? base * 10 / gauge : null
  const nominalTarget = baseline != null && gauge && validTarget ? Math.max(1, Math.round(target * gauge / 10)) : null
  const scale = base != null && nominalTarget != null ? nominalTarget / base : null

  const knownCounts = new Set(
    (stepStitchCounts ?? []).filter((count) => count != null)
      .concat(pattern.stepStitchMentions?.flatMap((mentions) => mentions.map(({ count }) => count)) ?? []),
  )
  const adjustStitches = scale == null ? null : (count: number) => {
    // Round the smallest stated count in a doubling sequence, then scale its multiples exactly.
    let unit = count
    while (unit >= 2 && unit % 2 === 0 && knownCounts.has(unit / 2)) unit /= 2
    return Math.max(1, Math.round(unit * scale)) * (count / unit)
  }
  const targetStitches = base != null && adjustStitches ? adjustStitches(base) : null

  return (
    <>
      <details className="sizing-section mt-4 rounded-2xl border border-line p-3.5 sm:p-4">
        <summary className="cursor-pointer text-sm font-bold text-accent-dark">사이즈 변경</summary>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {base == null
            ? '단계 설명에 ‘총 40코’처럼 적으면 예상 길이와 목표 길이에 필요한 코 수를 계산할 수 있어요.'
            : '가로 한 줄이나 둘레 한 바퀴에 해당하는 단계를 기준으로 계산해요.'}
        </p>
        {base != null && (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {options.length > 1 ? (
                <div>
                  <label htmlFor={stepSelectId}>기준 단계</label>
                  <select id={stepSelectId} value={selectedStep} onChange={(event) => setSelectedStep(Number(event.target.value))}>
                    {options.map(({ index, title, stitches }) => (
                      <option key={index} value={index}>{index + 1}단계{title && ' · ' + title} ({stitches}코)</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <p className="text-[.82rem] font-bold">기준 코 수</p>
                  <p className="mt-2 text-lg font-extrabold">{base}코</p>
                </div>
              )}
              <label>실측 게이지 (10 cm당 코 수)
                <input type="number" inputMode="decimal" min={1} max={200} step={0.01} placeholder="예: 20"
                  value={gaugeInput} onChange={(event) => setGaugeInput(event.target.value)} />
              </label>
              <label>목표 길이 (cm)
                <input type="number" inputMode="decimal" min={0.1} max={10000} step="any" placeholder="예: 26"
                  value={targetInput} onChange={(event) => setTargetInput(event.target.value)} />
              </label>
            </div>
            {showReferenceHook && (
              <div className="mt-4 rounded-xl bg-field p-3">
                <label className="block sm:max-w-56">참고용 코바늘 굵기 (mm)
                  <input type="number" inputMode="decimal" min={MIN_REFERENCE_HOOK_MM} max={MAX_REFERENCE_HOOK_MM} step="any"
                    value={referenceHookInput} onChange={(event) => setReferenceHookInput(event.target.value)} />
                </label>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {hookSizeMm == null ? '이 도안에는 코바늘 굵기가 등록되어 있지 않아요.' : '도안의 코바늘 굵기가 참고 범위(' + referenceHookRange + ') 밖이에요.'}
                  {' 참고용 굵기의 기본값은 4 mm이며, 이 값은 도안에 저장되지 않아요.'}
                </p>
              </div>
            )}
            <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-live="polite">
              <div className="rounded-2xl bg-field p-4">
                <p className="text-sm font-bold text-muted">예상 길이</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums">
                  {baseline == null ? '—' : '약 ' + formatLength.format(baseline) + ' cm'}
                </p>
                {reference && (
                  <p className="mt-1 text-xs text-muted">
                    예상 범위 {formatLength.format(base * 10 / reference.max)}–{formatLength.format(base * 10 / reference.min)} cm
                  </p>
                )}
              </div>
              <div className="rounded-2xl bg-accent-soft p-4 text-accent-dark">
                <p className="text-sm font-bold">목표 길이에 필요한 코 수</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums">
                  {targetStitches == null ? '—' : targetStitches.toLocaleString('ko-KR') + '코'}
                </p>
                {targetStitches != null && targetStitches !== nominalTarget && (
                  <p className="mt-1 text-xs">두 배 코 수 관계를 유지하도록 보정했어요.</p>
                )}
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              {validGauge
                ? '실측 게이지로 계산했어요. 같은 실과 뜨는 방법을 기준으로, 코 수를 정수로 표시해요.'
                : reference
                  ? <>{referenceDescriptions[reference.source]} 샘플에서 잰 게이지가 있다면 입력해 주세요. <a href={CYC_GUIDE} target="_blank" rel="noreferrer" className="underline">Craft Yarn Council</a></>
                  : showReferenceHook
                    ? '참고용 코바늘 굵기를 ' + referenceHookRange + '로 입력하거나 실측 게이지를 입력해 주세요.'
                    : '실측 게이지는 10 cm당 1~200코 사이로 입력해 주세요.'}
            </p>
          </>
        )}
      </details>
      {scale != null && (
        <p className="mt-4 rounded-2xl bg-field p-3.5 text-sm leading-relaxed text-muted sm:p-4" role="status">
          목표 {formatLength.format(target)} cm 기준으로, 단계 설명에 원본 → 변경 코 수를 표시했어요.
          원본에서 두 배인 코 수는 변경 후에도 두 배로 맞췄어요. 늘림·줄임 위치와 반복 순서는 도안 설명을 참고해 주세요.
        </p>
      )}
      {renderSteps(adjustStitches)}
    </>
  )
}
