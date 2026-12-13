import { useState } from 'react'
import {
  defaultRound, generateSizingRounds, stitchNames, stitchRepeats,
} from './pattern-resize'
import type { Response, RoundType, SizingConfig, SizingMethod, SizingRound, SizingStage, Stitch } from './pattern-resize'
import type { PatternRound } from './patterns-api'
import { updateDraftRound } from './sizing-draft'

const methods = { free: '기타(자유)', 'magic-ring': '매직링', chain: '사슬', flat: '평면' } as const
const types = { increase: '늘림', straight: '직선', decrease: '줄임' } as const
const responses = { full: '전체 비례', gentle: '완만 비례', fixed: '완전 고정' } as const

export function SizingSettings({ config, change, detectedRepeat, gauge, changeGauge }: {
  config: SizingConfig
  change: (value: SizingConfig) => void
  detectedRepeat: number | null
  gauge: string
  changeGauge: (value: string) => void
}) {
  function update(value: Partial<SizingConfig>) { change({ ...config, ...value }) }
  return (
    <section className="form-section">
      <h2>사이즈 조절 설정</h2>
      <label className="mt-3 block">뜨는 방식
        <select aria-label="뜨는 방식" value={config.method} onChange={(event) => update({ method: event.target.value as SizingMethod })}>
          {Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {config.method !== 'free' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label>뜨기 기법
            <select aria-label="뜨기 기법" value={config.stitch} onChange={(event) => {
              const stitch = event.target.value as Stitch
              update({ stitch, repeat: stitchRepeats[stitch] })
            }}>
              {Object.entries(stitchNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {config.method === 'magic-ring' && <label>매직링 시작 코
            <input type="number" min={2} max={10000} required
              value={config.ringStart || ''} onChange={(event) => update({ ringStart: Number(event.target.value) })} />
          </label>}
          <div>
            <label>{config.autoRepeat ? '자동 계산 값이 없을 때 쓸 반복 배수' : '기본 반복 배수'}
              <input type="number" min={1} max={100} required value={config.repeat || ''}
                onChange={(event) => update({ repeat: Number(event.target.value) })} />
            </label>
            <label className="mt-2 flex items-center gap-2">
              <input className="size-4! w-4!" type="checkbox" checked={config.autoRepeat ?? false}
                onChange={(event) => update({ autoRepeat: event.target.checked })} />
              단별 코 수로 반복 배수 자동 계산
            </label>
            {config.autoRepeat && <p className="mt-1 text-xs text-muted">
              {detectedRepeat == null
                ? '쓸 수 있는 코 수 차이가 없어 입력한 기본값을 사용해요.'
                : '자동 계산한 ' + detectedRepeat + '코를 반복 배수가 0인 단에 적용해요.'}
            </p>}
          </div>
          <label>가로 실측 게이지 (10 cm당 코 수)
            <input type="number" inputMode="decimal" min={1} max={200} step={0.01} value={gauge}
              onChange={(event) => changeGauge(event.target.value)} />
          </label>
          <label>단 게이지 (10 cm당 단 수)
            <input type="number" min={1} max={200} step={0.01} value={config.rowGauge ?? ''}
              onChange={(event) => update({ rowGauge: event.target.value ? Number(event.target.value) : null })} />
          </label>
          <label>권장 코바늘 범위
            <input maxLength={120} placeholder="예: 2.5~3.0 mm" value={config.recommendedHook}
              onChange={(event) => update({ recommendedHook: event.target.value })} />
          </label>
          <label>합사 겹 수
            <input type="number" min={1} max={10} required value={config.strands || ''}
              onChange={(event) => update({ strands: Number(event.target.value) })} />
          </label>
          {config.strands > 1 && <label>합사한 실 굵기의 권장 바늘 (mm)
            <input type="number" min={1.4} max={15} step={0.01} required value={config.yarnHookMm ?? ''}
              onChange={(event) => update({ yarnHookMm: event.target.value ? Number(event.target.value) : null })} />
          </label>}
        </div>
      )}
    </section>
  )
}

export function SizingStageEditor({ stage, change, method, first, firstRoundNumber, baseRepeat, autoRepeat, originals, changeOriginal, removeOriginal, compact = false }: {
  stage: SizingStage
  change: (value: SizingStage) => void
  method: SizingMethod
  first: boolean
  firstRoundNumber: number
  baseRepeat: number
  autoRepeat: boolean
  compact?: boolean
  originals: PatternRound[]
  changeOriginal: (index: number, values: Partial<PatternRound>) => void
  removeOriginal: (index: number) => void
}) {
  const [rowCount, setRowCount] = useState(1)
  const [rowType, setRowType] = useState<RoundType>('straight')
  const [customRepeat, setCustomRepeat] = useState('')
  const [generated, setGenerated] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const fixedStart = first && method === 'magic-ring'
  const stageRepeat = stage.repeatOverride ?? baseRepeat
  const rowRepeat = customRepeat ? Number(customRepeat) : stageRepeat
  function update(values: Partial<SizingStage>) { change({ ...stage, ...values }) }
  function changeRound(index: number, values: Partial<SizingRound>) {
    update({ rounds: stage.rounds.map((row, position) => position === index ? { ...row, ...values } : row) })
  }
  const heightOption = compact && <label className="flex items-center gap-2">
    <input className="size-4! w-4!" type="checkbox" checked={stage.measureHeight ?? false}
      onChange={(event) => update({ measureHeight: event.target.checked })} />
    세로 높이 계산에 포함
  </label>

  if (compact && !showDetails) return (
    <div className="mt-4 grid gap-3 rounded-xl border border-line p-3">
      <label className="flex items-center gap-2">
        <input className="size-4! w-4!" type="checkbox" checked={stage.fixedRoundCount ?? false}
          onChange={(event) => update({ fixedRoundCount: event.target.checked })} />
        단 수 고정
      </label>
      {heightOption}
      {first && method === 'chain' && <label className="block">시작 사슬 코 수
        <input required type="number" min={3} max={10000} value={stage.start || ''}
          onChange={(event) => update({ start: Number(event.target.value) })} />
      </label>}
      {stage.rounds.map((row, index) => {
        const original = originals[index]
        const label = original?.label || firstRoundNumber + index + '단'
        const count = fixedStart && index === 0 ? stage.start : row.count
        return <fieldset key={index} className="grid gap-2 rounded-lg border border-line p-2 sm:grid-cols-2">
          <legend className="px-1 text-sm font-bold">{label}</legend>
          {original?.description && <p className="text-xs text-muted wrap-anywhere sm:col-span-2">{original.description}</p>}
          <label>코 수
            <input type="number" required min={1} max={10000} readOnly={fixedStart && index === 0} value={count || ''}
              onChange={(event) => update({ rounds: updateDraftRound(stage.rounds, index, { count: Number(event.target.value) }) })} />
          </label>
          <label className="flex items-center gap-2">
            <input className="size-4! w-4!" type="checkbox" checked={row.fixedRoundCount ?? false}
              onChange={(event) => changeRound(index, { fixedRoundCount: event.target.checked })} />
            이 단 1회 유지
          </label>
          {!count && <p className="text-xs font-semibold text-error sm:col-span-2">확인 필요 · 원문의 총 코 수를 입력해 주세요.</p>}
        </fieldset>
      })}
      <div className="flex flex-wrap gap-2">
        <button className="button button--secondary" type="button" disabled={stage.rounds.length >= 100}
          onClick={() => update({ rounds: [...stage.rounds, { ...defaultRound, count: 0 }] })}>+ 계산 단 추가</button>
        <button className="button button--quiet" type="button" onClick={() => setShowDetails(true)}>상세 계산 설정</button>
      </div>
    </div>
  )

  return (
    <div className="mt-4 grid gap-3 rounded-xl border border-line p-3">
      {compact && <button type="button" className="button button--quiet justify-self-start" onClick={() => setShowDetails(false)}>기본 설정 보기</button>}
      <div className="rounded-lg bg-field p-3">
        <label className="flex items-center gap-2">
          <input className="size-4! w-4!" type="checkbox" checked={stage.preserveDescription ?? false}
            onChange={(event) => update({ preserveDescription: event.target.checked })} />
          원본 단 설명 사용
        </label>
        {stage.preserveDescription && <>
          <p className="mt-2 text-xs text-muted">
            각 단에 적은 뜨기 방법은 유지하고, ‘총 16코’ 또는 ‘총 8칸’ 같은 수량 표시를 바꿔요.
          </p>
          <label className="mt-2 block">1칸당 코 수 (선택)
            <input type="number" min={1} max={100} placeholder="예: 2" value={stage.stitchesPerCell ?? ''}
              onChange={(event) => update({ stitchesPerCell: event.target.value === '' ? undefined : Number(event.target.value) })} />
          </label>
        </>}
      </div>
      {!first && <label className="flex items-center gap-2">
        <input className="size-4! w-4!" type="checkbox" checked={stage.linked} onChange={(event) => update({ linked: event.target.checked })} />
        이전 계산 단계 끝 코 수 이어받기
      </label>}
      {compact && !first && <label className="flex items-center gap-2">
        <input className="size-4! w-4!" type="checkbox" checked={stage.restartRoundNumber ?? false}
          onChange={(event) => update({ restartRoundNumber: event.target.checked })} />
        이 단계에서 단 번호 다시 시작
      </label>}
      <label className="flex items-center gap-2">
        <input className="size-4! w-4!" type="checkbox" checked={stage.fixedRoundCount ?? false}
          onChange={(event) => update({ fixedRoundCount: event.target.checked })} />
        단 수 고정
      </label>
      {stage.fixedRoundCount && <p className="text-xs text-muted">배율을 바꿔도 이 단계의 단 수는 그대로예요.</p>}
      {heightOption}
      <div className="grid gap-2 sm:grid-cols-2">
        <label>{first && method === 'chain' ? '시작 사슬 코 수' : fixedStart ? '매직링 시작 코 수' : '자동 생성 시작 코 수'}
          <input required type="number" value={stage.start || ''} min={first && method === 'chain' ? 3 : 1} max={10000}
            readOnly={fixedStart} onChange={(event) => update({ start: Number(event.target.value) })} />
        </label>
        <label>반복 세트 단 수
          <input required type="number" min={1} max={100} value={stage.setSize || ''}
            onChange={(event) => update({ setSize: Number(event.target.value) })} />
        </label>
        <label>이 단계의 반복 배수 (선택)
          <input type="number" min={1} max={100} value={stage.repeatOverride ?? ''} placeholder={baseRepeat ? '기본값 ' + baseRepeat : undefined}
            onChange={(event) => update({ repeatOverride: event.target.value === '' ? undefined : Number(event.target.value) })} />
          {autoRepeat && <span className="mt-1 block text-xs text-muted">입력하면 이 단계는 기본 반복 배수 자동 계산에서 빠져요.</span>}
        </label>
        {stage.linked && <>
          <label>이전 단계에서 남기는 코
            <input required type="number" min={0} max={9999} value={stage.offset}
              onChange={(event) => update({ offset: Number(event.target.value) })} />
          </label>
          <label>남기는 코의 크기 반응
            <select aria-label="남기는 코의 크기 반응" value={stage.offsetResponse} onChange={(event) => update({ offsetResponse: event.target.value as Response })}>
              {Object.entries(responses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </>}
      </div>
      <div className="grid items-end gap-2 sm:grid-cols-4">
        <label>생성할 단 수
          <input type="number" min={1} max={100} value={rowCount || ''} onChange={(event) => setRowCount(Number(event.target.value))} />
        </label>
        <label>생성 유형
          <select aria-label="생성 유형" value={rowType} onChange={(event) => setRowType(event.target.value as RoundType)}>
            {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>생성 반복 배수
          <input type="number" min={1} max={100} value={customRepeat} placeholder={stageRepeat ? '기본값 ' + stageRepeat : undefined}
            onChange={(event) => setCustomRepeat(event.target.value)} />
        </label>
        <button type="button" className="button button--secondary"
          disabled={!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 100 || !Number.isInteger(rowRepeat) || rowRepeat < 1 || rowRepeat > 100}
          onClick={() => {
            const start = first && method === 'chain' ? stage.start * 2 : stage.start
            const rounds = generateSizingRounds(start, rowCount, rowType, rowRepeat).map((round, index) => ({
              ...round, repeat: customRepeat ? round.repeat : 0, fixedRoundCount: stage.rounds[index]?.fixedRoundCount,
            }))
            update({ rounds })
            setGenerated(true)
          }}>단 자동 생성</button>
      </div>
      {generated && <p className="text-xs text-muted" role="status">지정한 규칙으로 단을 채웠어요.</p>}
      {stage.rounds.map((row, index) => (
        <fieldset key={index} className="grid min-w-0 gap-2 rounded-lg border border-line p-2 sm:grid-cols-3">
          <legend className="px-1 text-sm font-bold">{firstRoundNumber + index}단</legend>
          <label>코 수
            <input required type="number" min={1} max={10000} value={(fixedStart && index === 0 ? stage.start : row.count) || ''}
              readOnly={fixedStart && index === 0}
              onChange={(event) => changeRound(index, { count: Number(event.target.value) })} />
          </label>
          <label>유형
            <select aria-label="유형" value={row.type} onChange={(event) => changeRound(index, { type: event.target.value as RoundType })}>
              {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>반복 배수 (0은 기본값)
            <input required type="number" min={0} max={100} value={row.repeat}
              onChange={(event) => changeRound(index, { repeat: Number(event.target.value) })} />
          </label>
          {autoRepeat && stage.repeatOverride == null && <label className="flex items-center gap-2">
            <input className="size-4! w-4!" type="checkbox" checked={row.excludeFromAutoRepeat ?? false}
              onChange={(event) => changeRound(index, { excludeFromAutoRepeat: event.target.checked })} />
            이 단을 반복 배수 자동 계산에서 제외
          </label>}
          <label>크기 반응
            <select aria-label="크기 반응" value={row.response} onChange={(event) => changeRound(index, { response: event.target.value as Response })}>
              {Object.entries(responses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input className="size-4! w-4!" type="checkbox" checked={row.fixedRoundCount ?? false}
              onChange={(event) => changeRound(index, { fixedRoundCount: event.target.checked })} />
            이 단 1회 유지
          </label>
          <label>색상 (선택)
            <input maxLength={60} value={originals[index]?.color ?? ''} onChange={(event) => changeOriginal(index, { color: event.target.value })} />
          </label>
          <label className="flex items-center gap-2">
            <input className="size-4! w-4!" type="checkbox" checked={row.ends} onChange={(event) => changeRound(index, { ends: event.target.checked })} />
            양끝 줄임
          </label>
          <label className="sm:col-span-3">예외 메모
            <input maxLength={500} value={row.exception} onChange={(event) => changeRound(index, { exception: event.target.value })} />
          </label>
          <label className="sm:col-span-3">예외 또는 원본 단 설명 (선택)
            <textarea maxLength={2000} rows={2} required={Boolean(row.exception.trim())} value={originals[index]?.description ?? ''}
              onChange={(event) => changeOriginal(index, { description: event.target.value })} />
          </label>
          <button type="button" className="text-button justify-self-start" aria-label={(firstRoundNumber + index) + '단 제거'}
            onClick={() => {
              update({ rounds: stage.rounds.filter((_, position) => position !== index) })
              removeOriginal(index)
            }}>제거</button>
        </fieldset>
      ))}
      <button type="button" className="button button--secondary justify-self-start" disabled={stage.rounds.length >= 100}
        onClick={() => update({ rounds: [...stage.rounds, { ...defaultRound, count: stage.rounds.at(-1)?.count ?? stage.start }] })}>+ 계산 단 추가</button>
    </div>
  )
}
