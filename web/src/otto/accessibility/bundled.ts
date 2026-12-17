// The accessibility profiles this app ships (the React kit): checked once, at load. A site that embeds <otto-mascot>
// loads its own copy at runtime instead (loadAccessibilityProfiles in otto-mascot/navigation), so the package carries none.
import data from './profiles.json'
import { parseProfiles } from './profiles'

export const PROFILES = parseProfiles(data)
