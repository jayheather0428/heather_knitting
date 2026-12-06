import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { adminSessionKey, inactiveAdminSession, useAdminSession, useChangeAdminSession } from './admin-session'
import { PendingIndicator, QueryError } from './pattern-loading'

function AdminLoginDialog({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const login = useChangeAdminSession()
  const [error, setError] = useState('')
  const pending = login.isPending

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const password = new FormData(form).get('password')
    if (typeof password !== 'string') return
    form.reset()
    setError('')
    try {
      await login.mutateAsync(password)
      close()
    } catch (error) {
      setError(error instanceof Error ? error.message : '비밀번호를 확인하지 못했습니다.')
      login.reset()
      dialog.current?.querySelector('input')?.focus()
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="admin-login-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-line bg-paper p-6 text-ink shadow-xl backdrop:bg-ink/45"
      onCancel={(event) => { event.preventDefault(); if (!pending) close() }}>
      <form onSubmit={submit} aria-busy={pending}>
        <h2 id="admin-login-title" className="text-xl font-extrabold tracking-tight">어드민 모드 켜기</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">로그인하면 6시간 동안 도안을 등록·수정·삭제할 수 있어요.</p>
        <div className="admin-password mt-4">
          <label htmlFor="admin-password" className="text-sm font-bold">마스터 비밀번호</label>
          <input id="admin-password" name="password" type="password" autoComplete="current-password" autoFocus required maxLength={256} />
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="button button--quiet" disabled={pending} onClick={close}>취소</button>
          <button type="submit" className="button button--primary" disabled={pending}>
            {pending && <PendingIndicator />}
            {pending ? '확인 중…' : '켜기'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

export function AdminMode() {
  const client = useQueryClient()
  const session = useAdminSession()
  const logout = useChangeAdminSession()
  const [showLogin, setShowLogin] = useState(false)
  const expiresAt = session.data?.expiresAt

  useEffect(() => {
    if (!expiresAt) return
    const timer = window.setTimeout(() => {
      client.setQueryData(adminSessionKey, inactiveAdminSession)
    }, Math.max(0, Date.parse(expiresAt) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [client, expiresAt])

  return (
    <>
      <button type="button" className={'button ' + (expiresAt ? 'button--secondary' : 'button--quiet')}
        disabled={session.isPending || logout.isPending} onClick={() => {
          if (expiresAt) logout.mutate(null)
          else setShowLogin(true)
        }}>
        {expiresAt ? '어드민 모드 끄기' : '어드민 모드'}
      </button>
      {logout.error && <p className="admin-logout-error" role="alert">{logout.error.message}</p>}
      {showLogin && <AdminLoginDialog close={() => setShowLogin(false)} />}
    </>
  )
}

export function AdminOnly({ children }: { children: ReactNode }) {
  const session = useAdminSession()
  if (session.isPending) return <p className="state-panel" role="status">어드민 모드를 확인하는 중이에요.</p>
  if (session.isError && !session.data) {
    return <QueryError message={session.error.message} retry={() => void session.refetch()} />
  }
  if (session.data?.expiresAt) return children
  return (
    <div className="state-panel">
      <h1 className="text-xl font-bold">어드민 모드를 켜 주세요</h1>
      <p>도안을 등록하거나 수정하려면 상단 메뉴에서 비밀번호를 입력해 주세요.</p>
      <Link to="/" className="button button--secondary">도안 목록으로</Link>
    </div>
  )
}
