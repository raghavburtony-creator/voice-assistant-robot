// Smooth scroll (Lenis) feeding GSAP's ScrollTrigger, so scrubbed and pinned motion reads one scroll value. Off on touch
// screens and under reduced motion: the page keeps the browser's own scroll, and reveals show at once.

import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(ScrollTrigger, SplitText)

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = () => window.matchMedia('(pointer: coarse)').matches

let lenis: Lenis | null = null

/** Starts smooth scroll and the reveals. Returns the cleanup. */
export function startScroll(root: HTMLElement): () => void {
  const still = reducedMotion()
  if (!still && !coarse()) {
    lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 })
    lenis.on('scroll', ScrollTrigger.update)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
  }
  const ctx = gsap.context(() => {
    if (still) return
    // Headlines rise line by line; everything else marked [data-reveal] fades up once.
    root.querySelectorAll<HTMLElement>('[data-split]').forEach(heading => {
      const split = SplitText.create(heading, { type: 'lines', mask: 'lines' })
      gsap.from(split.lines, { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: 0.09,
        scrollTrigger: { trigger: heading, start: 'top 85%', once: true } })
    })
    ScrollTrigger.batch(root.querySelectorAll('[data-reveal]'), {
      start: 'top 88%', once: true,
      onEnter: batch => gsap.fromTo(batch, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08 }),
    })
  }, root)
  return () => {
    ctx.revert()
    gsap.ticker.remove(tick)
    gsap.ticker.lagSmoothing(500, 33) // GSAP's default
    lenis?.destroy()
    lenis = null
  }
}

function tick(time: number) { lenis?.raf(time * 1000) }

/** Scrolls to a section by id, smoothly when Lenis runs, and moves focus there for keyboard and screen-reader users. */
export function scrollToSection(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  if (lenis) lenis.scrollTo(target, { offset: -24, duration: 1.4 })
  else target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
  target.focus({ preventScroll: true })
}
