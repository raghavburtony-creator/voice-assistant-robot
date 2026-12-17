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
    '- **Evidence** is how well research supports it: strong, moderate or weak. Weak ones are always optional.',
    '- Otto never applies a profile on his own guess. A browser setting (like reduced motion) can make him *offer* one; the visitor decides.',
    '- Sources were not fetched while this was compiled (the network was blocked): spot-check them, and the prevalence figures, before quoting them.', '',
    '| Group | Profiles |', '|---|---|',
    ...data.groups.map(g => `| ${g.name} | ${data.profiles.filter(p => p.group === g.id).map(p => p.name).join('; ')} |`), '']
  for (const g of data.groups) {
    L.push(`## ${g.name}`, '')
    for (const p of data.profiles.filter(x => x.group === g.id)) {
      L.push(`### ${p.name} (\`${p.id}\`)`, '', p.who, '')
      if (p.prevalence) L.push(`*How many:* ${p.prevalence}`, '')
      L.push('**What gets in the way:**', ...p.barriers.map(b => `- ${b}`), '', '**What helps:**')
      for (const a of p.adaptations) L.push(`- ${a.what}${a.strength === 'optional' ? ' *(optional)*' : ''}${a.evidence ? ` Evidence: ${a.evidence}.` : ''}`)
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
