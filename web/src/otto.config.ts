// EDIT THIS FILE for each new project: Otto's name, look and voice settings. Your pages, their sections, the FAQ and the
// commands Otto may run are in ./site.json, which the server reads too (D-45): edit them there, once.

import { defineOttoConfig } from './otto/config'
import site from './site.json'
import type { VadSettings } from './otto/gemini/vad'

export const ASSISTANT_NAME = 'Otto'

/** Prefix for what is remembered in localStorage (mic choice, wake word), so two apps on one origin do not share it. */
export const STORAGE_PREFIX = 'otto-kit'

/**
 * The key that opens and closes the panel, pressed with Alt. A single letter or digit, matched by physical key (so it
 * works on any keyboard layout). Change it if Alt+O clashes with your app's own hotkeys, or set null to turn it off.
 */
export const SHORTCUT_KEY: string | null = 'O'

/** What the shortcut is called in the UI ("Alt+O"), or '' when it is off. */
export const SHORTCUT_LABEL = SHORTCUT_KEY ? `Alt+${SHORTCUT_KEY.toUpperCase()}` : ''

/** The language sent to the server and used by the wake-word recogniser. */
export const LANGUAGE = 'en'

/** A place inside a page that Otto can lead the visitor to (lead_to). Found by `anchor` (an element id), then `target` (a
 * guide target id), then `selector`. The model sees only the id, label and keywords; the rest stays in the browser. */
export type SiteSection = { label: string; description?: string; anchor?: string; target?: string; selector?: string; keywords?: string[] }
/** A page of the site. `path` is where it lives (a path or a hash route), for hosts that navigate by URL. */
export type SitePage = { title: string; path: string; purpose: string; how_to?: string[]; sections?: Record<string, SiteSection> }

/** The site map (./site.json): the server checks it at start-up; see server/app/voice/site_map.py. */
export const SITE_PAGES: Readonly<Record<string, SitePage>> = site.pages

export const PAGES: readonly { id: string; title: string }[] = Object.entries(SITE_PAGES).map(([id, page]) => ({ id, title: page.title }))

export type PageId = string

export const isPage = (value: unknown): value is PageId => typeof value === 'string' && Object.hasOwn(SITE_PAGES, value)

/** The section `section` of page `page`, or null when the site map has no such section. */
export const siteSection = (page: string, section: string): SiteSection | null =>
  (Object.hasOwn(SITE_PAGES, page) && SITE_PAGES[page].sections && Object.hasOwn(SITE_PAGES[page].sections!, section)
    ? SITE_PAGES[page].sections![section] : null)

/** Where a page lives, from the site map: hand it to your router, or to `location.assign` on a multi-page site. */
export const sitePath = (page: string): string | null => (isPage(page) ? SITE_PAGES[page].path : null)

/** Commands the server's `run_command` tool may send: "commands" in ./site.json. */
export const COMMANDS: readonly string[] = site.commands.map(command => command.id)

export type CommandName = string

/** How each command is described in the panel's "Otto did" list. */
export const COMMAND_LABELS: Readonly<Record<CommandName, string>> = Object.fromEntries(site.commands.map(command => [command.id, command.label]))

/**
 * "Hey Otto", with spellings speech recognisers often write for the name. Change this if you rename Otto.
 * Group 1 is whatever was said after the phrase.
 */
export const WAKE_PHRASE = /\b(?:hey+|hay|hei|okay|ok)[\s,.!-]*(?:otto|ottos|auto|audo|oddo|odo|oto)\b[\s,.!?-]*(.*)$/i

/**
 * The mascot: Otto's look, gestures, sound, movement, idle life and reactions. Every setting and its default is in
 * web/src/otto/config.ts; name here only what this app changes. A theme preset ('default', 'midnight', 'cyber',
 * 'minimal') sets several at once, and your overrides go on top of it.
 */
export const OTTO_CONFIG = defineOttoConfig({
  name: ASSISTANT_NAME,
  theme: 'default',
  hotkey: SHORTCUT_KEY,
  // colors: { clay: '#2E3034', visor: '#0A0A0C', eyes: '#F8EC6A' },
  // sound: { soundVolume: 0.5 },
  // movement: { avoid: ['.cookie-banner'] },
  // idle: { sleepTimeoutMs: 120_000 },
})

// The same settings by their older names, for code that reads them directly.
export const ROBOT_COLORS = OTTO_CONFIG.colors
export const ROBOT_BACKGROUND = OTTO_CONFIG.background
export const GESTURE_SETTINGS = OTTO_CONFIG.gestures
export const MOVEMENT_SETTINGS = OTTO_CONFIG.movement
export const IDLE_SETTINGS = OTTO_CONFIG.idle
export const SOUND_SETTINGS = OTTO_CONFIG.sound

/**
 * Cutting Otto off by talking over him (open mic). While Otto is audible the microphone sends nothing (browsers do not
 * cancel his echo reliably), so the page itself listens for a voice clearly louder than his echo and than the room: a
 * frame peak of at least `level` (0..1) AND `floorRatio` times the noise floor learned while he was silent (a fan sets that
 * floor, so it cannot cut him off), held for `holdMs`. A dip shorter than `gapMs` does not restart the run. A burst shorter
 * than `holdMs` is rejected. Raise `level` if Otto cuts himself off on loud speakers; lower it if talking over him does
 * not work. Right after the microphone opens (before `calibrationMs` of his silence) a voice cannot cut him off yet. Pressing Talk (push-to-talk) or "Stop speaking" always cuts him off.
 */
export const BARGE_IN = {
  enabled: true,
  level: 0.22,
  holdMs: 200,
  floorRatio: 4,
  gapMs: 100,
  /** No interruption is accepted until the room's floor has been learned from this much of Otto's silence. */
  calibrationMs: 400,
  /** The last frames held back (50 ms each) that are sent once he is cut off, so the first words reach the server. */
  keepFrames: 8,
}

/**
 * When the visitor has finished talking (the Gemini adapter's createGeminiVoiceBridge, passed as its `vad` option, and
 * the open mic's gate on this page). The page meters the microphone and follows the room's noise floor: speech starts when
 * the level stays above `enterRatio` times the floor (never below `speechThreshold`, RMS 0..1) for `speechOnsetMs`, holds
 * down to `exitRatio` times the floor, and the turn ends after `silenceTimeoutMs` below that, and Otto starts thinking.
 * A fan or a hum therefore does not keep a turn open; you do not raise `speechThreshold` for a noisy room, only for a
 * microphone that is hot in a silent one. `calibrationMs`: at the start only the floor is learned.
 */
export const VAD: VadSettings = {
  speechThreshold: 0.02,
  speechOnsetMs: 180,
  silenceTimeoutMs: 1000,
  noSpeechTimeoutMs: 6000,
  maxTurnDurationMs: 30_000,
  enterRatio: 2.5,
  exitRatio: 1.6,
  minExitLevel: 0.012,
  calibrationMs: 400,
}

/** The URL of the server. Empty in development: Vite proxies /api to it (vite.config.ts). Set VITE_API_URL in production. */
export function apiBase(): string {
  return (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
}
