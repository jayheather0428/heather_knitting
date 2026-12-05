import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router'
import { PatternForm } from './pattern-form'
import { PatternDetail, PatternList } from './pattern-pages'
import './style.css'

function App() {
  return (
    <BrowserRouter>
      <header className="border-b border-line bg-paper">
        <div className="frame flex min-h-[4.75rem] items-center justify-between gap-5">
          <Link to="/" className="font-serif text-2xl tracking-tight text-leaf-dark">Heather Knitting</Link>
          <nav aria-label="주 메뉴" className="text-sm font-semibold text-leaf hover:underline"><Link to="/">도안 목록</Link></nav>
        </div>
      </header>
      <main className="frame py-10 sm:py-16">
        <Routes>
          <Route index element={<PatternList />} />
          <Route path="/patterns/new" element={<PatternForm />} />
          <Route path="/patterns/:id" element={<PatternDetail />} />
          <Route path="*" element={<div className="state-panel"><h1>페이지를 찾을 수 없습니다.</h1><Link to="/">도안 목록으로</Link></div>} />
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
    <App />
  </StrictMode>,
)
