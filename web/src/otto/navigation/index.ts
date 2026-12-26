// otto-mascot/navigation: let Otto move visitors around any site through <otto-mascot> and the voice bridge (D-46).
// Import it only if you use it; the mascot itself does not load it. No React, no element code.
//
//   import 'otto-mascot'
//   import { createGeminiVoiceBridge } from 'otto-mascot/gemini'
//   import { createOttoNavigator, loadSiteMap } from 'otto-mascot/navigation'
//
//   const mascot = document.querySelector('otto-mascot')!
//   const site = await loadSiteMap('/site.json')                      // your site map (D-45), checked here
//   const cards = createOttoCards(document.querySelector('#otto-cards')!, { onAsk: text => bridge.sendText(text) })
//   const navigator = createOttoNavigator({ otto: mascot, site, onCommand: name => runMyCommand(name), onCard: cards.show })
//   const bridge = createGeminiVoiceBridge(mascot, {
//     transport: { type: 'proxy', url: 'wss://example.com/api/v1/voice/live' },
//     onAction: action => navigator.handle(action),                   // checked here before anything runs
//   })
//   navigator.attach(bridge)                                          // tells the server the page and its targets
//   talkButton.onclick = () => bridge.connect()                       // a bridge is one conversation: make and attach a new one for the next
export { createOttoNavigator, loadAccessibilityProfiles, loadSiteMap } from './navigator'
export type { NavigatorAction, NavigatorReport, NavigatorShow, NavigatorTarget, OttoNavigator, OttoNavigatorOptions } from './navigator'
export { createOttoCards } from './cards'
export type { OttoCards, OttoCardsOptions } from './cards'
export type { OttoCard } from './card'
export { pageAt, parseSiteMap } from './siteMap'
export type { SiteCommand, SiteMap, SiteMapFile, SitePage, SiteSection } from './siteMap'
// Accessibility profiles (D-47): the data is not bundled; serve profiles.json and load it.
export { createAccessibility } from '../accessibility/apply'
export type { Accessibility, AccessibilityOptions, AccessibilityResult } from '../accessibility/apply'
export { ACCESSIBILITY_ROLES, checkHostTokens, parseProfiles, stylesheet } from '../accessibility/profiles'
export type { AccessibilityRole, ActiveProfile, Adaptation, HostTokens, Profile, Profiles, Sheet } from '../accessibility/profiles'
