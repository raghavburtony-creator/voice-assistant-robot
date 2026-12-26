// The plain-page demo (embed.html): what a site with no React writes to let Otto talk and move visitors around (D-46).
// In a real site these three imports are 'otto-mascot', 'otto-mascot/gemini' and 'otto-mascot/navigation'.
import './otto/element/index'
import { createGeminiVoiceBridge, type GeminiVoiceBridge } from './otto/gemini/index'
import { checkHostTokens, createAccessibility, createOttoCards, createOttoNavigator, loadAccessibilityProfiles, loadSiteMap } from './otto/navigation/index'
import type { OttoMascotElement } from './otto/element/element'

// The site's own pages: show the section whose data-page matches the hash.
const show = () => {
  const page = location.hash.slice(1) || 'home'
  document.querySelectorAll<HTMLElement>('section[data-page]').forEach(s => { s.hidden = s.dataset.page !== page })
}
if (!location.hash) history.replaceState(null, '', '#home')
window.addEventListener('hashchange', show)
show()

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const message = () => { $('message').textContent = `Hello from Otto, at ${new Date().toLocaleTimeString()}.` }
$('show-message').addEventListener('click', message)

const mascot = document.querySelector('otto-mascot') as OttoMascotElement
const site = await loadSiteMap(new URL('./site.json', import.meta.url))
// Accessibility profiles (D-47): the site serves the data; the tokens it declared in site.json say what to recolour.
const accessibility = createAccessibility({
  profiles: await loadAccessibilityProfiles(new URL('./otto/accessibility/profiles.json', import.meta.url)),
  hostTokens: checkHostTokens(site.accessibilityTokens),
})
// Cards (D-18): what is better read than heard. A follow-up is sent only when the visitor presses it, as if typed.
const cards = createOttoCards($('cards'), { onAsk: text => { if (bridge?.state !== 'open') return false; bridge.sendText(text) } })
const navigator = createOttoNavigator({
  otto: mascot, site, accessibility, onCard: cards.show,
  onCommand: name => { if (name === 'show_message') message(); else if (name === 'toggle_theme') document.body.classList.toggle('dark') },
})

const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/v1/voice/live`
// A bridge is one conversation: once it has ended, Talk starts a new one.
let bridge: GeminiVoiceBridge | null = null
const talking = (on: boolean) => { $<HTMLInputElement>('ask').disabled = !on; $<HTMLButtonElement>('send').disabled = !on }
const talk = () => {
  if (bridge && bridge.state !== 'closed') return
  bridge = createGeminiVoiceBridge(mascot, {
    transport: { type: 'proxy', url },
    page: location.hash.slice(1) || 'home',
    onAction: action => { navigator.handle(action) },
    onState: state => {
      $('status').textContent = state === 'open' ? 'Connected.' : state === 'closed' ? 'The conversation has ended.' : 'Connecting…'
      talking(state === 'open')
    },
    onError: error => { $('status').textContent = error.message },
  })
  navigator.attach(bridge) // the new conversation knows nothing yet: it hears the page and its targets again
  bridge.connect().catch(() => {}) // onError has said why
}
$('talk').addEventListener('click', talk)
const send = () => { const input = $<HTMLInputElement>('ask'); bridge?.sendText(input.value); input.value = '' }
$('send').addEventListener('click', send)
$('ask').addEventListener('keydown', e => { if (e.key === 'Enter') send() })
