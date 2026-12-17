// Writes docs/accessibility-profiles.md from web/src/otto/accessibility/profiles.json, so the readable list and the data
// Otto uses never disagree. Run: node scripts/accessibility-doc.mjs   (a test fails when the page is out of date)
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const DATA = resolve(here, '../src/otto/accessibility/profiles.json')
export const DOC = resolve(here, '../../docs/accessibility-profiles.md')

/** The page, from the data. Pure. */
export function renderProfilesDoc(data) {
  const L = ['# Accessibility profiles: who Otto adapts for, and how', '',
    '<!-- Generated from web/src/otto/accessibility/profiles.json by web/scripts/accessibility-doc.mjs. Edit the JSON, then run `cd web && node scripts/accessibility-doc.mjs`. -->', '',
    'Otto can change how a website looks and how he speaks for a visitor who tells him about a need ("I\'m red colour blind", "I\'m dyslexic", "bright screens hurt"). This page lists the needs the data covers and what helps. The data itself is [`web/src/otto/accessibility/profiles.json`](../web/src/otto/accessibility/profiles.json).', '',
    'How to read it:',
    '- **Default** adaptations are the ones Otto applies when the visitor asks for that profile. **Optional** ones he offers, and applies only if the visitor says yes.',
    '- **Switched on automatically** marks a behaviour Otto\'s browser code really changes when the profile is on (`web/src/otto/accessibility/behaviour.ts`), and undoes when it is off. A behaviour without it is still a plan: Otto must not claim it, and the server lists it as `not_automatic_yet`.',
    '- **Evidence** is how well research supports it: strong, moderate or weak. Weak ones are always optional.',
    '- Otto never applies a profile on his own guess. A browser setting (like reduced motion) can make him *offer* one; the visitor decides.',
    '- It lasts for this visit only and is never remembered: what a visitor says about their needs is health information (D-47).',
    '- Sources were not fetched while this was compiled (the network was blocked): spot-check them, and the prevalence figures, before quoting them.', '',
    '## For site authors: make your site adaptable', '',
    'Otto changes a page in three ways: his own panel, a stylesheet scoped to `html.otto-a11y-<profile>`, and **your own design tokens**. For the last one, build your colours on CSS custom properties and tell Otto which is which in `site.json`:', '',
    '```json', '"accessibility": { "tokens": { "danger": "--brand-red", "success": "--brand-green", "warning": "--brand-amber", "background": "--page-bg", "text": "--page-ink", "muted": "--page-muted", "link": "--link" } }', '```', '',
    'The roles are `background`, `text`, `muted`, `link`, `danger`, `success`, `warning` and `info`. Declare the ones you have; Otto leaves the rest alone. Then, for every profile to work well:', '',
    '- Use your tokens everywhere (`color: var(--brand-red)`), not hard-coded colours, so a swap reaches every red.',
    '- Never carry meaning by colour alone: an error also has text or an icon, a link is also underlined, a required field also says so.',
    '- Use real HTML: headings in order, `<button>` for buttons, labels on fields, `aria-invalid` on fields in error, visible focus. The profiles\' CSS hooks onto these.',
    '- Let text reflow: relative units (`rem`, `em`, `ch`), no fixed heights on text, so larger text and wider spacing do not overlap.',
    '- Respect `prefers-reduced-motion` yourself, and keep flashing under 3 per second.',
    '- Give each part Otto may point at an `id` or a `data-otto-target`, and list it in `site.json` (D-45).', '',
    '## The profiles', '',
    '| Group | Profiles |', '|---|---|',
    ...data.groups.map(g => `| ${g.name} | ${data.profiles.filter(p => p.group === g.id).map(p => p.name).join('; ')} |`), '']
  for (const g of data.groups) {
    L.push(`## ${g.name}`, '')
    for (const p of data.profiles.filter(x => x.group === g.id)) {
      L.push(`### ${p.name} (\`${p.id}\`)`, '', p.who, '')
      if (p.prevalence) L.push(`*How many:* ${p.prevalence}`, '')
      L.push('**What gets in the way:**', ...p.barriers.map(b => `- ${b}`), '', '**What helps:**')
      for (const a of p.adaptations) L.push(`- ${a.what}${a.strength === 'optional' ? ' *(optional)*' : ''}${a.automatic ? ' *(switched on automatically)*' : ''}${a.evidence ? ` Evidence: ${a.evidence}.` : ''}`)
      L.push('')
      if (p.otto_voice?.length) L.push('**How Otto speaks:**', ...p.otto_voice.map(v => `- ${v}`), '')
      if (p.cautions?.length) L.push('**Careful:**', ...p.cautions.map(c => `- ${c}`), '')
      if (p.wcag?.length) L.push(`*WCAG:* ${p.wcag.join(', ')}`, '')
      if (p.sources?.length) L.push(`*Sources:* ${p.sources.map(s => `[${s.title}](${s.url})`).join('; ')}`, '')
    }
  }
  return `${L.join('\n').trimEnd()}\n`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(DOC, renderProfilesDoc(JSON.parse(readFileSync(DATA, 'utf8'))))
  console.log(`Wrote ${DOC}`)
}
