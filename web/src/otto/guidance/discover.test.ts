// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_DISCOVERED, discoverGuideControls, MAX_DISCOVERED, type DiscoverOptions } from './discover'
import { findGuideTarget, guideTargetsContext, listGuideTargets, onGuideTargetsChange, registerGuideTarget } from './targets'
import { isRuntimeId } from '../runtimeId'
import { contextBytes, MAX_CONTEXT_BYTES } from '../contextBudget'

// happy-dom has no layout. A box comes from data-box="left top width height" (default: on screen), and drawn is what the
// styles and attributes used here say.
const proto = Element.prototype as unknown as { checkVisibility: (o?: { visibilityProperty?: boolean }) => boolean; getBoundingClientRect: () => DOMRect }
proto.checkVisibility = function (this: Element, o) {
  if (this.closest('[hidden], [style*="display: none"]')) return false
  return !(o?.visibilityProperty && this.closest('[style*="visibility: hidden"], [style*="opacity: 0"]'))
}
proto.getBoundingClientRect = function (this: Element) {
  const [x, y, width, height] = (this.getAttribute('data-box') ?? '10 10 100 20').split(' ').map(Number)
  return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON() {} }
}

let off = () => {}
const on = (options?: DiscoverOptions) => { off(); off = discoverGuideControls(options) }
const html = (text: string) => { document.body.innerHTML = text }
const labels = () => listGuideTargets().map(t => t.label)
const idOf = (label: string) => listGuideTargets().find(t => t.label === label)!.id
const $ = (selector: string) => document.querySelector(selector)!

beforeEach(() => html(''))
afterEach(() => { off(); off = () => {}; vi.useRealTimers(); html('') })

describe('what is found', () => {
  it('nothing while it is off, and nothing once it is switched off again', () => {
    html('<a href="/x">Prices</a>')
    expect(listGuideTargets()).toEqual([])
    on()
    const id = idOf('Prices')
    off()
    expect(listGuideTargets()).toEqual([])
    expect(findGuideTarget(id)).toBeNull()
  })

  it('links, buttons and named landmarks, native or by role, with what each is', () => {
    html(`<nav aria-label="Pages"><a href="/a">Prices</a></nav><nav><i>no name</i></nav>
      <main><button>Save</button><details open><summary>More options</summary></details><input type="submit" value="Send it"><input type="submit">
      <div role="button">Play</div><span role="link">Read on</span><div role="tab">Billing</div><div role="menuitem">Copy</div>
      <section aria-labelledby="h"><h2 id="h">Our team</h2></section><a>not a link</a><p>text</p><label>Name <input></label></main>`)
    on()
    expect(listGuideTargets().map(t => [t.label, t.description])).toEqual([
      ['Pages', 'navigation'], ['Prices', 'link'], ['Save', 'button'], ['More options', 'button'], ['Send it', 'button'], ['Submit', 'button'],
      ['Play', 'button'], ['Read on', 'link'], ['Billing', 'tab'], ['Copy', 'menu item'], ['Our team', 'section'],
    ])
    expect(listGuideTargets().every(t => isRuntimeId(t.id))).toBe(true)
  })

  it('a disabled control is offered as disabled', () => {
    html('<button disabled>Pay</button>')
    on()
    expect(listGuideTargets()[0]).toMatchObject({ label: 'Pay', disabled: true })
  })

  it('never what is private, hidden, inert, editable, see-through, too small or off the page, and never Otto himself', () => {
    html(`<div data-otto-private><a href="/a">Jane Doe</a></div><button hidden>a</button><div style="display: none"><button>b</button></div>
      <div aria-hidden="true"><button>c</button></div><div inert><button>d</button></div><button style="visibility: hidden">e</button>
      <button style="opacity: 0">f</button><button data-box="0 0 1 1">g</button><a href="#m" data-box="-9999 0 90 20">Skip</a>
      <div contenteditable="true"><a href="/typed">typed link</a></div><input type="text" role="button" value="typed" aria-label="h">
      <textarea role="button">typed</textarea><select role="button"><option>i</option></select><input type="password" role="button" aria-label="j">
      <div class="voice-assistant"><button>Stop</button></div><div class="otto-notices"><button>Show me</button></div>
      <div class="otto-stage otto-dock"><button>Talk to Otto</button></div><button class="otto-open">Talk</button><otto-mascot><button>k</button></otto-mascot>
      <button>Fine</button>`)
    on()
    expect(labels()).toEqual(['Fine'])
  })

  it('a control scrolled past inside a box of its own still counts', () => {
    html('<div id="box"><button data-box="0 -400 90 20">Earlier</button></div>')
    on()
    expect(labels()).toEqual([])
    Object.defineProperty($('#box'), 'scrollTop', { value: 500 })
    expect(labels()).toEqual(['Earlier'])
    // Scrolling down does not bring back what is parked to the left.
    $('button').setAttribute('data-box', '-9999 10 90 20')
    expect(labels()).toEqual([])
  })
})

describe('names', () => {
  it('aria-labelledby, then aria-label, the text with its images, then the title; nameless ones are left out', () => {
    html(`<b id="l">From elsewhere</b><b id="gone" hidden>From a hidden label</b>
      <button aria-labelledby="l" aria-label="x">x</button><button aria-labelledby="gone">x</button><button aria-label="By label">x</button>
      <a href="/i"><img alt="Download"> <span>the app</span></a><button title="By title"><svg></svg></button><button>×</button><button></button>
      <button>Two<br>lines\n\u0007 here</button>`)
    on()
    expect(labels()).toEqual(['From elsewhere', 'From a hidden label', 'By label', 'Download the app', 'By title', 'Two lines here'])
  })

  it('leave out private, hidden, decorative and typed parts', () => {
    html(`<div data-otto-private><b id="p">Jane</b></div><input id="v" value="typed"><div id="e" contenteditable="true">typed</div>
      <button>Invoice <span data-otto-private>Jane</span><i aria-hidden="true">star</i><span hidden>soon</span><textarea>typed</textarea></button>
      <button aria-labelledby="p v e">Fallback</button>`)
    on()
    expect(labels()).toEqual(['Invoice', 'Fallback'])
  })

  it('never carry an address: a link that shows one keeps its host', () => {
    html(`<a href="https://a.example/x?token=s3cret">https://user:pw@a.example/x?token=s3cret</a><a href="/y?key=k3y">www.b.example/y?key=k3y</a><a href="/z?key=k3y">Plain</a>`)
    on()
    expect(labels()).toEqual(['a.example', 'www.b.example', 'Plain'])
    expect(JSON.stringify(guideTargetsContext())).not.toMatch(/s3cret|k3y|pw/)
  })

  it('are capped', () => {
    html(`<button>${'word '.repeat(50)}</button>`)
    on()
    expect(labels()[0].length).toBeLessThanOrEqual(60)
  })
})

describe('namesakes', () => {
  it('one inside another is one control; two different ones stay two', () => {
    html('<li role="menuitem"><a href="/s">Settings</a></li><a href="/card">A card <button>Save</button></a>')
    on()
    expect(labels()).toEqual(['Settings', 'A card Save', 'Save'])
    expect(findGuideTarget(idOf('Settings'))!.element).toBe($('li a'))
  })

  it('links to one place are one, and the one in the main content is kept', () => {
    html('<header><a href="/d">Download</a></header><main><a id="m" href="/d">Download</a></main><footer><a href="/d">Download</a></footer>')
    on()
    expect(labels()).toEqual(['Download'])
    expect(findGuideTarget(listGuideTargets()[0].id)!.element).toBe($('#m'))
  })

  it('on screen wins over off screen, but not over the one already offered', () => {
    html('<main><a id="a" href="/d" data-box="0 5000 90 20">Download</a><a id="b" href="/d">Download</a></main>')
    on()
    const { id } = listGuideTargets()[0]
    expect(findGuideTarget(id)!.element).toBe($('#b'))
    $('#a').setAttribute('data-box', '0 10 90 20'); $('#b').setAttribute('data-box', '0 -90 90 20')
    vi.stubGlobal('scrollY', 5000)
    expect(listGuideTargets().map(t => t.id)).toEqual([id])
    vi.unstubAllGlobals()
  })

  it('different ones are told apart by their heading, else their landmark', () => {
    html(`<main><article><button>Buy</button><h3>Basic</h3></article><article><h3>Pro</h3><button>Buy</button></article>
      <section><h2>Plans</h2><h3>One</h3><p><a href="/1">Read more</a></p><h3>Two</h3><p><a href="/2">Read more</a></p></section></main>
      <footer><button>Buy</button></footer>`)
    on()
    expect(labels()).toEqual(['Buy (Basic)', 'Buy (Pro)', 'Read more (One)', 'Read more (Two)', 'Buy (footer)'])
  })

  it('ones nothing tells apart are offered once', () => {
    html('<h2>Invoices</h2><button>Edit</button><button>Edit</button><a href="#">Go</a><a href="#">Go</a>')
    on()
    expect(labels()).toEqual(['Edit (Invoices)', 'Go (Invoices)'])
  })

  it("a private heading never becomes a label's context", () => {
    html('<div><h3 data-otto-private>Jane</h3><button>Edit</button></div><footer><button>Edit</button></footer>')
    on()
    expect(labels()).toEqual(['Edit', 'Edit (footer)'])
  })
})

describe('beside registered and tagged targets', () => {
  it('those come first, and their elements are not offered twice', () => {
    html(`<a href="/a">First on the page</a><button id="r">Registered</button><button data-otto-target="t" data-otto-label="Tagged">x</button>
      <div data-otto-target="wrap" data-otto-label="Download"><a href="/d">Download</a></div><button data-otto-target="a b">bad id</button>`)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const unregister = registerGuideTarget('r', '#r')
    on()
    expect(labels()).toEqual(['Registered', 'Tagged', 'Download', 'First on the page'])
    unregister()
    vi.restoreAllMocks()
  })

  it('a namesake of a tagged one is told apart from it, or left out', () => {
    html('<button data-otto-target="buy">Buy</button><div><button>Buy</button></div><footer><button>Buy</button></footer>')
    on()
    expect(labels()).toEqual(['Buy', 'Buy (footer)'])
  })

  it('tagged ones survive the size cap; what was found goes first, and is counted', () => {
    const tagged = Array.from({ length: 100 }, (_, i) => `<b data-otto-target="t${i}" data-otto-label="${'x'.repeat(50)} ${i}">b</b>`).join('')
    html(Array.from({ length: 150 }, (_, i) => `<button>${'日本語'.repeat(15)} ${i}</button>`).join('') + tagged)
    on({ max: 100 })
    const context = guideTargetsContext() as { targets: { id: string }[]; omitted: number }
    expect(contextBytes(context)).toBeLessThanOrEqual(MAX_CONTEXT_BYTES)
    expect(context.targets.slice(0, 100).map(t => t.id)).toEqual(Array.from({ length: 100 }, (_, i) => `t${i}`))
    expect(context.targets.length).toBeGreaterThan(100)
    expect(context.omitted).toBe(250 - context.targets.length)
  })

  it('at most `max`, on screen and main content first, never over the ceiling', () => {
    html(`<nav><button>Nav</button></nav><main>${Array.from({ length: 300 }, (_, i) => `<button data-box="0 ${i < 290 ? 9000 : 10} 90 20">b ${i}</button>`).join('')}</main>`)
    on({ max: 12 })
    expect(labels()).toEqual([...Array.from({ length: 10 }, (_, i) => `b ${290 + i}`), 'Nav', 'b 0'])
    on({ max: 9999 }); expect(labels()).toHaveLength(MAX_DISCOVERED)
    on({ max: NaN }); expect(labels()).toHaveLength(DEFAULT_DISCOVERED)
    on({ max: 0 }); expect(labels()).toEqual([])
  })
})

describe('ids', () => {
  it('stay with their element while the page changes around it, and across conversations', () => {
    html('<main><button id="b">Save</button></main>')
    on()
    const id = idOf('Save')
    $('main').insertAdjacentHTML('afterbegin', '<button>New</button>')
    $('main').append($('#b'))
    expect(idOf('Save')).toBe(id)
    $('#b').textContent = 'Save (2)'
    expect(idOf('Save (2)')).toBe(id)
    on()
    expect(idOf('Save (2)')).toBe(id)
  })

  it('stop resolving when the element is gone, hidden or made private, before any new report', () => {
    html('<button id="b">Save</button>')
    on()
    const id = idOf('Save')
    const b = $('#b')
    expect(findGuideTarget(id)).toEqual({ element: b, info: { id, label: 'Save', description: 'button' } })
    for (const attribute of ['hidden', 'data-otto-private', 'inert']) {
      b.setAttribute(attribute, ''); expect(findGuideTarget(id)).toBeNull()
      b.removeAttribute(attribute); expect(findGuideTarget(id)?.element).toBe(b)
    }
    // Drawn again as a new element: a new id, and the old one stays dead.
    b.replaceWith(Object.assign(document.createElement('button'), { textContent: 'Save' }))
    expect(findGuideTarget(id)).toBeNull()
    expect(idOf('Save')).not.toBe(id)
    expect(findGuideTarget(id)).toBeNull()
  })

  it('do not follow an element the page reuses for another control', () => {
    html('<a id="a" href="/cats">Cats</a><button id="b">Archive</button><a id="p" href="/2">2</a><div><h3 id="h">Ann</h3><button id="d">Delete</button></div><div><h3>Bob</h3><button>Delete</button></div>')
    on()
    const old = { a: idOf('Cats'), b: idOf('Archive'), p: idOf('2'), d: idOf('Delete (Ann)') }
    $('#a').textContent = 'Dogs'; $('#a').setAttribute('href', '/dogs')
    $('#b').textContent = 'Delete all'
    $('#p').textContent = '3'; $('#p').setAttribute('href', '/3')
    $('#h').textContent = 'Zoe'
    for (const id of Object.values(old)) expect(findGuideTarget(id), id).toBeNull()
    const now = listGuideTargets().map(t => t.id)
    for (const id of Object.values(old)) { expect(now).not.toContain(id); expect(findGuideTarget(id)).toBeNull() }
  })

  it("a marked control stays a found one, and a copy of it doesn't answer for it", () => {
    html('<button id="b">Save</button><b data-otto-target="t">Tagged</b>')
    on()
    const id = idOf('Save')
    $('#b').setAttribute('data-otto-target', id)
    document.body.prepend($('#b').cloneNode(true))
    expect(findGuideTarget(id)!.element).toBe(document.querySelectorAll('button')[1])
    expect(listGuideTargets().map(t => t.id)[0]).toBe('t')
  })
})

describe('looking again', () => {
  it('once the page has settled, not for Otto\'s own interface, and not after it is off', async () => {
    vi.useFakeTimers()
    html('<main></main><div class="voice-assistant"><p></p></div>')
    on()
    const heard = vi.fn()
    const stop = onGuideTargetsChange(heard)
    for (let i = 0; i < 5; i++) { $('main').append(document.createElement('button')); await vi.advanceTimersByTimeAsync(100) }
    expect(heard).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(300)
    expect(heard).toHaveBeenCalledTimes(1)
    $('.voice-assistant p').textContent = 'words'
    await vi.advanceTimersByTimeAsync(3000)
    expect(heard).toHaveBeenCalledTimes(1)
    // A page that never settles is still looked at.
    for (let i = 0; i < 25; i++) { $('main').setAttribute('style', `top: ${i}px`); await vi.advanceTimersByTimeAsync(100) }
    expect(heard).toHaveBeenCalledTimes(2)
    off(); heard.mockClear()
    $('main').append(document.createElement('button'))
    await vi.advanceTimersByTimeAsync(3000)
    expect(heard).not.toHaveBeenCalled()
    stop()
  })
})
