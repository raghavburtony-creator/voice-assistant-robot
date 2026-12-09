// Subagent C builds this section (the customiser and the snippet).
import type { ThemeName } from '../otto'
import Chapter from './Chapter'
export default function Customize(_props: { theme: ThemeName; onTheme: (theme: ThemeName) => void }) {
  return <Chapter id="make" eyebrow="Make it yours" heading={['Your app.', 'Your Otto.']} label="the customiser" spot="center" />
}
