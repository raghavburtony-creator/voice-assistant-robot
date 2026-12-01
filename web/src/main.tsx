import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import CompactWindow from './otto/CompactWindow'
import './app.css'
import './tailwind.css'
import { isDesktopRuntime } from './otto/desktop'

const compactWindow = new URLSearchParams(window.location.search).get('window') === 'compact'
if (isDesktopRuntime()) {
  document.documentElement.dataset.desktop = 'true'
  document.documentElement.dataset.desktopWindow = compactWindow ? 'compact' : 'full'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>{compactWindow ? <CompactWindow /> : <App />}</StrictMode>,
)
