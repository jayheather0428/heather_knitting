import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import libraryPhoto from './assets/knitting-library.webp'
import type { Pattern, PatternSummary } from './patterns-api'
import { formatDate, imageUrl, matchRevision, patternPath, request } from './patterns-api'

type LoadState<T> = { path: string; value: T } | { path: string; error: string } | null

export function usePatterns<T>(path: string) {
  const [state, setState] = useState<LoadState<T>>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    request<T>(path, { signal: controller.signal }).then(
      (value) => { if (!controller.signal.aborted) setState({ path, value }) },
      (error: Error) => { if (!controller.signal.aborted) setState({ path, error: error.message }) },
    )
    return () => controller.abort()
  }, [path, attempt])

  return {
    state: state?.path === path ? state : null,
    retry: () => { setState(null); setAttempt((value) => value + 1) },
  }
}

export function LoadMessage({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div className="state-panel" role={error ? 'alert' : 'status'}>
      <p>{error ?? '도안을 불러오는 중입니다.'}</p>
      {error && <button type="button" className="button button--secondary" onClick={retry}>다시 시도</button>}
    </div>
  )
}

export function PatternList() {
  const { state, retry } = usePatterns<PatternSummary[]>('')
  const patterns = state && 'value' in state ? state.value : null

  return (
    <>
      <header className="library-banner">
        <img className="library-banner__photo" src={libraryPhoto} alt="" fetchPriority="high" />
        <div className="relative max-w-[13rem] sm:max-w-[25rem]">
          <h1 className="text-[2.45rem] leading-[1.06] font-extrabold tracking-[-.065em] sm:text-[3.6rem]">도안 목록</h1>
          <p className="mt-3 max-w-[10rem] text-sm leading-relaxed text-muted sm:max-w-none sm:text-base">
            뜨개 순서와 준비물을 한곳에 모아보세요.
          </p>
          <Link className="button button--primary mt-5 sm:mt-7" to="/patterns/new">
            <span aria-hidden="true" className="text-lg leading-none">+</span> 도안 등록
          </Link>
        </div>
      </header>

      <section aria-labelledby="all-patterns" className="mt-8 sm:mt-11">
        <div className="mb-4 flex items-baseline gap-2.5 sm:mb-5">
          <h2 id="all-patterns" className="text-xl font-extrabold tracking-[-.045em] sm:text-2xl">전체 도안</h2>
          {patterns && <span className="text-sm font-bold tabular-nums text-accent">{patterns.length}개</span>}
        </div>
        {!patterns ? <LoadMessage error={state && 'error' in state ? state.error : undefined} retry={retry} /> :
          patterns.length === 0 ? (
            <div className="state-panel">
              <span className="empty-icon" aria-hidden="true" />
              <h3>등록된 도안이 없어요</h3>
              <p>첫 도안을 등록하면 여기에 표시돼요.</p>
            </div>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4 sm:gap-5">
              {patterns.map((pattern) => (
                <li key={pattern.id}>
                  <Link className="group flex h-full flex-col overflow-hidden rounded-[1.4rem] border border-line bg-paper motion-safe:transition-shadow hover:border-accent/35 hover:shadow-[0_10px_28px_#333b6510]" to={'/patterns/' + pattern.id}>
                    {pattern.coverPosition !== null ? (
                      <img className="aspect-3/2 w-full bg-field object-cover" src={imageUrl(pattern.id, pattern.coverPosition, pattern.revision)} alt="" loading="lazy" />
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
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function remove() {
    setError('')
    setPending(true)
    try {
      await request(patternPath(pattern.id), { method: 'DELETE', headers: matchRevision(pattern.revision) })
      navigate('/', { replace: true })
    } catch (error) {
      setError(error instanceof Error ? error.message : '도안을 삭제할 수 없습니다.')
      setPending(false)
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="delete-pattern-title" aria-describedby="delete-pattern-message"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-line bg-paper p-6 text-ink shadow-xl backdrop:bg-ink/45"
      onCancel={(event) => { event.preventDefault(); if (!pending) close() }}>
      <h2 id="delete-pattern-title" className="text-xl font-extrabold tracking-tight">도안을 삭제할까요?</h2>
      <p id="delete-pattern-message" className="mt-3 text-sm leading-relaxed text-muted wrap-anywhere">
        ‘{pattern.title}’의 단계, 준비물, 이미지가 함께 삭제됩니다. 삭제 후에는 되돌릴 수 없습니다.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="button button--quiet" autoFocus disabled={pending} onClick={close}>취소</button>
        <button type="button" className="button button--danger" disabled={pending} onClick={remove}>
          {pending ? '삭제 중…' : '삭제하기'}
        </button>
      </div>
    </dialog>
  )
}

export function PatternDetail() {
  const { id = '' } = useParams()
  const { state, retry } = usePatterns<Pattern>(patternPath(id))
  const [showDelete, setShowDelete] = useState(false)
  const pattern = state && 'value' in state ? state.value : null

  return (
    <div className="mx-auto max-w-[61rem]">
      <Link className="back-link" to="/">← 도안 목록</Link>
      {!pattern ? <LoadMessage error={state && 'error' in state ? state.error : undefined} retry={retry} /> : (
        <article>
          <header className="page-heading flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1>{pattern.title}</h1>
              <time dateTime={pattern.createdAt}>{formatDate(pattern.createdAt)}</time>
            </div>
            <div className="flex gap-2">
              <Link to={'/patterns' + patternPath(pattern.id) + '/edit'} className="button button--secondary">수정</Link>
              <button type="button" className="button button--danger" onClick={() => setShowDelete(true)}>삭제</button>
            </div>
          </header>
          {showDelete && <DeletePatternDialog pattern={pattern} close={() => setShowDelete(false)} />}
          {pattern.images.length > 0 && (
            <section className="detail-section mb-4 sm:mb-5" aria-labelledby="pattern-images">
              <h2 id="pattern-images">도안 이미지</h2>
              <ul className={pattern.images.length > 1 ? 'mt-4 grid gap-3 sm:grid-cols-2' : 'mt-4 grid gap-3'}>
                {pattern.images.map((position, index) => (
                  <li key={position} className="min-w-0">
                    <a className="group relative block overflow-hidden rounded-2xl bg-field" href={imageUrl(pattern.id, position, pattern.revision)} target="_blank" rel="noreferrer" aria-label={'도안 이미지 ' + (index + 1) + ' 원본 열기'}>
                      <img className="aspect-4/3 w-full object-contain" src={imageUrl(pattern.id, position, pattern.revision)} alt={pattern.title + ' 도안 이미지 ' + (index + 1)} loading="lazy" />
                      <span aria-hidden="true" className="absolute right-3 bottom-3 rounded-lg bg-paper/95 px-2 py-1 font-semibold text-accent shadow-sm group-hover:bg-accent group-hover:text-white">↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="grid items-start gap-4 sm:gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="detail-section">
              <div className="flex items-baseline gap-2.5">
                <h2>단계별 설명</h2>
                <span className="text-xs font-bold text-accent">{pattern.steps.length}단계</span>
              </div>
              <ol className="mt-4 list-none divide-y divide-line">
                {pattern.steps.map((description, index) => (
                  <li key={index} className="flex items-start gap-3 py-4 first:pt-1 last:pb-0 sm:gap-4">
                    <span className="step-number" aria-hidden="true">{index + 1}</span>
                    <div className="min-w-0 pt-0.5">
                      <h3 className="font-extrabold tracking-tight wrap-anywhere">{pattern.stepTitles?.[index] ?? (index + 1) + '단계'}</h3>
                      <p className="mt-1.5 text-sm leading-[1.7] whitespace-pre-wrap text-muted wrap-anywhere">{description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            <section className="detail-section">
              <h2>준비물</h2>
              {pattern.materials.length ? (
                <ul className="mt-4 divide-y divide-line">
                  {pattern.materials.map(({ name, details }, index) => (
                    <li key={index} className="grid gap-1 py-3 wrap-anywhere first:pt-1 last:pb-0">
                      <strong className="text-sm font-bold">{name}</strong>
                      {details && <span className="text-sm text-muted">{details}</span>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-3 text-sm text-muted">등록된 준비물이 없습니다.</p>}
            </section>
          </div>
        </article>
      )}
    </div>
  )
}
