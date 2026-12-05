import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { Pattern } from './patterns-api'

const CYC_GUIDE = 'https://craftyarncouncil.com/standards/yarn-weight-system'
const HOOK_GUIDELINES = [
  { minMm: 2.25, maxMm: 3.5, minStitches: 21, maxStitches: 32 },
  { minMm: 3.5, maxMm: 4.5, minStitches: 16, maxStitches: 20 },
  { minMm: 4.5, maxMm: 5.5, minStitches: 12, maxStitches: 17 },
  { minMm: 5.5, maxMm: 6.5, minStitches: 11, maxStitches: 14 },
  { minMm: 6.5, maxMm: 9, minStitches: 8, maxStitches: 11 },
  { minMm: 9, maxMm: 15, minStitches: 7, maxStitches: 9 },
]
const formatLength = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })

function estimateGauge(hookSizeMm: number) {
  const matches = HOOK_GUIDELINES.filter(({ minMm, maxMm }) => hookSizeMm >= minMm && hookSizeMm <= maxMm)
  if (!matches.length) return null
  // Craft Yarn Council lists single-crochet gauge in stitches per four inches (10.16 cm).
  const min = Math.min(...matches.map(({ minStitches }) => minStitches)) * 10 / 10.16
  const max = Math.max(...matches.map(({ maxStitches }) => maxStitches)) * 10 / 10.16
  return { min, max, midpoint: (min + max) / 2 }
}

export function PatternSizing({ pattern, renderSteps }: {
  pattern: Pattern
  renderSteps: (scale: number | null) => ReactNode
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
  const [showOriginal, setShowOriginal] = useState(false)
  const measuredGauge = Number(gaugeInput)
  const target = Number(targetInput)
  const validGauge = measuredGauge >= 1 && measuredGauge <= 200
  const validTarget = target >= 0.1 && target <= 10000
  const reference = !gaugeInput && hookSizeMm != null ? estimateGauge(hookSizeMm) : null
  const gauge = validGauge ? measuredGauge : reference?.midpoint
  const baseline = base != null && gauge ? base * 10 / gauge : null
  const targetStitches = baseline != null && gauge && validTarget ? Math.max(1, Math.round(target * gauge / 10)) : null

  const scale = base != null && targetStitches != null ? targetStitches / base : null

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
                  value={targetInput} onChange={(event) => {
                    setTargetInput(event.target.value)
                    setShowOriginal(false)
                  }} />
              </label>
            </div>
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
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              {validGauge
                ? '실측 게이지로 계산했어요. 같은 실과 뜨는 방법을 기준으로, 코 수는 가장 가까운 정수로 표시해요.'
                : reference
                  ? <>코바늘 굵기 기준의 짧은뜨기 참고치예요. 실과 손땀에 따라 달라져요. 샘플에서 잰 게이지가 있다면 입력해 주세요. <a href={CYC_GUIDE} target="_blank" rel="noreferrer" className="underline">Craft Yarn Council</a></>
                  : '이 도안에서 쓸 실과 뜨는 방법으로 샘플을 떠서, 10 cm에 들어가는 코 수를 입력해 주세요.'}
            </p>
          </>
        )}
      </details>
      {scale != null && (
        <div className="mt-4 rounded-2xl bg-field p-3.5 sm:p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="단계 보기">
            <button type="button" aria-pressed={showOriginal}
              className={'button ' + (showOriginal ? 'button--primary' : 'button--secondary')}
              onClick={() => setShowOriginal(true)}>원본 단계</button>
            <button type="button" aria-pressed={!showOriginal}
              className={'button ' + (!showOriginal ? 'button--primary' : 'button--secondary')}
              onClick={() => setShowOriginal(false)}>변경 단계</button>
          </div>
          {!showOriginal && (
            <p className="mt-2 text-sm leading-relaxed text-muted" role="status">
              목표 {formatLength.format(target)} cm 기준으로 각 단계의 코 수를 비례 조정했어요.
              늘림·줄임 위치와 반복 순서는 원본 단계에서 확인해 주세요.
            </p>
          )}
        </div>
      )}
      {renderSteps(showOriginal ? null : scale)}
    </>
  )
}
