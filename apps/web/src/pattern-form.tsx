import { useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import type { Pattern, PatternRound } from './patterns-api'
import { imagePreview, patternPath } from './patterns-api'
import { optimizeUploadPhoto } from './pattern-image-upload'
import { automaticConfig, readAutomaticRules } from './automatic-sizing'
import { draftStage, makeSizingDraft } from './sizing-draft'
import { PatternSizing } from './pattern-sizing'
import { PatternSteps } from './pattern-pages'
import { SizingSettings, SizingStageEditor } from './pattern-sizing-form'
import { defaultRound, defaultSizing, defaultStage, inferSizingRepeat } from './pattern-resize'
import type { SizingStage } from './pattern-resize'
import { lastWrittenRoundNumber, nextRoundNumber, splitPatternRounds } from './pattern-rounds'
import { usePattern, useSavePattern } from './pattern-queries'
import { PatternEditSkeleton, PatternImage, PendingIndicator, QueryError } from './pattern-loading'

type RoundRow = PatternRound & { key: number }
type Step = { key: number; title: string; description: string; rounds: RoundRow[]; sizing?: SizingStage }
type MaterialRow = { key: number; name: string; details: string }
type Photo = { key: number; file: File }
const MAX_IMAGES = 8
const MAX_BYTES = 4_000_000
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function originalStepDetails(pattern: Pattern) {
  return pattern.steps.map((description, index) => {
    const detail = pattern.stepDetails?.[index]
    return detail?.rounds.length ? detail : splitPatternRounds(detail?.description ?? description)
  })
}

function PhotoPreview({ photo, remove }: { photo: Photo; remove: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const src = URL.createObjectURL(photo.file)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [photo.file])
  return (
    <li className="flex items-center gap-3 rounded-xl bg-field p-2 text-sm [&>span]:flex-1 [&>span]:truncate">
      <PatternImage className="size-11 shrink-0 rounded-lg" src={url} alt="" />
      <span title={photo.file.name}>{photo.file.name}</span>
      <button type="button" className="text-button" onClick={remove} aria-label={photo.file.name + ' 제거'}>제거</button>
    </li>
  )
}

export function PatternEdit() {
  const { id = '' } = useParams()
  const { data, error, isFetching, isFetchedAfterMount, refetch } = usePattern(id)
  if (data && isFetchedAfterMount) return <PatternForm key={id} initialPattern={data} />

  return (
    <div className="mx-auto max-w-3xl">
      <Link className="back-link" to={'/patterns' + patternPath(id)}>← 도안 상세</Link>
      {error && !isFetching
        ? <QueryError message={error.message} retry={() => void refetch()} />
        : <PatternEditSkeleton />}
    </div>
  )
}

export function PatternForm({ initialPattern }: { initialPattern?: Pattern }) {
  const [pattern] = useState(initialPattern)
  const saving = useSavePattern()
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const formId = useId()
  const stepCount = Math.max(1, pattern?.steps.length ?? 0)
  const sequence = useRef(stepCount + (pattern?.materials.length ?? 0))
  const sending = useRef(false)
  const [title, setTitle] = useState(pattern?.title ?? '')
  const [hookSizeMm, setHookSizeMm] = useState(String(pattern?.hookSizeMm ?? ''))
  const [yarnWeight, setYarnWeight] = useState(String(pattern?.baseYarnWeightG ?? ''))
  const savedMode = pattern?.sizingConfig?.automatic
  const legacyMode = savedMode && 'scaleTies' in savedMode ? savedMode : undefined
  const [initialDraft] = useState(() => {
    if (!pattern || pattern.sizingConfig || query.get('sizing') !== 'draft') return
    const source = originalStepDetails(pattern)
    return { source, config: makeSizingDraft(source, pattern.stepTitles) }
  })
  const [sizing, setSizing] = useState(initialDraft?.config ?? (legacyMode ? defaultSizing : pattern?.sizingConfig ?? defaultSizing))
  const [automaticKind, setAutomaticKind] = useState(legacyMode?.kind)
  const [scaleTies, setScaleTies] = useState(legacyMode?.scaleTies ?? true)
  const [showSizingPreview, setShowSizingPreview] = useState(false)
  const [gauge, setGauge] = useState(String(pattern?.gaugeStitchesPer10cm ?? ''))
  const [stitchGlossary, setStitchGlossary] = useState(pattern?.stitchGlossary ?? '')
  const [steps, setSteps] = useState<Step[]>(() => pattern?.steps.length
    ? pattern.steps.map((description, key) => ({
        key,
        sizing: initialDraft?.config.stages[key] ?? pattern.sizingConfig?.stages[key] ?? undefined,
        description: initialDraft?.source[key]?.description ?? pattern.stepDetails?.[key]?.description ?? description,
        title: pattern.stepTitles?.[key] ?? (key + 1) + '단계',
        rounds: (initialDraft?.source[key]?.rounds ?? pattern.stepDetails?.[key]?.rounds ?? []).map((round, index) => ({ ...round, key: -(index + 1) })),
      }))
    : [{ key: 0, title: '', description: '', rounds: [] }])
  const [materials, setMaterials] = useState<MaterialRow[]>(() =>
    pattern?.materials.map(({ name, details }, index) => ({ key: stepCount + index, name, details: details ?? '' })) ?? [])
  const [photos, setPhotos] = useState<Photo[]>([])
  const [optimizingImages, setOptimizingImages] = useState(false)
  const optimizing = useRef(false)
  const [retainedImages, setRetainedImages] = useState(() => pattern?.images ?? [])
  const back = pattern ? '/patterns' + patternPath(pattern.id) : '/'
  const [uploadError, setUploadError] = useState('')
  const [error, setError] = useState('')
  const [pdfProgress, setPdfProgress] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [pdfResult, setPdfResult] = useState<{ name: string; notes: string[] }>()
  const importing = useRef(false)
  const pending = saving.isPending
  const firstCalculation = sizing.method === 'free' ? -1 : steps.findIndex((step) => step.sizing != null)
  const calculationStages = steps.map(({ sizing: stage }, index) => {
    if (sizing.method === 'free' || !stage) return null
    if (index !== firstCalculation) return stage
    if (sizing.method !== 'magic-ring') return { ...stage, linked: false }
    return {
      ...stage, linked: false, start: sizing.ringStart,
      rounds: stage.rounds.map((row, position) => position === 0 ? { ...row, count: sizing.ringStart } : row),
    }
  })
  const sizingConfig = { ...sizing, stages: calculationStages }
  const generalDraft = sizing.automatic?.kind === 'general' && sizing.method !== 'free'
  const detectedRepeat = sizing.autoRepeat ? inferSizingRepeat(sizingConfig) : null
  const sourceSteps = steps.map(step => step.rounds.length ? step : splitPatternRounds(step.description))
  const draftSource = { stepDetails: sourceSteps, stepTitles: steps.map(step => step.title.trim()) }
  const automaticRules = automaticKind ? readAutomaticRules(draftSource, automaticKind) : null
  const automaticSettings = automaticKind && automaticRules ? automaticConfig(automaticRules, steps.length, scaleTies) : null
  const incompleteDraft = generalDraft && (firstCalculation < 0 || calculationStages.some((stage, index) =>
    stage && (!stage.rounds.length || stage.rounds.length < sourceSteps[index].rounds.length || stage.rounds.some(round => !round.count))) ||
    (sizing.method === 'chain' && (calculationStages[firstCalculation]?.start ?? 0) * 2 !== calculationStages[firstCalculation]?.rounds[0]?.count))
  const previewConfig = automaticSettings ?? (generalDraft && !incompleteDraft ? sizingConfig : null)
  const previewPattern: Pattern | undefined = previewConfig ? {
    ...draftSource, id: 'automatic-sizing-draft:' + (pattern?.id ?? formId), revision: 'draft', title, createdAt: '',
    baseStitchCount: null, hookSizeMm: Number(hookSizeMm), baseYarnWeightG: yarnWeight === '' ? null : Number(yarnWeight),
    gaugeStitchesPer10cm: gauge === '' ? null : Number(gauge), stitchGlossary, sizingConfig: previewConfig,
    steps: sourceSteps.map(step => step.description), images: [], materials: [],
  } : undefined
  let previousRound: number | undefined
  const stepStartNumbers = firstCalculation < 0 ? [] : steps.map((step) => {
    const rounds = step.rounds.length || step.sizing ? step.rounds : splitPatternRounds(step.description).rounds
    const firstRound = nextRoundNumber(step.sizing?.restartRoundNumber ? undefined : previousRound, rounds)
    previousRound = step.sizing?.rounds.length
      ? firstRound + step.sizing.rounds.length - 1
      : lastWrittenRoundNumber(previousRound, rounds)
    return firstRound
  })

  function startSizingDraft() {
    const next = makeSizingDraft(sourceSteps, draftSource.stepTitles)
    setAutomaticKind(undefined)
    setShowSizingPreview(false)
    setError('')
    setSizing(next)
    setSteps(steps.map((step, index) => ({
      ...step,
      sizing: next.stages[index] ?? undefined,
      description: sourceSteps[index].description,
      rounds: step.rounds.length ? step.rounds : sourceSteps[index].rounds.map(round => ({ ...round, key: sequence.current++ })),
    })))
  }

  async function importPdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || importing.current || optimizing.current || sending.current) return
    importing.current = true
    setPdfError('')
    setPdfResult(undefined)
    setPdfProgress('PDF를 여는 중이에요.')
    try {
      const { readPatternPdf } = await import('./pattern-pdf')
      const draft = await readPatternPdf(file, (current, total) => setPdfProgress('PDF를 읽는 중이에요. ' + current + '/' + total + '쪽'))
      const notes = [...draft.warnings]
      const hasWrittenSteps = steps.some(({ title, description, rounds }) => title.trim() || description.trim() || rounds.length)
      if (!title.trim()) setTitle(draft.title)
      if (!stitchGlossary.trim()) setStitchGlossary(draft.stitchGlossary)
      if (!hookSizeMm && draft.hookSizeMm != null) setHookSizeMm(String(draft.hookSizeMm))
      if (!gauge && draft.gauge != null) setGauge(String(draft.gauge))
      if (!materials.length) setMaterials(draft.materials.map((material) => ({ ...material, key: sequence.current++ })))
      if (!hasWrittenSteps && draft.steps.length) {
        setSteps(draft.steps.map((step) => ({
          ...step,
          key: sequence.current++,
          rounds: step.rounds.map((round) => ({ ...round, key: sequence.current++ })),
        })))
      }
      if (title.trim() || stitchGlossary.trim() || hookSizeMm || gauge || materials.length || hasWrittenSteps) {
        notes.push('이미 입력한 항목은 유지했어요.')
      }
      if (!hookSizeMm && draft.hookSizeMm == null) {
        notes.push(draft.hookCandidates.length
          ? 'PDF의 코바늘 굵기 ' + draft.hookCandidates.join('–') + ' mm를 확인하고 입력해 주세요.'
          : '코바늘 굵기를 찾지 못했어요. 저장 전에 직접 입력해 주세요.')
      }

      let bytes = photos.reduce((sum, photo) => sum + photo.file.size, 0)
      const pictures: Photo[] = []
      let skipped = 0
      for (const image of draft.pictures) {
        const picture = await optimizeUploadPhoto(image)
        if (photos.some(({ file }) => file.name === picture.name && file.size === picture.size)) continue
        if (retainedImages.length + photos.length + pictures.length >= MAX_IMAGES || bytes + picture.size > MAX_BYTES) {
          skipped++
          continue
        }
        bytes += picture.size
        pictures.push({ key: sequence.current++, file: picture })
      }
      if (skipped) notes.push('첨부 한도(8장, 전체 4 MB)를 넘는 그림 ' + skipped + '장은 추가하지 않았어요.')
      if (pictures.length) {
        notes.push('도안 이미지 ' + pictures.length + '장을 추가했어요.')
        setUploadError('')
        setPhotos([...photos, ...pictures])
      }
      setPdfResult({ name: file.name, notes })
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : 'PDF를 읽을 수 없습니다.')
    } finally {
      importing.current = false
      setPdfProgress('')
    }
  }

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (!chosen.length || optimizing.current || importing.current || sending.current) return
    if (chosen.some((file) => !IMAGE_TYPES.includes(file.type))) {
      setUploadError('JPG, PNG, WebP 이미지 파일을 선택해 주세요.')
      return
    }
    if (retainedImages.length + photos.length + chosen.length > MAX_IMAGES) {
      setUploadError('첨부할 이미지는 최대 8장, 전체 4 MB까지 가능합니다.')
      return
    }
    setUploadError('')
    optimizing.current = true
    setOptimizingImages(true)
    try {
      let bytes = photos.reduce((sum, { file }) => sum + file.size, 0)
      const additions: Photo[] = []
      for (const image of chosen) {
        const file = await optimizeUploadPhoto(image)
        bytes += file.size
        additions.push({ key: sequence.current++, file })
      }
      if (bytes > MAX_BYTES) {
        setUploadError('최적화한 새 이미지의 합계가 4 MB를 넘어요. 이미지 크기나 장수를 줄여 주세요.')
        return
      }
      setPhotos([...photos, ...additions])
    } finally {
      optimizing.current = false
      setOptimizingImages(false)
    }
  }

  function updateStep(key: number, field: 'title' | 'description', value: string) {
    setSteps((previous) => previous.map((step) => step.key === key ? { ...step, [field]: value } : step))
  }

  function setRounds(step: Step, rounds: RoundRow[]) {
    setSteps((previous) => previous.map((entry) => entry.key === step.key ? { ...entry, rounds } : entry))
  }

  function setStage(step: Step, value?: SizingStage) {
    setSteps((previous) => previous.map((entry) => entry.key === step.key ? { ...entry, sizing: value } : entry))
  }

  function setRoundOriginal(step: Step, index: number, values: Partial<PatternRound>) {
    const rounds = [...step.rounds]
    while (rounds.length <= index) {
      rounds.push({ key: sequence.current++, label: rounds.length + 1 + '단', description: '', color: null })
    }
    rounds[index] = { ...rounds[index], ...values }
    setRounds(step, rounds)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current || importing.current || optimizing.current) return
    if (automaticKind && !automaticSettings) {
      setError('원문에서 자동 사이즈 조절 규칙을 다시 확인하거나 자동 설정을 꺼 주세요.')
      return
    }
    if (incompleteDraft) {
      setError('계산 단계를 선택하고 확인이 필요한 코 수를 채워 주세요. 사슬 시작은 첫 단 코 수도 확인해 주세요.')
      return
    }
    if (sizing.method !== 'free' && firstCalculation === -1) {
      setError('사이즈를 조절하려면 계산 단계를 한 개 이상 지정해 주세요.')
      return
    }
    if (!title.trim() || steps.some((step) => !step.title.trim() || (sizing.method !== 'free' && step.sizing
      ? !step.sizing.rounds.length
      : (!step.description.trim() && !step.rounds.length) || step.rounds.some((round) => !round.label.trim() || !round.description.trim()))) ||
      materials.some(({ name }) => !name.trim())) {
      setError('도안 제목과 단계 제목, 단계 설명 또는 각 단의 이름과 설명을 입력해 주세요.')
      return
    }
    sending.current = true
    setError('')
    try {
      const body = new FormData()
      body.set('pattern', JSON.stringify({
        title: title.trim(),
        stitchGlossary: stitchGlossary.trim() || null,
        hookSizeMm: Number(hookSizeMm),
        baseYarnWeightG: yarnWeight === '' ? null : Number(yarnWeight),
        sizingConfig: automaticSettings ?? (sizing.method === 'free' ? null : sizingConfig),
        gaugeStitchesPer10cm: gauge === '' ? null : Number(gauge),
        steps: steps.map((step, stepIndex) => {
          const calculation = calculationStages[stepIndex]
          const source = sourceSteps[stepIndex]
          if (calculation) {
            const written = generalDraft ? source.rounds : step.rounds
            return {
              title: step.title.trim(), description: (generalDraft ? source.description : step.description).trim(),
              rounds: calculation.rounds.map((row, index) => ({
                label: (generalDraft ? written[index]?.label.trim() : undefined) || stepStartNumbers[stepIndex] + index + '단',
                description: written[index]?.description.trim() || '총 ' + row.count + '코',
                color: written[index]?.color?.trim() || null,
              })),
            }
          }
          return {
            title: step.title.trim(),
            description: source.description.trim(),
            rounds: source.rounds.map(({ label, description, color }) => ({
              label: label.trim(), description: description.trim(), color: color?.trim() || null,
            })),
          }
        }),
        materials: materials.map(({ name, details }) => ({ name: name.trim(), details: details.trim() || null })),
        retainedImages,
      }))
      for (const { file } of photos) body.append('images', file)
      const { id } = await saving.mutateAsync({ body, pattern })
      navigate('/patterns/' + id, { replace: true })
    } catch (error) {
      setError(error instanceof Error ? error.message : '도안을 저장할 수 없습니다.')
    } finally {
      sending.current = false
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link className="back-link" to={back}>{pattern ? '← 도안 상세' : '← 도안 목록'}</Link>
      <header className="page-heading">
        <h1>{pattern ? '도안 수정' : '도안 등록'}</h1>
        {!pattern && <p>제목과 뜨개 순서를 적어 새 도안을 만들어 보세요.</p>}
      </header>

      {!pattern && (
        <section className="form-section mb-4 sm:mb-5" aria-labelledby={formId + '-pdf-title'}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id={formId + '-pdf-title'}>PDF로 초안 채우기</h2>
              <p className="mt-2 text-sm text-muted">PDF의 텍스트와 그림을 가져와요. 확인한 뒤 도안을 저장할 수 있어요.</p>
            </div>
            <input type="file" id={formId + '-pdf'} accept=".pdf,application/pdf" className="peer sr-only"
              aria-label="도안 PDF" onChange={importPdf} disabled={pending || Boolean(pdfProgress)} />
            <label htmlFor={formId + '-pdf'}
              className="button button--secondary peer-disabled:opacity-60 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-accent">
              PDF 선택
            </label>
          </div>
          {pdfProgress && <p className="mt-3 flex items-center gap-2 text-sm text-accent-dark" role="status"><PendingIndicator />{pdfProgress}</p>}
          {pdfError && <p className="mt-3 text-sm text-error" role="alert">{pdfError}</p>}
          {pdfResult && (
            <div className="mt-4 rounded-xl bg-field p-3 text-sm leading-relaxed wrap-anywhere" role="status">
              <p className="font-bold">초안을 채웠어요. {pdfResult.name}</p>
              {pdfResult.notes.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 ps-5 text-muted">
                  {pdfResult.notes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
      {pending && <p className="sr-only" role="status">도안을 저장하는 중입니다.</p>}
      <form onSubmit={save} aria-busy={pending || Boolean(pdfProgress) || optimizingImages}>
        <fieldset disabled={pending || Boolean(pdfProgress) || optimizingImages} className="grid min-w-0 gap-4 sm:gap-5">
          <section className="form-section">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2>준비물</h2>
                <span className="text-xs font-medium text-muted">코바늘 굵기 필수</span>
              </div>
              <button type="button" className="button button--secondary" disabled={materials.length >= 30}
                onClick={() => setMaterials([...materials, { key: sequence.current++, name: '', details: '' }])}>+ 준비물 추가</button>
            </div>
            <label className="mt-4 block sm:max-w-52">
              코바늘 굵기 (mm)
              <input type="number" inputMode="decimal" min={0.5} max={30} step={0.01} required placeholder="예: 4.5"
                value={hookSizeMm} onChange={(event) => setHookSizeMm(event.target.value)} />
            </label>
            <label className="mt-4 block sm:max-w-52">
              기준 실 무게 (g)
              <input type="number" inputMode="decimal" min={0.01} max={100000} step={0.01} placeholder="예: 40"
                value={yarnWeight} onChange={(event) => setYarnWeight(event.target.value)} />
            </label>
            {materials.map((material, index) => (
              <div className="mt-4 grid grid-cols-2 items-end gap-3 rounded-2xl border border-line p-3.5 sm:grid-cols-[1fr_1fr_auto] sm:p-4.5" key={material.key}>
                <label className="min-w-0">준비물 {index + 1}
                  <input placeholder="예: 면사" maxLength={120} required value={material.name}
                    onChange={(event) => setMaterials(materials.map((item) => item.key === material.key ? { ...item, name: event.target.value } : item))} />
                </label>
                <label className="min-w-0">수량·규격
                  <input placeholder="예: 50g 2볼" maxLength={200} value={material.details}
                    onChange={(event) => setMaterials(materials.map((item) => item.key === material.key ? { ...item, details: event.target.value } : item))} />
                </label>
                <button type="button" className="text-button col-start-2 justify-self-end sm:col-start-auto" aria-label={'준비물 ' + (index + 1) + ' 제거'}
                  onClick={() => setMaterials(materials.filter(({ key }) => key !== material.key))}>제거</button>
              </div>
            ))}
          </section>

          <section className="form-section">
            <label className="field-title" htmlFor={formId + '-title'}>도안 제목</label>
            <input id={formId + '-title'} placeholder="예: 데일리 머플러" value={title} required maxLength={120}
              onChange={(event) => setTitle(event.target.value)} />
          </section>

          {!automaticKind && !generalDraft && <SizingSettings config={sizing} change={setSizing} detectedRepeat={detectedRepeat} gauge={gauge} changeGauge={setGauge} />}
          {generalDraft && <details className="rounded-2xl border border-line bg-paper p-3">
            <summary className="cursor-pointer text-sm font-bold">뜨는 방식과 게이지 설정</summary>
            <SizingSettings config={sizing} change={setSizing} detectedRepeat={detectedRepeat} gauge={gauge} changeGauge={setGauge} />
          </details>}
          <section className="form-section">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2>원문으로 사이즈 조절</h2>
                <div className="flex flex-wrap gap-2">
                  {(automaticKind || generalDraft) && <button className="button button--quiet" type="button" onClick={() => {
                  setAutomaticKind(undefined)
                  setSizing(defaultSizing)
                  setShowSizingPreview(false)
                  }}>자동 설정 끄기</button>}
                  <button className="button button--secondary" type="button" onClick={startSizingDraft}>
                    {automaticKind || sizing.method !== 'free' ? '원문에서 초안 다시 만들기' : '사이즈 조절 초안 만들기'}
                  </button>
                </div>
              </div>
              {generalDraft && <p className="mt-3 text-sm text-muted">
                {calculationStages.filter(Boolean).length
                  ? '계산 단계의 코 수를 확인하고 예외 단은 한 번만 유지하도록 설정하세요.'
                  : '자동으로 읽을 수 있는 코 수가 없어요. 아래에서 계산할 단계를 선택하고 총 코 수를 입력해 주세요.'}
              </p>}
              {generalDraft && sizing.method === 'magic-ring' && firstCalculation >= 0 &&
                <p className="mt-2 text-sm font-semibold">
                  매직링 {sizing.ringStart}코 · 반복 배수 {detectedRepeat ?? sizing.repeat}코 · 기준 {Math.max(...(calculationStages[firstCalculation]?.rounds.map(round => round.count) ?? [0]))}코
                </p>}
              {automaticKind && automaticRules && <>
                <ul className="mt-3 grid gap-1 text-sm text-muted">
                  <li>매직링 {automaticRules.ringStart}코 · 첫 단 시작 코 고정</li>
                  {automaticRules.kind === 'drawstring-pouch' ? <>
                    <li>바닥은 매 단 {automaticRules.repeat}코 늘림 · 몸통 배색 순서 유지</li>
                    <li>끈 구멍과 입구 마무리는 한 번만 · 끈 끼우기 안내를 구멍 단과 연결</li>
                  </> : <>
                    <li>챙은 {automaticRules.cadence}단마다 가운데 {automaticRules.middle.repetitions}구간만 1코씩 늘림 · 양끝 유지</li>
                    <li>목 뒤 {automaticRules.neck}코 유지 · 마무리는 한 번만 · 자수는 원문과 배치 안내 표시</li>
                  </>}
                </ul>
                <label className="mt-3 flex items-center gap-2">
                  <input className="size-4! w-4!" type="checkbox" checked={scaleTies} onChange={(event) => setScaleTies(event.target.checked)} />
                  끈 길이를 둘레에 맞춰 조절
                </label>
                <label className="mt-3 block max-w-56">가로 실측 게이지 (10 cm당 코 수)
                  <input type="number" inputMode="decimal" min={1} max={200} step={0.01} value={gauge}
                    onChange={(event) => setGauge(event.target.value)} />
                </label>
              </>}
              {previewPattern && <>
                <button type="button" className="button button--secondary mt-3" aria-expanded={showSizingPreview}
                  onClick={() => setShowSizingPreview(value => !value)}>
                  {showSizingPreview ? '미리보기 닫기' : '1.5배 미리보기'}
                </button>
                {showSizingPreview && <PatternSizing pattern={previewPattern} initialScale={1.5}
                  renderSteps={(calculated, scale, display) =>
                    <PatternSteps key={scale} pattern={display ?? previewPattern} calculated={calculated} scale={scale} />} />}
              </>}
              {automaticKind && !automaticRules && <p className="mt-3 text-sm text-error" role="alert">
                확인 필요 · 현재 원문에서 자동 계산 규칙을 읽을 수 없어요.
              </p>}
          </section>

          <section className="form-section">
            <div className="flex items-baseline gap-2">
              <label className="field-title" htmlFor={formId + '-stitch-glossary'}>뜨개 기호·용어</label>
              <span className="text-xs font-medium text-muted">선택</span>
            </div>
            <textarea id={formId + '-stitch-glossary'} rows={4} maxLength={4000} value={stitchGlossary}
              placeholder="예: X=짧은뜨기 · V=늘리기(한 코에 2코) · A=줄이기(2코 모아뜨기)"
              onChange={(event) => setStitchGlossary(event.target.value)} />
          </section>

          <section className="form-section">
            <div className="flex items-center justify-between gap-3">
              <h2>단계별 설명</h2>
              <button type="button" className="button button--secondary" disabled={steps.length >= 30}
                onClick={() => setSteps([...steps, { key: sequence.current++, title: '', description: '', rounds: [] }])}>+ 단계 추가</button>
            </div>
            <p className="mt-2 text-sm text-muted">
              계산 단계와 설명 단계를 원하는 순서로 배치할 수 있어요.
            </p>
            {steps.map((step, index) => (
              <div className="mt-4 rounded-2xl border border-line p-3.5 sm:p-4.5" key={step.key}>
                <div className="flex items-center justify-between gap-2">
                  <p className="rounded-lg bg-accent-soft px-2.5 py-1.5 text-sm font-extrabold text-accent-dark">
                    {index + 1}단계
                  </p>
                  {steps.length > 1 && <button type="button" className="text-button" aria-label={(index + 1) + '단계 제거'}
                    onClick={() => setSteps(steps.filter(({ key }) => key !== step.key))}>제거</button>}
                </div>
                <label className="mt-4 block">
                  제목
                  <input placeholder="예: 코 잡기" required maxLength={120} value={step.title}
                    aria-label={(index + 1) + '단계 제목'} onChange={(event) => updateStep(step.key, 'title', event.target.value)} />
                </label>
                {sizing.method !== 'free' && <label className="mt-3 block">단계 유형
                  <select aria-label={(index + 1) + '단계 유형'} value={step.sizing ? 'calculate' : 'describe'}
                    onChange={(event) => {
                      if (event.target.value !== 'calculate') {
                        setStage(step, undefined)
                        return
                      }
                      if (generalDraft) {
                        const source = sourceSteps[index]
                        setSteps(steps.map(entry => entry.key !== step.key ? entry : {
                          ...entry, sizing: draftStage(source), description: source.description,
                          rounds: entry.rounds.length ? entry.rounds : source.rounds.map(round => ({ ...round, key: sequence.current++ })),
                        }))
                        return
                      }
                      const start = sizing.method === 'magic-ring' && (firstCalculation < 0 || index < firstCalculation) ? sizing.ringStart : defaultStage.start
                      setStage(step, { ...defaultStage, start, rounds: step.rounds.map((round) => ({
                        ...defaultRound,
                        count: Number(round.description.match(/(?:총\s*)?(\d+)\s*코\s*$/u)?.[1]) || start,
                      })) })
                    }}>
                    <option value="describe">설명 단계</option>
                    <option value="calculate">계산 단계</option>
                  </select>
                </label>}
                <label className="mt-3 block">
                  {sizing.method !== 'free' && step.sizing ? '단계 공통 설명 (선택)' : '설명'}
                  <textarea placeholder="이 단계에서 해야 할 작업을 적어 주세요." rows={3} maxLength={2000}
                    required={!step.rounds.length && (sizing.method === 'free' || !step.sizing)} value={step.description}
                    aria-label={(index + 1) + '단계 설명'} onChange={(event) => updateStep(step.key, 'description', event.target.value)} />
                </label>
                {sizing.method !== 'free' && step.sizing ? (
                  <SizingStageEditor
                    stage={index === firstCalculation && sizing.method === 'magic-ring' ? { ...step.sizing, start: sizing.ringStart } : step.sizing}
                    change={(value) => setStage(step, value)} method={sizing.method} first={index === firstCalculation}
                    baseRepeat={detectedRepeat ?? sizing.repeat} autoRepeat={sizing.autoRepeat === true}
                    compact={generalDraft}
                    originals={step.rounds} firstRoundNumber={stepStartNumbers[index]}
                    changeOriginal={(position, values) => setRoundOriginal(step, position, values)}
                    removeOriginal={(position) => setRounds(step, step.rounds.filter((_, i) => i !== position))}
                  />
                ) : <>
                <div className="mt-4 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">단별 설명</h3>
                  <button type="button" className="button button--secondary" disabled={step.rounds.length >= 100}
                    aria-label={(index + 1) + '단계에 단 추가'}
                    onClick={() => {
                      let number = step.rounds.length + 1
                      while (step.rounds.some(({ label }) => label === number + '단')) number++
                      setRounds(step, [...step.rounds, { key: sequence.current++, label: number + '단', description: '', color: null }])
                    }}>+ 단 추가</button>
                </div>
                {step.rounds.map((round, roundIndex) => {
                  const prefix = (index + 1) + '단계 ' + (roundIndex + 1) + '번째 단'
                  function update(fields: Partial<PatternRound>) {
                    setRounds(step, step.rounds.map((entry) => entry.key === round.key ? { ...entry, ...fields } : entry))
                  }
                  return (
                    <div className="mt-2 rounded-xl border border-line p-3" key={round.key}>
                      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <label>단 이름
                          <input required maxLength={110} value={round.label} aria-label={prefix + ' 이름'}
                            onChange={(event) => update({ label: event.target.value })} />
                        </label>
                        <label>색상 (선택)
                          <input maxLength={60} value={round.color ?? ''} placeholder="예: 아이보리"
                            aria-label={prefix + ' 색상'} onChange={(event) => update({ color: event.target.value })} />
                        </label>
                        <button type="button" className="text-button col-start-2 justify-self-end sm:col-start-auto" aria-label={prefix + ' 제거'}
                          onClick={() => setRounds(step, step.rounds.filter(({ key }) => key !== round.key))}>제거</button>
                      </div>
                      <label className="mt-2 block">단 설명
                        <textarea required rows={2} maxLength={2000} value={round.description} aria-label={prefix + ' 설명'}
                          onChange={(event) => update({ description: event.target.value })} />
                      </label>
                    </div>
                  )
                })}
                </>}
              </div>
            ))}
          </section>

          <section className="form-section">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2>도안 이미지</h2>
                <span className="text-xs font-medium text-muted">선택</span>
              </div>
              <span className="rounded-full bg-field px-2.5 py-1 text-xs font-bold tabular-nums text-muted">{retainedImages.length + photos.length} / {MAX_IMAGES}</span>
            </div>
            <div className="mt-4 rounded-2xl border border-dashed border-[#cbd0ee] bg-field px-3 py-5 text-center sm:py-6">
              <input type="file" id={formId + '-images'} className="peer sr-only" multiple accept="image/jpeg,image/png,image/webp"
                onChange={addPhotos} aria-label="도안 이미지" aria-describedby={formId + '-hint'} />
              <label htmlFor={formId + '-images'} className="button button--secondary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-accent">
                이미지 선택
              </label>
              <p id={formId + '-hint'} className="mt-2.5 text-xs leading-relaxed text-muted">
                JPG, PNG, WebP · 최대 8장, 최적화 후 {pattern ? '새 이미지 합계' : '전체'} 4 MB
              </p>
            </div>
            {optimizingImages && <p className="mt-3 text-sm text-muted" role="status">이미지를 최적화하고 있어요.</p>}
            {uploadError && <p className="mt-3 text-sm text-error" role="alert">{uploadError}</p>}
            {(retainedImages.length > 0 || photos.length > 0) && <ul className="mt-3 grid gap-2">
              {pattern && retainedImages.map((position, index) => (
                <li key={'existing-' + position} className="flex items-center gap-3 rounded-xl bg-field p-2 text-sm">
                  <PatternImage className="size-11 shrink-0 rounded-lg"
                    {...imagePreview(pattern.id, position, pattern.revision, [160], '44px')} alt="" />
                  <span className="flex-1">기존 이미지 {index + 1}</span>
                  <button type="button" className="text-button" aria-label={'기존 이미지 ' + (index + 1) + ' 제거'}
                    onClick={() => { setUploadError(''); setRetainedImages(retainedImages.filter((image) => image !== position)) }}>제거</button>
                </li>
              ))}
              {photos.map((photo) => <PhotoPreview key={photo.key} photo={photo}
                remove={() => { setUploadError(''); setPhotos(photos.filter(({ key }) => key !== photo.key)) }} />)}
            </ul>}
          </section>
        </fieldset>

        <div className="sticky bottom-2 z-10 mt-4 rounded-[1.2rem] border border-line bg-paper p-2.5 shadow-[0_8px_24px_#333b651c] sm:static sm:mt-6 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
          {error && <p className="px-2 py-2 text-sm text-error sm:px-0" role="alert">{error}</p>}
          <div className="flex justify-end gap-2.5">
            <Link to={back} className="button button--quiet">취소</Link>
            <button className="button button--primary flex-1 sm:flex-none sm:px-8" disabled={pending || Boolean(pdfProgress) || optimizingImages}>
              {pending && <PendingIndicator />}
              {pending ? '저장 중…' : pattern ? '수정 저장' : '도안 저장'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
