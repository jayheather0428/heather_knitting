import { useState } from 'react'
import type { ReactNode } from 'react'

function Bar({ className = '' }: { className?: string }) {
  return <div className={'rounded-lg bg-skeleton ' + className} />
}

function LoadingLayout({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p className="sr-only" role="status">{label}</p>
      <div aria-hidden="true" className="motion-safe:animate-pulse">{children}</div>
    </>
  )
}

export function PatternListSkeleton() {
  return (
    <LoadingLayout label="도안 목록을 불러오는 중입니다.">
      <div className="pattern-grid">
        {[0, 1, 2].map((key) => (
          <div key={key} className="overflow-hidden rounded-[1.4rem] border border-line bg-paper">
            <div className="aspect-3/2 bg-skeleton" />
            <div className="space-y-3 p-5">
              <Bar className="h-6 w-2/3" />
              <div className="flex justify-between gap-3">
                <Bar className="h-3.5 w-24" />
                <Bar className="h-5 w-12 rounded-full" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </LoadingLayout>
  )
}

export function PatternDetailSkeleton() {
  return (
    <LoadingLayout label="도안 상세를 불러오는 중입니다.">
      <div className="page-heading flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-80 space-y-3">
          <Bar className="h-10 w-3/4 sm:h-13" />
          <Bar className="h-4 w-28" />
        </div>
        <div className="flex gap-2">
          <Bar className="h-11 w-16" />
          <Bar className="h-11 w-16" />
        </div>
      </div>
      <div className="detail-section mb-4 space-y-3 sm:mb-5">
        <Bar className="h-6 w-20" />
        <Bar className="h-4 w-28" />
      </div>
      <div className="detail-section mb-4 sm:mb-5">
        <Bar className="h-6 w-24" />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Bar className="h-12" />
          <Bar className="h-12" />
          <Bar className="h-12" />
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Bar className="h-18" />
          <Bar className="h-18" />
        </div>
      </div>
      <div className="detail-section mb-4 sm:mb-5">
        <Bar className="h-6 w-28" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Bar className="aspect-4/3" />
          <Bar className="hidden aspect-4/3 sm:block" />
        </div>
      </div>
      <div className="detail-section">
        <Bar className="h-6 w-32" />
        <div className="mt-4 space-y-3">
          <Bar className="h-5 w-1/2" />
          <Bar className="h-4 w-5/6" />
          <Bar className="h-4 w-2/3" />
        </div>
      </div>
    </LoadingLayout>
  )
}

export function PatternEditSkeleton() {
  return (
    <>
      <header className="page-heading"><h1>도안 수정</h1></header>
      <LoadingLayout label="수정할 도안을 불러오는 중입니다.">
        <div className="grid gap-4 sm:gap-5">
          <div className="form-section space-y-3">
            <div className="flex items-center justify-between">
              <Bar className="h-6 w-20" />
              <Bar className="h-11 w-24" />
            </div>
            <Bar className="h-12 w-full sm:w-52" />
          </div>
          <div className="form-section space-y-3">
            <Bar className="h-6 w-24" />
            <Bar className="h-12 w-full" />
          </div>
          <div className="form-section space-y-3">
            <Bar className="h-6 w-28" />
            <Bar className="h-28 w-full" />
          </div>
          <div className="form-section">
            <div className="flex items-center justify-between">
              <Bar className="h-6 w-28" />
              <Bar className="h-11 w-24" />
            </div>
            <div className="mt-4 space-y-3 rounded-2xl border border-line p-4">
              <Bar className="h-7 w-16" />
              <Bar className="h-12 w-full" />
              <Bar className="h-24 w-full" />
            </div>
          </div>
        </div>
      </LoadingLayout>
    </>
  )
}

export function PatternImage({ src, alt, className, contain = false, priority = false }: {
  src: string
  alt: string
  className: string
  contain?: boolean
  priority?: boolean
}) {
  const [result, setResult] = useState<{ src: string; loaded: boolean }>()
  const loaded = result?.src === src && result.loaded
  const failed = result?.src === src && !result.loaded
  const pending = !loaded && !failed

  return (
    <div className={'pattern-image ' + className} aria-busy={pending}>
      {pending && (
        <div aria-hidden="true" className="absolute inset-0 grid place-items-center bg-skeleton">
          <span className="grid size-8 place-items-center rounded-full bg-paper/90 text-accent shadow-sm">
            <PendingIndicator />
          </span>
        </div>
      )}
      {failed ? (
        alt && <div className="absolute inset-0 grid place-items-center px-3 text-center text-sm text-muted" role="img" aria-label={alt + '을 불러올 수 없습니다.'}>
          이미지를 불러올 수 없습니다.
        </div>
      ) : src ? (
        <img key={src} src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined}
          className={'absolute inset-0 size-full ' + (contain ? 'object-contain' : 'object-cover') + (loaded ? '' : ' opacity-0')}
          onLoad={() => setResult({ src, loaded: true })} onError={() => setResult({ src, loaded: false })} />
      ) : null}
    </div>
  )
}

export function QueryError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="state-panel" role="alert">
      <p>{message}</p>
      <button type="button" className="button button--secondary" onClick={retry}>다시 시도</button>
    </div>
  )
}

export function PendingIndicator() {
  return <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />
}
