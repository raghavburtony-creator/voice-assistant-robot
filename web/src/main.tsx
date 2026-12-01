import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'

const App = lazy(() => import('./App'))
const CompactWindow = lazy(() => import('./otto/CompactWindow'))
import './app.css'
import './tailwind.css'
import { isDesktopRuntime } from './otto/desktop'

const compactWindow = new URLSearchParams(window.location.search).get('window') === 'compact'
if (isDesktopRuntime()) {
  document.documentElement.dataset.desktop = 'true'
  document.documentElement.dataset.desktopWindow = compactWindow ? 'compact' : 'full'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><Suspense fallback={null}>{compactWindow ? <CompactWindow /> : <App />}</Suspense></StrictMode>,
)
