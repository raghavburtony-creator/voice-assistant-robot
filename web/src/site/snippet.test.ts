import { describe, expect, it } from 'vitest'
import { BUILD_CMD, buildSnippet, cleanHotkey, KIT_PATHS, setupLine, type SnippetOptions } from './snippet'

const base: SnippetOptions = { theme: 'default', sound: true, placement: 'dock', hotkey: 'O' }

describe('buildSnippet', () => {
  it('gives a bare tag for the defaults', () => {
    expect(buildSnippet(base, 'html')).toBe('<otto-mascot></otto-mascot>')
    expect(buildSnippet(base, 'react')).toBe('<OttoMascot />')
  })
  it('names each option as the element and the React props do', () => {
    const all: SnippetOptions = { theme: 'midnight', sound: false, placement: 'inline', hotkey: 'k' }
    expect(buildSnippet(all, 'html')).toBe('<otto-mascot theme="midnight" sound-enabled="false" placement="inline" hotkey="K"></otto-mascot>')
    expect(buildSnippet(all, 'react')).toBe('<OttoMascot theme="midnight" soundEnabled={false} placement="inline" hotkey="K" />')
  })
  it('leaves a bad hotkey out', () => {
    for (const hotkey of ['', '!', 'ab', ' ', 'é']) expect(buildSnippet({ ...base, hotkey }, 'html')).toBe('<otto-mascot></otto-mascot>')
    expect(cleanHotkey('7')).toBe('7')
    expect(cleanHotkey('-')).toBeNull()
  })
  it('turns sound on explicitly where the theme defaults it off', () => {
    expect(buildSnippet({ ...base, theme: 'minimal', sound: true }, 'html')).toContain('sound-enabled="true"')
  })
})

describe('install steps', () => {
  it('loads the element as a module, or imports the React wrapper', () => {
    expect(setupLine('html')).toBe('<script type="module" src="/otto-mascot.js"></script>')
    expect(setupLine('react')).toBe("import { OttoMascot } from 'otto-mascot/react'")
  })
  it('names the three kit paths and the library build', () => {
    expect(KIT_PATHS).toEqual(['web/src/otto/', 'web/src/otto.config.ts', 'web/public/otto/'])
    expect(BUILD_CMD).toBe('cd web && npm run build:lib')
  })
})
