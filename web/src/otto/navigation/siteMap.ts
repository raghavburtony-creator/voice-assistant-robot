// The site map (D-45) as the browser checks it: the same rules as server/app/voice/site_map.py. Core: plain data in,
// answers out, no DOM. The React kit builds one from the bundled ./site.json (otto.config.ts); the <otto-mascot> navigation
// adapter (D-46) builds one at runtime from the site's own file, so the package never carries this repo's demo site.

/** A place inside a page that Otto can lead the visitor to (lead_to). Found by `anchor` (an element id), then `target` (a
 * guide target id), then `selector`. The model sees only the id, label and keywords; the rest stays in the browser. */
export type SiteSection = { label: string; description?: string; anchor?: string; target?: string; selector?: string; keywords?: string[] }
/** A page of the site. `path` is where it lives (a path or a hash route), for hosts that navigate by URL. */
export type SitePage = { title: string; path: string; purpose: string; how_to?: string[]; sections?: Record<string, SiteSection>
  /** Questions the voice panel offers on this page before the first message, instead of the site-wide ones. */
  suggestions?: string[] }
export type SiteCommand = { id: string; label: string }
/** Where a person can help when Otto can't. `destination` is a page id or a "page.section" id. */
export type SiteSupport = { label: string; details?: string; destination: string }
export type SiteMapFile = { version: 1; site: { description: string }; pages: Record<string, SitePage>; faq?: { q: string; a: string }[]; commands?: SiteCommand[]
  /** role -> the site's CSS custom property, for accessibility profiles (D-47). */
  accessibility?: { tokens?: Record<string, string> }
  /** Questions the voice panel offers before the first message, on a page that lists none of its own. */
  suggestions?: string[]; support?: SiteSupport }

/** A page or section id: a runtime id without dots, so "page.section" splits back unambiguously. */
const PART = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,30}$/
const RUNTIME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/
const COMMAND = /^[a-z][a-z0-9_]{0,39}$/
/** Accessibility roles a site may map to its own CSS custom properties (the same list as accessibility/profiles.ts). */
const ROLE = /^(background|text|muted|link|danger|success|warning|info)$/
const CSS_VAR = /^--[A-Za-z0-9_-]{1,60}$/

// Hand-written rather than a schema library: this ships in otto-mascot/navigation, on other people's pages, so it stays small.
type Check = (value: unknown, at: string) => void
const fail = (at: string, message: string): never => { throw new Error(`Otto's site map is not valid: ${at || '(root)'}: ${message}`) }
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (max: number, required = true): Check => (v, at) => {
  if (typeof v !== 'string') fail(at, 'must be text')
  const n = (v as string).trim().length
  if ((required && n === 0) || n > max) fail(at, required ? `must be 1 to ${max} characters` : `must be at most ${max} characters`)
}
const pattern = (re: RegExp, what: string): Check => (v, at) => { if (typeof v !== 'string' || !re.test(v)) fail(at, `must be ${what}`) }
const list = (each: Check, max: number): Check => (v, at) => {
  if (!Array.isArray(v)) fail(at, 'must be a list')
  if ((v as unknown[]).length > max) fail(at, `must have at most ${max} entries`)
  ;(v as unknown[]).forEach((item, i) => each(item, `${at}.${i}`))
}
/** An object with exactly these keys (`?` marks an optional one); an unknown key is a typo, so it is refused. */
const object = (shape: Record<string, Check>): Check => (v, at) => {
  if (!isRecord(v)) fail(at, 'must be an object')
  const value = v as Record<string, unknown>
  for (const k of Object.keys(value)) if (!(k in shape) && !(`${k}?` in shape)) fail(at, `unknown key "${k}"`)
  for (const [spec, check] of Object.entries(shape)) {
    const optional = spec.endsWith('?')
    const k = optional ? spec.slice(0, -1) : spec
    if (value[k] === undefined) { if (!optional) fail(at, `"${k}" is missing`); continue }
    check(value[k], at ? `${at}.${k}` : k)
  }
}
const record = (key: RegExp, each: Check, max: number): Check => (v, at) => {
  if (!isRecord(v)) fail(at, 'must be an object')
  const entries = Object.entries(v as Record<string, unknown>)
  if (entries.length > max) fail(at, `must have at most ${max} entries`)
  for (const [k, item] of entries) { if (!key.test(k)) fail(`${at}.${k}`, 'is not a valid id (letters, digits, _ : -, no dots)'); each(item, `${at}.${k}`) }
}

const section: Check = (v, at) => {
  object({ label: text(80), 'description?': text(200, false), 'anchor?': pattern(PART, 'an element id'),
    'target?': pattern(RUNTIME, 'a guide target id'), 'selector?': text(200), 'keywords?': list(text(80), 8) })(v, at)
  const s = v as SiteSection
  if (!s.anchor && !s.target && !s.selector) fail(at, 'a section needs an anchor, a target or a selector')
}
// Same-site only: a path, a hash route or a query, never another origin or a script.
const path: Check = (v, at) => {
  text(200)(v, at)
  if (!/^[/#?]/.test(v as string) || (v as string).startsWith('//')) fail(at, 'must start with /, # or ?')
}
const page = object({ title: text(80), path, purpose: text(300), 'how_to?': list(text(300), 8), 'sections?': record(PART, section, 20),
  'suggestions?': list(text(80), 4) })
const command = object({ id: pattern(COMMAND, 'a command id (a-z, 0-9, _)'), label: text(80) })
const siteFile: Check = (v, at) => {
  object({ version: (x, a) => { if (x !== 1) fail(a, 'must be 1') }, site: object({ description: text(300) }),
    pages: record(PART, page, 50), 'faq?': list(object({ q: text(300), a: text(600) }), 30), 'commands?': list(command, 30),
    'accessibility?': object({ 'tokens?': record(ROLE, pattern(CSS_VAR, 'a CSS custom property (--name)'), 8) }),
    'suggestions?': list(text(80), 4),
    'support?': object({ label: text(80), 'details?': text(300), destination: text(80) }) })(v, at)
  const f = v as SiteMapFile
  if (!Object.keys(f.pages).length) fail('pages', 'a site map needs a page')
  const ids = (f.commands ?? []).map(c => c.id)
  if (new Set(ids).size !== ids.length) fail('commands', 'a command id is listed twice')
  if (f.support) {
    const [pageId, sectionId, ...rest] = f.support.destination.split('.')
    const at = Object.hasOwn(f.pages, pageId) ? f.pages[pageId] : null
    if (!at || rest.length || (sectionId !== undefined && !Object.hasOwn(at.sections ?? {}, sectionId))) {
      fail('support.destination', 'must be a page id or a page.section id of this site map')
    }
  }
}

export type SiteMap = {
  readonly pages: Readonly<Record<string, SitePage>>
  readonly commands: readonly SiteCommand[]
  /** role -> the site's CSS custom property (site.json accessibility.tokens), for accessibility profiles (D-47). */
  readonly accessibilityTokens: Readonly<Record<string, string>>
  /** The questions to offer on `page`: its own, else the site-wide ones, else none. */
  suggestions(page: string): readonly string[]
  isPage(value: unknown): value is string
  section(page: string, section: string): SiteSection | null
  path(page: string): string | null
  isCommand(value: unknown): value is string
}

/** A checked site map, or a thrown error that says what is wrong (the server refuses the same file the same way). */
export function parseSiteMap(raw: unknown): SiteMap {
  siteFile(raw, '')
  const file = raw as SiteMapFile
  return siteMapOf(file.pages, file.commands ?? [], file.accessibility?.tokens ?? {}, file.suggestions ?? [])
}

/** The lookups over pages and commands that are already known to be valid (the bundled file, checked by the server's tests). */
export function siteMapOf(pages: Readonly<Record<string, SitePage>>, commands: readonly SiteCommand[], accessibilityTokens: Readonly<Record<string, string>> = {},
  suggestions: readonly string[] = []): SiteMap {
  const isPage = (value: unknown): value is string => typeof value === 'string' && Object.hasOwn(pages, value)
  const ids = new Set(commands.map(c => c.id))
  return {
    pages,
    commands,
    accessibilityTokens,
    suggestions: page => { const own = isPage(page) ? pages[page].suggestions : undefined; return own?.length ? own : suggestions },
    isPage,
    section: (page, section) => {
      const sections = isPage(page) ? pages[page].sections : undefined
      return sections && Object.hasOwn(sections, section) ? sections[section] : null
    },
    path: page => (isPage(page) ? pages[page].path : null),
    isCommand: (value): value is string => typeof value === 'string' && ids.has(value),
  }
}

/** The page of the site map that `where` shows: a hash route matches `where.hash`, a path matches `where.pathname`. The
 * longest matching path wins, so "/docs/api" beats "/docs". Null when none matches. */
export function pageAt(map: SiteMap, where: { pathname: string; hash: string }): string | null {
  let best: { id: string; length: number } | null = null
  for (const [id, page] of Object.entries(map.pages)) {
    const path = page.path.split('?')[0]
    const hit = path.startsWith('#') ? where.hash === path || (path === '#' && where.hash === '')
      : path === where.pathname || (path !== '/' && where.pathname.startsWith(path.endsWith('/') ? path : `${path}/`))
    if (hit && (!best || path.length > best.length)) best = { id, length: path.length }
  }
  return best?.id ?? null
}
