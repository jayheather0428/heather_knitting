import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Pattern, PatternSummary } from './patterns-api'
import { formatDate, imageUrl, request } from './patterns-api'

type LoadState<T> = { path: string; value: T } | { path: string; error: string } | null

function usePatterns<T>(path: string) {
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

function LoadMessage({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div className="state-panel" role={error ? 'alert' : 'status'}>
      <p>{error ?? '도안을 불러오는 중입니다.'}</p>
      {error && <button type="button" className="button button--secondary" onClick={retry}>다시 시도</button>}
    </div>
  )
}

export function PatternList() {
  const { state, retry } = usePatterns<PatternSummary[]>('')

  return (
    <>
      <header className="page-heading flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
        <div><h1>도안 목록</h1><p>뜨개 순서와 준비물을 한곳에 모아보세요.</p></div>
        <Link className="button button--primary" to="/patterns/new">도안 등록 <span aria-hidden="true">+</span></Link>
      </header>
      {!state || 'error' in state ? <LoadMessage error={state?.error} retry={retry} /> :
        state.value.length === 0 ? (
          <div className="state-panel border-dashed">
            <h2>등록된 도안이 없어요</h2>
            <p>제목과 단계별 설명을 입력해 첫 도안을 등록해 보세요.</p>
            <Link to="/patterns/new" className="button button--secondary">첫 도안 등록</Link>
          </div>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-5">
            {state.value.map((pattern) => (
              <li key={pattern.id}>
                <Link className="block h-full overflow-hidden rounded-xl border border-line bg-paper motion-safe:transition-shadow hover:border-leaf/40 hover:shadow-md" to={'/patterns/' + pattern.id}>
                  {pattern.coverPosition !== null &&
                    <img className="aspect-[4/3] w-full bg-mist object-cover" src={imageUrl(pattern.id, pattern.coverPosition)} alt="" loading="lazy" />}
                  <div className="p-5 [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:wrap-anywhere">
                    <h2>{pattern.title}</h2>
                    <div className="flex justify-between gap-2 text-xs text-muted">
                      <time dateTime={pattern.createdAt}>{formatDate(pattern.createdAt)}</time>
                      <span>{pattern.stepCount}단계</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </>
  )
}

export function PatternDetail() {
  const { id = '' } = useParams()
  const { state, retry } = usePatterns<Pattern>('/' + encodeURIComponent(id))
  const pattern = state && 'value' in state ? state.value : null

  return (
    <>
      <Link className="back-link" to="/">← 도안 목록</Link>
      {!pattern ? <LoadMessage error={state && 'error' in state ? state.error : undefined} retry={retry} /> : (
        <article className="max-w-[58rem]">
          <header className="page-heading">
            <h1>{pattern.title}</h1>
            <time dateTime={pattern.createdAt}>{formatDate(pattern.createdAt)}</time>
          </header>
          {pattern.images.length > 0 && (
            <section className="detail-section" aria-labelledby="pattern-images">
              <h2 id="pattern-images">도안 이미지</h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 [&_a]:block [&_a]:overflow-hidden [&_a]:rounded-lg [&_img]:aspect-[4/3] [&_img]:w-full [&_img]:bg-mist [&_img]:object-contain">
                {pattern.images.map((position, index) => (
                  <li key={position}>
                    <a href={imageUrl(pattern.id, position)} target="_blank" rel="noreferrer" aria-label={'도안 이미지 ' + (index + 1) + ' 원본 열기'}>
                      <img src={imageUrl(pattern.id, position)} alt={pattern.title + ' 도안 이미지 ' + (index + 1)} loading="lazy" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="mt-4 grid items-start gap-4 sm:grid-cols-[2fr_1fr]">
            <section className="detail-section">
              <h2>단계별 설명</h2>
              <ol className="mt-4 list-decimal divide-y divide-line pl-6 [&_li]:py-3 [&_li]:pl-1 [&_li]:leading-relaxed [&_li]:whitespace-pre-wrap [&_li]:wrap-anywhere [&_li]:marker:font-semibold [&_li]:marker:text-leaf">
                {pattern.steps.map((description, index) => (
                  <li key={index}>
                    <h3 className="font-semibold">{pattern.stepTitles?.[index] ?? (index + 1) + '단계'}</h3>
                    <p className="mt-1 text-muted">{description}</p>
                  </li>
                ))}
              </ol>
            </section>
            <section className="detail-section">
              <h2>준비물</h2>
              {pattern.materials.length ? (
                <ul className="mt-4 divide-y divide-line [&_li]:grid [&_li]:gap-1 [&_li]:py-3 [&_li]:wrap-anywhere [&_span]:text-sm [&_span]:text-muted">
                  {pattern.materials.map(({ name, details }, index) => (
                    <li key={index}><strong>{name}</strong>{details && <span>{details}</span>}</li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">등록된 준비물이 없습니다.</p>}
            </section>
          </div>
        </article>
      )}
    </>
  )
}
