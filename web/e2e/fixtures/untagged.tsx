// Otto on a page nobody tagged, for untagged.spec.ts: <otto-mascot> with the navigation adapter, or <Otto> with ?react.
// ?off leaves the option at its default; ?links=2000 adds that many links.
import { createRoot } from 'react-dom/client'
import { parseSiteMap } from '../../src/otto/navigation/siteMap'
import { discoverGuideControls } from '../../src/otto/guidance/discover'
import { listGuideTargets } from '../../src/otto/guidance/targets'

const query = new URLSearchParams(location.search)
const on = !query.has('off')
const links = Number(query.get('links') ?? 0)
document.getElementById('many')!.innerHTML = Array.from({ length: links }, (_, i) =>
  `${i % 20 ? '' : `<h3>Group ${i / 20}</h3>`}<a href="/item/${i}"><b>${i % 4 ? `Item ${i}` : 'Read more'}</b></a>`).join('')
// Whatever Otto does, he never uses the page: every click, focus, submit and navigation the page sees is counted.
const used: string[] = []
for (const type of ['click', 'focusin', 'submit']) document.addEventListener(type, e => {
  if (!(e.target as Element).closest('#root, #talk')) used.push(`${type} ${(e.target as Element).id}`)
}, true)

/** How long one look at the page takes, in ms (the middle one of `runs`). */
const measure = (runs: number) => {
  const off = discoverGuideControls()
  const times = Array.from({ length: runs }, (_, i) => {
    document.body.style.paddingBottom = `${i}px` // the layout is stale, as after a real change
    const start = performance.now()
    listGuideTargets()
    return performance.now() - start
  }).sort((a, b) => a - b)
  off()
  return times[runs >> 1]
}
Object.assign(window, { untagged: { used, measure } })

if (query.has('react')) {
  const { default: Otto } = await import('../../src/otto/Otto')
  const { defineOttoConfig } = await import('../../src/otto/config')
  const config = defineOttoConfig({ sound: { soundEnabled: false }, ...(on ? { discoverControls: { enabled: true } } : {}) })
  createRoot(document.getElementById('root')!).render(<Otto page="home" onAction={() => {}} config={config} />)
} else {
  await import('../../src/otto/element/index')
  const { createGeminiVoiceBridge } = await import('../../src/otto/gemini/index')
  const { createOttoNavigator } = await import('../../src/otto/navigation/index')
  const mascot = document.body.appendChild(document.createElement('otto-mascot'))
  const site = parseSiteMap({ version: 1, site: { description: 'a site' }, pages: { home: { title: 'Home', path: '/', purpose: 'x' } } })
  const navigator = createOttoNavigator({ otto: mascot, site, currentPage: () => 'home', ...(on ? { discoverControls: true } : {}) })
  const bridge = createGeminiVoiceBridge(mascot, {
    transport: { type: 'proxy', url: `ws://${location.host}/api/v1/voice/live` }, page: 'home', onAction: a => { navigator.handle(a) },
  })
  navigator.attach(bridge)
  const talk = document.body.appendChild(Object.assign(document.createElement('button'), { id: 'talk', textContent: 'Talk' }))
  talk.setAttribute('data-otto-private', '')
  talk.style.cssText = 'position: fixed; top: 0; right: 0' // pressed without a scroll
  talk.onclick = () => { void bridge.connect() }
}
