// A ready-made place for Otto's cards on a site with no React (D-18): the adapter hands a checked card to `onCard`, and this
// shows it. Everything is text (textContent): no HTML, no links, nothing the model wrote is run or followed. A follow-up
// goes to `onAsk` only when the visitor presses it.
//
//   const cards = createOttoCards(document.querySelector('#otto-cards'), { onAsk: text => bridge.sendText(text) })
//   const navigator = createOttoNavigator({ otto, site, onCard: cards.show })
//
// It lives in a shadow root, so its style can't reach the page and the page's rules can't reach it. The style is a
// constructed stylesheet, which a strict Content-Security-Policy allows with no nonce and no 'unsafe-inline'. A browser
// without those (before 2023) gets a <style> element, which such a policy blocks: the cards are then plain but work.

import { COPY_NOTES, copyText } from '../clipboard'
import { cardText, type OttoCard } from './card'

export type OttoCardsOptions = {
  /** The visitor pressed a follow-up: send it, for example `text => bridge.sendText(text)`. Return false when it could not
   *  be sent (no conversation is open) and the visitor is told. Without it, follow-ups are not shown. */
  onAsk?: (text: string) => boolean | void
}
export type OttoCards = {
  /** Show a card the adapter has checked. The newest is first; the oldest goes when there are more than MAX_CARDS. */
  show(card: OttoCard): void
  /** Take everything this put on the page away. */
  dispose(): void
}

/** Cards kept at once. */
export const MAX_CARDS = 5

// The --otto-* colours when the site sets them, else the browser's own pairs, which follow the page's color-scheme; forced
// colours replace them all, and every edge is a real border, so nothing depends on a background.
const CSS = `:host{display:block}
section{display:flex;flex-direction:column;gap:.5rem}
section[hidden]{display:none}
section:focus,p:focus{outline:none}
article{display:flex;flex-direction:column;gap:.4rem;padding:.7rem .8rem;border:1px solid var(--otto-line,GrayText);border-radius:14px;background:var(--otto-surface,Canvas);color:var(--otto-ink,CanvasText);overflow-wrap:anywhere}
h3,p,pre{margin:0}
h3{font-size:1rem}
pre{padding:.5rem .6rem;border:1px solid var(--otto-line,GrayText);border-radius:8px;overflow-x:auto;font-size:.85rem;overflow-wrap:normal}
div{display:flex;flex-wrap:wrap;gap:.5rem}
button{min-block-size:44px;padding:0 .9rem;border:1px solid var(--otto-line,GrayText);border-radius:999px;background:transparent;color:inherit;font:inherit;cursor:pointer}
button:focus-visible,pre:focus-visible{outline:3px solid var(--otto-accent,currentColor);outline-offset:2px}
[role=status]:empty,.quiet{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`

export function createOttoCards(container: Element, options: OttoCardsOptions = {}): OttoCards {
  const doc = container.ownerDocument
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: Node, text = '', name = '') => {
    const node = doc.createElement(tag)
    node.textContent = text
    if (name) node.setAttribute('aria-label', name)
    parent.appendChild(node)
    return node
  }
  const button = (parent: Node, text: string, name: string, onClick: () => void) => {
    const node = el('button', parent, text, name)
    node.type = 'button'
    node.addEventListener('click', onClick)
  }

  const host = el('div', container)
  host.setAttribute('data-otto-private', '') // the page snapshot for the model never reads it, like the React panel (D-17)
  const root = host.attachShadow({ mode: 'open' })
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(CSS)
    root.adoptedStyleSheets = [sheet]
  } catch { el('style', root, CSS) }
  const list = el('section', root, '', 'Cards from Otto')
  list.tabIndex = -1
  list.hidden = true
  // One polite line says what happened; the cards themselves are not live, or each one's buttons would be read out too.
  const status = el('p', root)
  status.setAttribute('role', 'status')
  status.tabIndex = -1
  /** `quiet`: for a screen reader only; everyone else can see it happened. */
  const say = (text: string, quiet = false) => { status.className = quiet ? 'quiet' : ''; status.textContent = text }

  // The button that had focus goes with its card, so focus moves to the cards that are left, or to the line that says so.
  const remove = (card: Element) => {
    const focused = card.contains(root.activeElement)
    card.remove()
    list.hidden = !list.children.length
    if (focused) (list.hidden ? status : list).focus()
  }
  let last = 0 // two quick presses: only the last one's outcome is said
  const copy = (text: string) => {
    const press = ++last
    void copyText(text).then(ok => { if (press === last) say(ok ? COPY_NOTES.done : COPY_NOTES.failed) })
  }

  return {
    show(card) {
      const box = doc.createElement('article')
      box.setAttribute('aria-label', `Card: ${card.title}`)
      el('h3', box, card.title)
      el('p', box, card.body)
      const { code } = card
      if (code) {
        const pre = el('pre', box, '', `Code: ${card.title}`)
        pre.setAttribute('role', 'group')
        pre.tabIndex = 0 // a long line scrolls sideways, for a keyboard too
        el('code', pre, code)
      }
      if (options.onAsk && card.followUps) {
        const asks = el('div', box, '', 'Ask next')
        asks.setAttribute('role', 'group')
        for (const ask of card.followUps) {
          button(asks, ask, '', () => say(options.onAsk!(ask) === false ? 'Not sent: start a conversation with Otto first.' : `Asked: ${ask}`))
        }
      }
      const tools = el('div', box)
      if (code) button(tools, 'Copy code', `Copy code: ${card.title}`, () => copy(code))
      button(tools, 'Copy card', `Copy card: ${card.title}`, () => copy(cardText(card)))
      button(tools, 'Dismiss', `Dismiss: ${card.title}`, () => { remove(box); say('Card dismissed.', true) })
      list.prepend(box)
      list.hidden = false
      while (list.children.length > MAX_CARDS) remove(list.lastElementChild!)
      say(`New card: ${card.title}`, true)
    },
    dispose() { host.remove() },
  }
}
