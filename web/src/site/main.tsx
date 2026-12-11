import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Site from './Site'
// Self-hosted fonts (no third-party request); each face uses font-display: swap.
import '@fontsource-variable/inter'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '../tailwind.css'
import './site.css'

createRoot(document.getElementById('root')!).render(<StrictMode><Site /></StrictMode>)
