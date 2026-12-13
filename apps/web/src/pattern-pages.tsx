import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router'
import libraryPhoto from './assets/knitting-library.webp'
import type { Pattern } from './patterns-api'
import type { ResizedRound } from './pattern-resize'
import { formatRoundCount } from './pattern-resize'
import { patternColorHex } from './pattern-colors'
import { usePatternProgress } from './pattern-progress'
import { formatDate, imagePreview, imageUrl, patternPath } from './patterns-api'
import { PatternSizing } from './pattern-sizing'
import { readAutomaticRules } from './automatic-sizing'
import { useAdminSession } from './admin-session'
import { useDeletePattern, usePattern, usePatternList } from './pattern-queries'
import { PatternDetailSkeleton, PatternImage, PatternListSkeleton, PendingIndicator, QueryError } from './pattern-loading'

export function PatternList() {
  const { data: session } = useAdminSession()
  const { data: patterns, error, isFetching, refetch } = usePatternList()
  const [searchParams, setSearchParams] = useSearchParams()
  const searchInput = useRef<HTMLInputElement>(null)
  const navigationType = useNavigationType()
  const urlSearch = searchParams.get('q') ?? ''
  const [search, setSearch] = useState(urlSearch)

  useEffect(() => {
    // Only external navigation should replace the text the user is typing.
    if (navigationType !== 'REPLACE') setSearch(urlSearch)
  }, [navigationType, urlSearch])

  const terms = search.trim().normalize().toLocaleLowerCase('ko-KR').split(/\s+/).filter(Boolean)
  const matches = terms.length
    ? patterns?.filter(({ title }) => {
        const normalized = title.normalize().toLocaleLowerCase('ko-KR')
        return terms.every((term) => normalized.includes(term))
      })
    : patterns
  const detailNavState = terms.length > 0
    ? { listSearch: new URLSearchParams({ q: search }).toString() }
    : undefined

  function updateSearch(value: string) {
    setSearch(value)
    const next = new URLSearchParams(searchParams)
    if (value) next.set('q', value)
    else next.delete('q')
    setSearchParams(next, { replace: true, preventScrollReset: true })
  }

  function clearSearch() {
    updateSearch('')
    searchInput.current?.focus()
  }

  return (
    <>
      <header className="library-banner">
        <PatternImage className="library-banner__photo" src={libraryPhoto} alt="" priority />
        <div className="relative max-w-[13rem] sm:max-w-[25rem]">
          <h1 className="text-[2.45rem] leading-[1.06] font-extrabold tracking-[-.065em] sm:text-[3.6rem]">도안 목록</h1>
          <p className="mt-3 max-w-[10rem] text-sm leading-relaxed text-muted sm:max-w-none sm:text-base">
            뜨개 순서와 준비물을 한곳에 모아보세요.
          </p>
          {session?.expiresAt && (
            <Link className="button button--primary mt-5 sm:mt-7" to="/patterns/new">
              <span aria-hidden="true" className="text-lg leading-none">+</span> 도안 등록
            </Link>
          )}
        </div>
      </header>

      <section aria-labelledby="all-patterns" className="mt-8 sm:mt-11">
        <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 id="all-patterns" className="text-xl font-extrabold tracking-[-.045em] sm:text-2xl">
              {terms.length ? '검색 결과' : '전체 도안'}
            </h2>
            {matches && <span aria-live="polite" className="text-sm font-bold tabular-nums text-accent">{matches.length}개</span>}
          </div>
          <div role="search" aria-label="도안 검색" className="pattern-search">
            <span aria-hidden="true" className="pattern-search-icon" />
            <input ref={searchInput} type="search" aria-label="도안 제목 검색" placeholder="도안 제목으로 검색" value={search}
              onChange={(event) => updateSearch(event.target.value)} />
            {search && <button type="button" aria-label="검색어 지우기" onClick={clearSearch}>지우기</button>}
          </div>
        </div>
        {!matches ? (
          error && !isFetching
            ? <QueryError message={error.message} retry={() => void refetch()} />
            : <PatternListSkeleton />
        ) : matches.length === 0 ? (
            <div className="state-panel">
              <span className="empty-icon" aria-hidden="true" />
              {patterns?.length ? (
                <>
                  <h3>검색 결과가 없어요</h3>
                  <p>다른 단어로 검색해 보세요.</p>
                  <button type="button" className="button button--secondary" onClick={clearSearch}>전체 도안 보기</button>
                </>
              ) : (
                <>
                  <h3>등록된 도안이 없어요</h3>
                  <p>첫 도안을 등록하면 여기에 표시돼요.</p>
                </>
              )}
            </div>
          ) : (
            <ul className="pattern-grid">
              {matches.map((pattern) => (
                <li key={pattern.id}>
                  <Link className="group flex h-full flex-col overflow-hidden rounded-[1.4rem] border border-line bg-paper motion-safe:transition-shadow hover:border-accent/35 hover:shadow-[0_10px_28px_#333b6510]" to={'/patterns/' + pattern.id} state={detailNavState}>
                    {pattern.coverPosition !== null ? (
                      <PatternImage className="aspect-3/2 w-full"
                        {...imagePreview(pattern.id, pattern.coverPosition, pattern.revision, [320, 640, 960],
                          '(min-width: 960px) 350px, (min-width: 620px) calc(50vw - 2.5rem), calc(100vw - 2rem)')} alt="" />
                    ) : (
                      <div className="card-cover-empty" aria-hidden="true"><span className="empty-icon" /></div>
                    )}
                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="mb-3 text-lg font-extrabold tracking-tight wrap-anywhere group-hover:text-accent-dark">{pattern.title}</h3>
                      <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted">
                        <time dateTime={pattern.createdAt}>{formatDate(pattern.createdAt)}</time>
                        <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 font-bold text-accent-dark">{pattern.stepCount}단계</span>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </section>
    </>
  )
}

function DeletePatternDialog({ pattern, close }: { pattern: Pattern; close: () => void }) {
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const deletion = useDeletePattern()
  const pending = deletion.isPending

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function remove() {
    const result = await deletion.mutateAsync(pattern).catch(() => null)
    if (result) navigate('/', { replace: true })
  }

  return (
    <dialog ref={dialog} aria-labelledby="delete-pattern-title" aria-describedby="delete-pattern-message"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-line bg-paper p-6 text-ink shadow-xl backdrop:bg-ink/45"
      onCancel={(event) => { event.preventDefault(); if (!pending) close() }}>
      <h2 id="delete-pattern-title" className="text-xl font-extrabold tracking-tight">도안을 삭제할까요?</h2>
      <p id="delete-pattern-message" className="mt-3 text-sm leading-relaxed text-muted wrap-anywhere">
        ‘{pattern.title}’의 단계, 준비물, 이미지가 함께 삭제됩니다. 삭제 후에는 되돌릴 수 없습니다.
      </p>
      {deletion.error && <p role="alert" className="mt-3 text-sm text-error">{deletion.error.message}</p>}
      {pending && <p className="sr-only" role="status">도안을 삭제하는 중입니다.</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="button button--quiet" autoFocus disabled={pending} onClick={close}>취소</button>
        <button type="button" className="button button--danger" disabled={pending} onClick={remove}>
          {pending && <PendingIndicator />}
          {pending ? '삭제 중…' : '삭제하기'}
        </button>
      </div>
    </dialog>
  )
}

function RoundColor({ name }: { name: string }) {
  const hex = patternColorHex(name)
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-field px-1.5 py-0.5 text-xs text-muted">
      {hex && <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-ink/25" style={{ backgroundColor: hex }} />}
      {name}
    </span>
  )
}

export function PatternSteps({ pattern, calculated, scale }: {
  pattern: Pattern
  calculated: (ResizedRound[] | null)[] | null
  scale: number
}) {
  const storageKey = 'heather-pattern-progress:' + pattern.id + ':' + scale
  const { checked, toggle, reset } = usePatternProgress(storageKey)
  const steps = pattern.steps.map((description, index) => {
    const detail = pattern.stepDetails?.[index] ?? { description, rounds: [] }
    const title = pattern.stepTitles?.[index] ?? (index + 1) + '단계'
    return {
      ...detail,
      title,
      id: 'step:' + index + ':' + title,
      rounds: (calculated?.[index] ?? detail.rounds).map((round, position) => ({
        ...round,
        result: calculated?.[index]?.[position],
        id: 'round:' + index + ':' + position + ':' + round.label,
      })),
    }
  })
  const currentRound = steps.flatMap(({ rounds }) => rounds).find(({ id }) => !checked.has(id))
  const current = currentRound?.id ?? steps.find(({ id, rounds }) => !rounds.length && !checked.has(id))?.id

  return (
    <>
      <div className="mt-4 flex items-center justify-end gap-3">
        {current == null && <p className="text-sm font-bold text-accent-dark" role="status">모두 완료했어요.</p>}
        <button type="button" className="button button--quiet" disabled={!checked.size} onClick={reset}>진행 초기화</button>
      </div>
      <ol className="mt-2 list-none divide-y divide-line">
        {steps.map(({ id, description, title, rounds }, index) => {
          const count = pattern.stepStitchCounts?.[index]
          const hasRounds = rounds.length > 0
          const group = hasRounds ? rounds.map((round) => round.id) : [id]
          const completedCount = group.filter((entry) => checked.has(entry)).length
          const complete = completedCount === group.length
          const bulkLabel = complete ? '전체 완료 해제' : '전체 완료'
          const contentColumn = hasRounds ? 'col-start-2' : 'col-start-3'
          return (
            <li key={id} className="py-4 first:pt-1 last:pb-0">
              <div className={'grid items-start gap-x-2 rounded-xl border p-2 sm:gap-x-3 sm:p-3 ' +
                (hasRounds ? 'grid-cols-[2rem_minmax(0,1fr)] ' : 'grid-cols-[2rem_1.5rem_minmax(0,1fr)] ') +
                (current === id ? 'border-accent bg-accent-soft' : 'border-transparent')}>
                <span className="step-number" aria-hidden="true">{index + 1}</span>
                {!hasRounds && (
                  <input type="checkbox" className="mt-2 size-4 justify-self-center accent-accent" checked={complete}
                    aria-label={title + ' 단계 완료'} onChange={(event) => toggle(group, event.target.checked)} />
                )}
                <div className="mt-1 flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1">
                  <h3 className="min-w-0 max-w-full leading-6 font-extrabold tracking-tight wrap-anywhere">{title}</h3>
                  {count != null && !calculated?.[index] && (
                    <span className="text-xs leading-6 font-bold text-accent">
                      {count.toLocaleString('ko-KR')}코
                    </span>
                  )}
                  {current === id && <span className="text-xs leading-6 font-bold text-accent-dark">현재 단계</span>}
                </div>
                {description && (
                  <p className={contentColumn + ' mt-1.5 text-sm leading-[1.7] whitespace-pre-wrap text-muted wrap-anywhere'}>
                    {description}
                  </p>
                )}
                {hasRounds && (
                  <div className="col-start-2 mt-1 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted tabular-nums">
                      {completedCount}/{rounds.length}단 완료
                    </span>
                    <button type="button" aria-label={title + ' ' + bulkLabel}
                      className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg px-2 text-xs font-bold text-accent-dark hover:bg-accent-soft"
                      onClick={() => toggle(group, !complete)}>{bulkLabel}</button>
                  </div>
                )}
                {hasRounds && (
                  <ol className="col-start-2 grid min-w-0 list-none gap-2">
                    {rounds.map((round) => (
                      <li key={round.id}>
                        <label className={'block cursor-pointer rounded-xl border p-3 hover:border-accent focus-within:ring-2 focus-within:ring-accent/30 ' +
                          (current === round.id ? 'border-accent bg-accent-soft' : 'border-line')}>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={checked.has(round.id)}
                              aria-label={title + ' ' + round.label + ' 완료'}
                              onChange={(event) => toggle([round.id], event.target.checked)} />
                            <span className="font-bold">{round.label}</span>
                            {round.color && <RoundColor name={round.color} />}
                            {round.result && <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-bold text-accent-dark">
                              {scale !== 1 && round.result.original !== round.result.count ? <>
                                <span className="rounded-md bg-field px-1.5 py-0.5 text-muted">
                                  원본 {formatRoundCount(round.result.original, round.result.stitchesPerCell)}
                                </span>
                                <span className="rounded-md bg-accent-soft px-1.5 py-0.5">
                                  적용 {formatRoundCount(round.result.count, round.result.stitchesPerCell)}
                                </span>
                              </> : formatRoundCount(round.result.count, round.result.stitchesPerCell)}
                            </span>}
                            {current === round.id && <span className="text-xs font-bold text-accent-dark" aria-current="step">현재 단</span>}
                          </span>
                          <span className="mt-1.5 block text-sm leading-[1.7] whitespace-pre-wrap text-muted wrap-anywhere">
                            {round.description}
                          </span>
                          {round.result?.warning && <span className="mt-1 block text-xs font-semibold text-error">
                            {round.result.warning} · 원본 단 안내를 표시했어요.
                          </span>}
                        </label>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}

export function PatternDetail() {
  const { id = '' } = useParams()
  const { state } = useLocation()
  const listSearch = typeof state?.listSearch === 'string' ? state.listSearch : ''
  const { data: pattern, error, isFetching, refetch } = usePattern(id)
  const { data: session } = useAdminSession()
  const expiresAt = session?.expiresAt
  const [deleteSession, setDeleteSession] = useState<string | null>(null)

  return (
    <div className="mx-auto max-w-[61rem]">
      <Link className="back-link" to={{ pathname: '/', search: listSearch }}>← 도안 목록</Link>
      {!pattern ? (
        error && !isFetching
          ? <QueryError message={error.message} retry={() => void refetch()} />
          : <PatternDetailSkeleton />
      ) : (
        <article className="grid gap-4 sm:gap-5">
          <header className="page-heading mb-0 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1>{pattern.title}</h1>
              <time dateTime={pattern.createdAt}>{formatDate(pattern.createdAt)}</time>
            </div>
            {expiresAt && (
              <div className="flex flex-wrap gap-2">
                {!pattern.sizingConfig && readAutomaticRules(pattern) &&
                  <Link to={'/patterns' + patternPath(pattern.id) + '/edit?sizing=draft'} className="button button--secondary">
                    사이즈 조절 설정 만들기
                  </Link>}
                <Link to={'/patterns' + patternPath(pattern.id) + '/edit'} className="button button--secondary">수정</Link>
                <button type="button" className="button button--danger" onClick={() => setDeleteSession(expiresAt)}>삭제</button>
              </div>
            )}
          </header>
          {deleteSession && deleteSession === expiresAt && (
            <DeletePatternDialog pattern={pattern} close={() => setDeleteSession(null)} />
          )}
          <section className="detail-section">
            <h2>준비물</h2>
            <p className="mt-3 text-sm text-muted">
              {pattern.sizingConfig?.recommendedHook ? '코바늘 권장 ' + pattern.sizingConfig.recommendedHook + ' · 기준 ' : '코바늘 '}
              {pattern.hookSizeMm == null ? '굵기 미등록' : <strong className="font-bold text-ink">{pattern.hookSizeMm} mm</strong>}
            </p>
            {pattern.materials.length > 0 && (
              <ul className="mt-4 divide-y divide-line">
                {pattern.materials.map(({ name, details }, index) => (
                  <li key={index} className="grid gap-1 py-3 wrap-anywhere first:pt-1 last:pb-0">
                    <strong className="text-sm font-bold">{name}</strong>
                    {details && <span className="text-sm text-muted">{details}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {pattern.images.length > 0 && (
            <section className="detail-section" aria-labelledby="pattern-images">
              <h2 id="pattern-images">도안 이미지</h2>
              <ul className={pattern.images.length > 1 ? 'mt-4 grid gap-3 sm:grid-cols-2' : 'mt-4 grid gap-3'}>
                {pattern.images.map((position, index) => (
                  <li key={position} className="min-w-0">
                    <a className="group relative block overflow-hidden rounded-2xl bg-field" href={imageUrl(pattern.id, position, pattern.revision)} target="_blank" rel="noreferrer" aria-label={'도안 이미지 ' + (index + 1) + ' 크게 열기'}>
                      <PatternImage className="aspect-4/3 w-full"
                        {...imagePreview(pattern.id, position, pattern.revision, [640, 960, 1280], pattern.images.length > 1
                          ? '(min-width: 1152px) 510px, (min-width: 640px) calc(50vw - 3.5rem), calc(100vw - 4rem)'
                          : '(min-width: 1152px) 1030px, calc(100vw - 4rem)')}
                        alt={pattern.title + ' 도안 이미지 ' + (index + 1)} contain />
                      <span aria-hidden="true" className="absolute right-3 bottom-3 rounded-lg bg-paper/95 px-2 py-1 font-semibold text-accent shadow-sm group-hover:bg-accent group-hover:text-white">↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="detail-section">
            <div className="flex items-baseline gap-2.5">
              <h2>단계별 설명</h2>
              <span className="text-xs font-bold text-accent">{pattern.steps.length}단계</span>
            </div>
            {pattern.stitchGlossary && (
              <div className="mt-4 rounded-2xl bg-field p-4">
                <h3 className="text-sm font-extrabold">뜨개 기호·용어</h3>
                <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-muted wrap-anywhere">
                  {pattern.stitchGlossary}
                </p>
              </div>
            )}
            <PatternSizing key={pattern.id + ':' + pattern.revision} pattern={pattern}
              renderSteps={(calculated, scale, display) =>
                <PatternSteps key={pattern.id + ':' + scale} pattern={display ?? pattern} calculated={calculated} scale={scale} />} />
          </section>
        </article>
      )}
    </div>
  )
}
