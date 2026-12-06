import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router'
import { AdminMode, AdminOnly } from './admin-mode'
import { PatternEdit, PatternForm } from './pattern-form'
import { PatternDetail, PatternList } from './pattern-pages'
import './style.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
})

function App() {
  return (
    <BrowserRouter>
      <header className="site-header">
        <div className="frame flex min-h-16 items-center justify-between gap-3 sm:min-h-[4.5rem]">
          <Link to="/" className="flex min-w-0 items-center gap-2.5 leading-tight sm:gap-3">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
            <span className="brand-name">이뿌니 소연의 뜨개질</span>
          </Link>
          <nav aria-label="주 메뉴" className="relative flex shrink-0 items-center gap-2">
            <NavLink end to="/" className="nav-link hidden sm:block">도안 목록</NavLink>
            <AdminMode />
          </nav>
        </div>
      </header>
      <main className="frame pt-6 pb-14 sm:pt-10 sm:pb-24">
        <Routes>
          <Route index element={<PatternList />} />
          <Route path="/patterns/new" element={<AdminOnly><PatternForm /></AdminOnly>} />
          <Route path="/patterns/:id" element={<PatternDetail />} />
          <Route path="/patterns/:id/edit" element={<AdminOnly><PatternEdit /></AdminOnly>} />
          <Route path="*" element={
            <div className="state-panel">
              <h1 className="text-xl font-bold">페이지를 찾을 수 없습니다.</h1>
              <Link to="/" className="button button--secondary mt-5">도안 목록으로</Link>
            </div>
          } />
        </Routes>
      </main>
    </BrowserRouter>
  )
}

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Missing root element')
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
