import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

function App() {
  return <h1>hello heather</h1>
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
