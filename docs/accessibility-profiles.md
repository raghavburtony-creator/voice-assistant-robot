# Accessibility profiles: who Otto adapts for, and how

<!-- Generated from web/src/otto/accessibility/profiles.json by web/scripts/accessibility-doc.mjs. Edit the JSON, then run `cd web && node scripts/accessibility-doc.mjs`. -->

Otto can change how a website looks and how he speaks for a visitor who tells him about a need ("I'm red colour blind", "I'm dyslexic", "bright screens hurt"). This page lists the needs the data covers and what helps. The data itself is [`web/src/otto/accessibility/profiles.json`](../web/src/otto/accessibility/profiles.json).

How to read it:
- **Default** adaptations are the ones Otto applies when the visitor asks for that profile. **Optional** ones he offers, and applies only if the visitor says yes.
- **Switched on automatically** marks a behaviour Otto's browser code really changes when the profile is on (`web/src/otto/accessibility/behaviour.ts`), and undoes when it is off. A behaviour without it is still a plan: Otto must not claim it, and the server lists it as `not_automatic_yet`.
- **Evidence** is how well research supports it: strong, moderate or weak. Weak ones are always optional.
- Otto never applies a profile on his own guess. A browser setting (like reduced motion) can make him *offer* one; the visitor decides.
- It lasts for this visit only and is never remembered: what a visitor says about their needs is health information (D-47).
- Sources were not fetched while this was compiled (the network was blocked): spot-check them, and the prevalence figures, before quoting them.

## For site authors: make your site adaptable

Otto changes a page in three ways: his own panel, a stylesheet scoped to `html.otto-a11y-<profile>`, and **your own design tokens**. For the last one, build your colours on CSS custom properties and tell Otto which is which in `site.json`:

```json
"accessibility": { "tokens": { "danger": "--brand-red", "success": "--brand-green", "warning": "--brand-amber", "background": "--page-bg", "text": "--page-ink", "muted": "--page-muted", "link": "--link" } }
```

The roles are `background`, `text`, `muted`, `link`, `danger`, `success`, `warning` and `info`. Declare the ones you have; Otto leaves the rest alone. Then, for every profile to work well:

- Use your tokens everywhere (`color: var(--brand-red)`), not hard-coded colours, so a swap reaches every red.
- Never carry meaning by colour alone: an error also has text or an icon, a link is also underlined, a required field also says so.
- Use real HTML: headings in order, `<button>` for buttons, labels on fields, `aria-invalid` on fields in error, visible focus. The profiles' CSS hooks onto these.
- Let text reflow: relative units (`rem`, `em`, `ch`), no fixed heights on text, so larger text and wider spacing do not overlap.
- Respect `prefers-reduced-motion` yourself, and keep flashing under 3 per second.
- Give each part Otto may point at an `id` or a `data-otto-target`, and list it in `site.json` (D-45).

## The profiles

| Group | Profiles |
|---|---|
| Seeing | Red-blind or red-weak (protanopia / protanomaly); Green-blind or green-weak (deuteranopia / deuteranomaly); Blue-yellow colour blind (tritanopia / tritanomaly); No colour vision (achromatopsia / monochromacy); Low vision (needs bigger text or zoom); Light sensitivity and glare (photophobia); Blind or screen-reader user |
| Reading, attention and understanding | Dyslexia and reading difficulties; ADHD and attention difficulties; Autism and sensory sensitivity; Low literacy and learning disability; Memory and processing difficulties; Aphasia and language processing difficulties; Reading in a second language |
| Motion, seizures and movement | Photosensitive epilepsy (flashing and flicker sensitivity); Vestibular disorder / motion sensitivity; Migraine and light sensitivity; Tremor, limited dexterity or motor impairment; Keyboard-only or switch access; Fatigue, chronic illness or limited energy |
| Hearing, speech and other needs | Deaf (no or very little hearing); Hard of hearing; Speech difficulties (stammering, dysarthria, non-verbal); Older adults (comfort preferences); Deafblind / braille display user; Temporary or situational needs |

## Seeing

### Red-blind or red-weak (protanopia / protanomaly) (`protanopia`)

People whose red-sensing cones are missing or shifted, so reds look dark, brownish or close to green, and red text on dark backgrounds can almost disappear. Red/green status colours, red error messages and red 'sale' or 'delete' buttons are the usual problems.

*How many:* Protanopia and protanomaly each affect roughly 1% of men and are rare in women (Colour Blind Awareness); colour vision deficiency overall affects about 1 in 12 men and 1 in 200 women.

**What gets in the way:**
- Error messages, required-field markers and 'delete' buttons shown only in red
- Red vs green status (in stock / out of stock, pass / fail, online / offline)
- Red text or red icons on dark or black backgrounds look nearly black
- Charts and maps whose legend relies on red, green and brown
- Links distinguished from body text only by colour

**What helps:**
- Replace red 'danger/error' colours with a dark vermillion (#B34700) and green 'success' colours with Okabe-Ito blue (#0072B2): blue vs orange stays distinct for red-blind visitors, and the darker vermillion keeps reds from looking black-on-dark. Contrast checked: #B34700 text on #FFFFFF is 5.5:1 (4.91:1 on #F2F2F2); #0072B2 text on #FFFFFF is 5.19:1 and #FFFFFF on #0072B2 is 5.19:1; #E69F00 is NOT a text colour on white - use it as a background or icon fill with #000000 text (9.32:1). Evidence: strong.
- Underline body links, give invalid form fields a thick dashed border and draw a 3px blue focus ring with a white halo, so links, errors and focus no longer depend on hue (WCAG 1.4.1). Blue #0072B2 vs white halo is 5.19:1. Evidence: strong.
- Add a text symbol before common alert roles (a warning sign before role=alert, a cross before aria-invalid error text) so status has a shape as well as a colour. Optional because some sites already add icons and doubling them is noisy. *(optional)* Evidence: moderate.
- When Otto describes something colour-coded (a red error, green 'in stock' badge, chart legend), it says the meaning in words and where it is ('the error under the email field says...'), never just 'the red one'. Evidence: strong.
- When a chart or map is on screen, Otto offers to read out the series or legend in words (values, ranking) instead of asking the visitor to match colours. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Refer to things by label, position and shape, not by colour ('the button that says Delete, bottom right').
- If the page uses colour to mean something, say the meaning out loud once ('items marked as unavailable are greyed out with a red X').
- Ask before changing the site's colours, and say how to undo it.

**Careful:**
- There is no browser media query for colour vision deficiency; only apply after the visitor tells Otto.
- Host-token swaps assume a light background; on a dark host theme #B34700 text falls below 4.5:1, so use #E69F00 (7.4:1 on #1E1E1E) for error text instead.
- Brand colours that happen to be red (logos, product photos) should not be changed - only semantic status tokens.
- Do not apply a whole-page colour filter (e.g. 'daltonize' filters); it distorts photos and brand colours and evidence that it helps is weak.
- Shares tokens with deuteranopia; if both are selected apply once.

*WCAG:* 1.4.1 Use of Color, 1.4.3 Contrast (Minimum), 1.4.11 Non-text Contrast, 1.3.3 Sensory Characteristics

*Sources:* [W3C WAI: Understanding SC 1.4.1 Use of Color (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html); [Okabe & Ito: Color Universal Design (CUD) - How to make figures and presentations that are friendly to colorblind people](https://jfly.uni-koeln.de/color/); [Colour Blind Awareness: Types of colour blindness](https://www.colourblindawareness.org/colour-blindness/types-of-colour-blindness/); [WebAIM: Visual Disabilities - Color-blindness](https://webaim.org/articles/visual/colorblind)

### Green-blind or green-weak (deuteranopia / deuteranomaly) (`deuteranopia`)

People whose green-sensing cones are missing or shifted, so reds, greens, browns and oranges look similar. This is the most common form of colour vision deficiency; the usual web problem is red vs green meaning.

*How many:* Deuteranomaly is the most common type, about 5% of men; deuteranopia about 1% of men; both are rare in women (Colour Blind Awareness).

**What gets in the way:**
- Red vs green status, valid / invalid form fields and traffic-light ratings
- Green 'go' and red 'stop' buttons side by side with no text difference
- Chart series in red, green and orange
- Purple vs blue (because the red component of purple is hard to see)
- Links shown only by colour

**What helps:**
- Move status meaning onto the blue-vs-orange axis that green-blind visitors still see: error/danger becomes dark vermillion #B34700, success becomes blue #0072B2, warning becomes orange #E69F00 used as a background or icon. Contrast checked: #B34700 text on #FFFFFF is 5.5:1 (4.91:1 on #F2F2F2); #0072B2 text on #FFFFFF is 5.19:1 and #FFFFFF on #0072B2 is 5.19:1; #E69F00 is NOT a text colour on white - use it as a background or icon fill with #000000 text (9.32:1). Evidence: strong.
- Underline body links, give invalid form fields a thick dashed border and draw a 3px blue focus ring with a white halo, so links, errors and focus no longer depend on hue (WCAG 1.4.1). Blue #0072B2 vs white halo is 5.19:1. Evidence: strong.
- When Otto describes something colour-coded (a red error, green 'in stock' badge, chart legend), it says the meaning in words and where it is ('the error under the email field says...'), never just 'the red one'. Evidence: strong.
- Offer to read a chart's legend and values in words, and to describe which line or bar is highest rather than which colour. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Never say 'click the green button'; say its label and position.
- Name what a colour means ('the fields with errors have a dashed border now').
- Offer the change; do not assume - many people with mild deuteranomaly manage fine.

**Careful:**
- No browser signal exists; only apply after the visitor asks.
- Same token set as protanopia - apply once if both are chosen.
- On dark host themes use #E69F00 for error text (7.4:1 on #1E1E1E) instead of #B34700.
- Avoid recolouring images, logos and product photos.
- Whole-page recolouring filters are not recommended (weak evidence, distort content).

*WCAG:* 1.4.1 Use of Color, 1.4.3 Contrast (Minimum), 1.4.11 Non-text Contrast, 1.3.3 Sensory Characteristics

*Sources:* [W3C WAI: Understanding SC 1.4.1 Use of Color (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html); [Okabe & Ito: Color Universal Design (CUD) - How to make figures and presentations that are friendly to colorblind people](https://jfly.uni-koeln.de/color/); [Colour Blind Awareness: Types of colour blindness](https://www.colourblindawareness.org/colour-blindness/types-of-colour-blindness/); [NHS: Colour vision deficiency (colour blindness)](https://www.nhs.uk/conditions/colour-vision-deficiency/)

### Blue-yellow colour blind (tritanopia / tritanomaly) (`tritanopia`)

People whose blue-sensing cones are missing or weak, so blue and green look alike and yellow can look pale pink or light grey. Yellow highlights, yellow warnings and blue-vs-green coding are the main web problems.

*How many:* Rare, and affects men and women about equally (Colour Blind Awareness; NHS). No reliable single figure given here.

**What gets in the way:**
- Yellow warning banners or highlights that wash out against white
- Blue vs green used to mean different things (links vs success, map layers)
- Light-blue or yellow text on white that already has low contrast
- Chart series in blue, teal and green

**What helps:**
- Keep error as dark vermillion #B34700 (red stays visible to tritans), make success a dark green #00704F only together with a check mark, and turn yellow warnings into orange #E69F00 backgrounds with black text. Contrast: #B34700 on #FFFFFF 5.5:1; #00704F on #FFFFFF 6.12:1; #000000 on #E69F00 9.32:1; Otto accent #0072B2 with white text 5.19:1. Evidence: moderate.
- Underline body links, give invalid form fields a thick dashed border and draw a 3px blue focus ring with a white halo, so links, errors and focus no longer depend on hue (WCAG 1.4.1). Blue #0072B2 vs white halo is 5.19:1. Evidence: strong.
- Give yellow text highlights (<mark>) a black underline and orange background so they still read as highlighted when yellow looks pale. #000000 on #E69F00 is 9.32:1. Evidence: moderate.
- When Otto describes something colour-coded (a red error, green 'in stock' badge, chart legend), it says the meaning in words and where it is ('the error under the email field says...'), never just 'the red one'. Evidence: strong.

**How Otto speaks:**
- Describe highlights and warnings in words ('the yellow box near the top is a warning that...').
- Avoid telling the visitor to tell blue from green; use labels and positions.

**Careful:**
- No browser signal; apply only after the visitor asks.
- Do not reuse the protan/deutan 'blue = success' swap here: blue vs green is the confusion for tritans.
- Some tritan vision changes are acquired (e.g. with age or eye conditions) - never suggest a cause or diagnosis.
- Leave images and brand colours alone.

*WCAG:* 1.4.1 Use of Color, 1.4.3 Contrast (Minimum), 1.4.11 Non-text Contrast

*Sources:* [W3C WAI: Understanding SC 1.4.1 Use of Color (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html); [Colour Blind Awareness: Types of colour blindness](https://www.colourblindawareness.org/colour-blindness/types-of-colour-blindness/); [Okabe & Ito: Color Universal Design (CUD) - How to make figures and presentations that are friendly to colorblind people](https://jfly.uni-koeln.de/color/); [NHS: Colour vision deficiency (colour blindness)](https://www.nhs.uk/conditions/colour-vision-deficiency/)

### No colour vision (achromatopsia / monochromacy) (`achromatopsia`)

People who see little or no colour, so only lightness differences carry meaning. Complete achromatopsia often also brings sensitivity to bright light and reduced sharpness, so glare and small text add to the problem.

*How many:* Complete achromatopsia affects about 1 in 30,000 people worldwide (MedlinePlus Genetics).

**What gets in the way:**
- Any meaning carried only by hue (red error vs green success look the same grey)
- Coloured text whose lightness is close to its background
- Bright white pages causing glare
- Charts, maps and 'colour swatch' product pickers without labels
- Small text, since sharpness is often reduced

**What helps:**
- Make status colours differ in lightness, not hue: error near-black #1A1A1A (17.4:1 on white), success mid-dark grey #4D4D4D (8.45:1), Otto accent black with white text (21:1). Meaning is then carried by icons and words, which the other adaptations add. Evidence: strong.
- Underline links, use a thick dashed border on invalid fields, a solid 3px black focus outline with white halo (21:1), and a warning symbol before role=alert so every colour meaning also has a shape. Evidence: strong.
- Because bright light is often uncomfortable with complete achromatopsia, offer the light-sensitivity (dark, low-glare) profile as well; apply only if the visitor says yes. *(optional)* Evidence: moderate.
- When colour itself is the content (product colour, swatch, chart legend), Otto reads the colour names and meanings aloud. Evidence: strong.

**How Otto speaks:**
- Name colours when they matter ('this shirt comes in navy, olive and rust').
- Point things out by label and position, never by colour.
- Offer the dim theme rather than assuming.

**Careful:**
- These media queries are only weak hints; confirm with the visitor.
- Do not convert the page to greyscale - the visitor already sees it that way and other people sharing the screen lose information.
- Conflicts with photophobia defaults only on brightness: if the visitor also finds light painful, combine with the light-sensitivity profile instead of pure black-on-white.

*WCAG:* 1.4.1 Use of Color, 1.4.3 Contrast (Minimum), 1.4.11 Non-text Contrast, 1.3.3 Sensory Characteristics

*Sources:* [W3C WAI: Understanding SC 1.4.1 Use of Color (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html); [MedlinePlus Genetics: Achromatopsia](https://medlineplus.gov/genetics/condition/achromatopsia/); [W3C WAI: Understanding SC 1.4.11 Non-text Contrast (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

### Low vision (needs bigger text or zoom) (`low-vision`)

People whose sight is reduced even with glasses, who often zoom to 200-400%, use magnifiers, or need more contrast and spacing. Small light-grey text, layouts that break when zoomed, and content far off to the side are common problems.

**What gets in the way:**
- Small or thin text and light-grey text with low contrast
- Pages that need horizontal scrolling or overlap when zoomed
- Faint focus indicators and thin form borders
- Important content or Otto's panel placed far from where the user is magnified
- Text squeezed tightly with little line or letter spacing

**What helps:**
- Apply the WCAG 1.4.12 text-spacing values (line height 1.5, paragraph spacing 2em, letter spacing 0.12em, word spacing 0.16em) so letters and lines are easier to pick out; sites that meet WCAG must not break with these. Evidence: strong.
- Darken body text to near-black #1A1A1A on its background (17.4:1 on white) and make focus rings 3px with a white halo, so text and keyboard focus are easier to see. Evidence: strong.
- Give Otto's own panel high-contrast tokens: ink #1A1A1A on surface #FFFFFF (17.4:1), muted text #4D4D4D (8.45:1, still above 7:1 AAA), accent #005A8C with white text (7.39:1), and a darker border #4D4D4D for clear edges. Evidence: strong.
- Raise the root font size to 125% so rem-based text grows. Optional: browser zoom (Ctrl/Cmd and +) is usually better because it is the visitor's own control and reflows the whole page; Otto can suggest that first. *(optional)* Evidence: moderate.
- Tell the visitor how to zoom with their own browser (Ctrl and plus on Windows, Command and plus on Mac) and that the page should still fit when zoomed; this works everywhere and persists for the site. Evidence: strong.
- Offer to read a section, a table or the fine print aloud, and to say where on the page something is ('top right, under the search box') so a magnifier user knows where to move. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Give locations in words relative to big landmarks (header, main heading, bottom of page) as well as pointing.
- Keep spoken answers short and offer to read more.
- Ask which helps most - bigger text, more contrast or spacing - rather than applying everything.

**Careful:**
- If forced-colors is active (e.g. Windows Contrast Themes), do not set colours at all; the visitor's system colours must win.
- Root font-size changes can break fixed-height site layouts; keep optional and offer undo.
- Maximum contrast is not right for everyone with low vision - some find it causes glare (see light-sensitivity profile); ask.
- Text-spacing !important rules are allowed by the schema only as font settings; remove them if they break icon fonts.

*WCAG:* 1.4.3 Contrast (Minimum), 1.4.4 Resize Text, 1.4.10 Reflow, 1.4.11 Non-text Contrast, 1.4.12 Text Spacing, 2.4.7 Focus Visible, 2.4.13 Focus Appearance

*Sources:* [W3C: Accessibility Requirements for People with Low Vision](https://www.w3.org/TR/low-vision-needs/); [WebAIM: Visual Disabilities - Low Vision](https://webaim.org/articles/visual/lowvision); [W3C WAI: Understanding SC 1.4.12 Text Spacing (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html); [W3C WAI: Understanding SC 1.4.10 Reflow (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)

### Light sensitivity and glare (photophobia) (`light-sensitivity`)

People for whom bright white screens are uncomfortable or painful, for example with migraine, some eye conditions or after a head injury. They usually want a darker, dimmer page with softened contrast rather than stark black-and-white.

**What gets in the way:**
- Large bright white backgrounds and full-screen white images
- Pure white text on pure black, which can look like it glows or smears (halation) for some readers
- Flashing banners, autoplaying video and sudden full-screen changes
- Saturated neon accent colours

**What helps:**
- Switch Otto's panel to a soft dark theme: ink #E0E0E0 on surface #202124 (12.2:1 - readable but not maximum), muted #A8A8A8 (6.77:1), accent #7FBFEF with dark text #202124 on it (8.13:1), border #80868B (4.37:1, above the 3:1 non-text minimum), and no glow. Evidence: moderate.
- If the site exposes surface/text tokens, set a dim dark scheme: background #202124, text #E0E0E0 (12.2:1), muted text #A8A8A8 (6.77:1), links #7FBFEF (8.13:1). Optional because overriding a site's background can leave hard-coded dark text unreadable - check the result and undo if anything vanishes. *(optional)* Evidence: moderate.
- Slightly dim large images and videos (brightness 85%) and use the browser's dark form controls, reducing bright patches without hiding anything. *(optional)* Evidence: weak.
- Stop animations and smooth-scroll effects, which reduces flicker and sudden bright changes (also helps people with migraine triggered by motion). Evidence: moderate.
- Mention that turning on dark mode and lowering brightness in the device settings helps on every site, not just this one. Evidence: moderate.

**How Otto speaks:**
- Speak calmly and do not flash or pulse Otto's spotlight; use a steady, soft outline.
- Ask 'is that more comfortable?' after dimming and offer to go darker or undo.

**Careful:**
- Do not push to maximum contrast (pure #FFFFFF on #000000) - for light-sensitive readers it can increase glare; this conflicts with the low-vision and achromatopsia high-contrast defaults, so ask which matters more.
- Respect forced-colors: active - do not override system colours.
- Host background overrides can make hard-coded dark text unreadable; keep optional and verify.
- Evidence on which dark-theme values help most is limited; treat values as a comfortable starting point.
- Do not claim this treats migraine or any condition.

*WCAG:* 1.4.3 Contrast (Minimum), 1.4.8 Visual Presentation, 2.3.1 Three Flashes or Below Threshold, 2.3.3 Animation from Interactions, 2.2.2 Pause, Stop, Hide

*Sources:* [W3C: Accessibility Requirements for People with Low Vision](https://www.w3.org/TR/low-vision-needs/); [W3C: Media Queries Level 5 (prefers-color-scheme, prefers-contrast, forced-colors)](https://www.w3.org/TR/mediaqueries-5/); [W3C WAI: Understanding SC 1.4.3 Contrast (Minimum) (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

### Blind or screen-reader user (`screen-reader`)

People who cannot see the page, or prefer not to, and hear it through a screen reader or Otto's voice. They move by headings, landmarks, links and form labels, so anything only shown visually (pointing, colour, layout, images without text) is lost.

**What gets in the way:**
- Instructions that depend on sight ('click the blue button on the right')
- Images, icons and buttons with no text alternative or name
- Content that changes without being announced (pop-ups, errors, Otto's spotlight)
- Missing headings, landmarks and form labels
- Two voices at once: a screen reader and Otto speaking over each other

**What helps:**
- Otto describes, never just points: it gives the element's accessible name, role and how to reach it ('the Checkout button, the second button under the heading Your basket'). Its spotlight is visual only and must never be the only answer. Evidence: strong.
- Give directions in terms screen-reader users use: headings, landmarks (main, navigation, search), links and form fields, and their order ('press H to the heading Delivery options, then Tab twice'). Evidence: strong.
- Keep Otto's replies short, let the visitor interrupt, and offer text-only replies in Otto's panel (announced through an aria-live region) if they prefer their own screen reader's voice over Otto's. Evidence: moderate.
- When Otto finds an image, icon button or form field without a text name, it tells the visitor what it appears to be (from nearby text or the page) and says it may not be announced by their screen reader. Evidence: moderate.
- Do not inject visual themes for this profile unless asked; they don't help and can disturb a sighted helper. Never move focus or change the page without saying so. Evidence: strong.

**How Otto speaks:**
- Describe before acting, and confirm what changed afterwards ('I've highlighted the Search field; it's the first field in the page header').
- Never use 'here', 'this' or 'over there' alone.
- Ask whether they want Otto to speak or to stay quiet and put answers in text for their screen reader.
- Read error messages and the field they belong to together.

**Careful:**
- Screen readers cannot be reliably detected by websites, and trying to is a privacy concern; rely on what the visitor says.
- Otto must never click, submit or move focus on its own; describing the action is fine.
- Otto's own panel must itself be keyboard reachable, have a name, and announce new messages - otherwise none of this works.
- Guessing an unlabelled image's meaning can be wrong; say it is a guess.

*WCAG:* 1.1.1 Non-text Content, 1.3.1 Info and Relationships, 1.3.3 Sensory Characteristics, 2.4.6 Headings and Labels, 4.1.2 Name, Role, Value, 4.1.3 Status Messages

*Sources:* [WebAIM: Designing for Screen Reader Compatibility](https://webaim.org/techniques/screenreader/); [W3C WAI: Understanding SC 1.3.1 Info and Relationships (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/)

## Reading, attention and understanding

### Dyslexia and reading difficulties (`dyslexia`)

People who find decoding and tracking written words slow or tiring. Dense, cramped, justified or very long lines of text make the web harder, and so does hunting for key points.

*How many:* around 10% of the UK population, about 4% severely, according to the British Dyslexia Association (bdadyslexia.org.uk)

**What gets in the way:**
- Tight line, letter and word spacing makes words crowd together
- Long lines make it hard to find the start of the next line
- Justified text leaves uneven gaps ('rivers') between words
- Italic, underlined or ALL CAPS body text is harder to recognise
- Strong glare from pure white backgrounds with pure black text can be tiring for some readers
- Long unbroken paragraphs with no headings or lists

**What helps:**
- Increase line height to 1.5, paragraph spacing to 2 times the font size, letter spacing to 0.12 em and word spacing to 0.16 em (the WCAG 1.4.12 values), so words and lines are easier to tell apart. Evidence: moderate.
- Left-align body text instead of justifying it, and remove italics, underlines on non-link text and forced capitals from paragraphs, using bold for emphasis instead, as the BDA style guide recommends. Evidence: moderate.
- Limit the width of text blocks to about 70 characters so the eye can find the next line easily (WCAG 1.4.8 suggests no more than 80; the BDA suggests 60 to 70). Evidence: moderate.
- Switch body text to a plain, widely available sans-serif font (Verdana, Arial, Tahoma or similar) at a comfortable size, keeping the site's icon fonts untouched. *(optional)* Evidence: moderate.
- Offer a cream / off-white background with dark grey text instead of pure white and pure black. The BDA recommends this, and many readers prefer it, but research on coloured backgrounds and overlays improving reading is weak, so Otto offers it and lets the visitor choose. *(optional)* Evidence: weak.
- Offer a 'dyslexia font' (such as OpenDyslexic) only if the visitor asks for one. Studies (for example Wery and Diliberto 2017 on OpenDyslexic, Kuster et al. 2018 on Dyslexie) found no reading speed or accuracy benefit over ordinary clear sans-serif fonts, though some people simply prefer them. *(optional)* Evidence: weak.
- Otto offers to read the current section aloud, and to summarise long passages into a few short points before reading them. Evidence: moderate.

**How Otto speaks:**
- Offer to read a section aloud, naming which section ("Shall I read the 'Delivery' section to you?")
- Give the main point first, then details, in short sentences
- When pointing at text, say the heading name so the visitor can find it again
- Spell out or repeat important words such as product names or codes if asked

**Careful:**
- Do not claim a dyslexia font will make reading easier; evidence does not support that
- Background tint is a preference; ask before applying and allow switching back
- Extra spacing and narrower text can break tight layouts (buttons, tables, nav bars); keep the spacing to body text and check nothing overlaps or is clipped
- Do not loosen fonts in code blocks or icon fonts; the selectors above avoid generic elements like span and i
- Combining with low-vision zoom profiles can make lines very short; prefer the larger font and keep the 70ch limit

*WCAG:* 1.4.12 Text Spacing, 1.4.8 Visual Presentation, 1.4.4 Resize Text, 3.1.5 Reading Level, 2.4.6 Headings and Labels

*Sources:* [British Dyslexia Association: Dyslexia friendly style guide](https://www.bdadyslexia.org.uk/advice/employers/creating-a-dyslexia-friendly-workplace/dyslexia-friendly-style-guide); [W3C WAI: Understanding SC 1.4.12 Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html); [W3C WAI: Understanding SC 1.4.8 Visual Presentation](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html); [Wery and Diliberto (2017), The effect of a specialized dyslexia font, OpenDyslexic, on reading rate and accuracy, Annals of Dyslexia](https://doi.org/10.1007/s11881-016-0127-1)

### ADHD and attention difficulties (`adhd-attention`)

People who find it hard to keep attention on one task when a page is busy, moving or interrupting. Animations, pop-ups, autoplay and long walls of text pull focus away from what they came to do.

**What gets in the way:**
- Moving carousels, animations and autoplaying video compete for attention
- Pop-ups, chat prompts and banners interrupt a task
- Long pages with no clear next step
- Many choices and calls to action shown at once
- Time limits that add pressure

**What helps:**
- Stop CSS animations, transitions and smooth scrolling so nothing moves unless the visitor moves it. Evidence: moderate.
- Otto's spotlight ring around what he is pointing at is drawn thicker (4px, blue #0072B2) and stays until the visitor moves on, so the thing being talked about is unmistakable. A spotlight setting, not CSS on the page. *(optional)* Evidence: weak.
- Turn off the glow around Otto's speech bubble so Otto's own panel does not add movement or visual noise. *(optional)* Evidence: weak.
- Otto guides through tasks one step at a time and waits for the visitor before giving the next step, instead of listing everything at once. Evidence: moderate.
- Otto tells the visitor where a carousel or video's own pause button is and points at it; Otto does not press it for them. Evidence: moderate.
- Otto summarises long sections into two or three short points and offers more detail only on request. Evidence: moderate.

**How Otto speaks:**
- Keep replies short: one idea, then stop and check in
- State the next action clearly ("Next, press the blue 'Continue' button at the bottom")
- If the visitor wanders off-topic, gently remind them where they were in the task
- Offer a quick recap of progress ("You've done 2 of 4 steps")

**Careful:**
- CSS cannot stop JavaScript or video animations; say so rather than promising all motion is gone
- Never hide page content, adverts or notices to reduce distraction; only point the visitor to what matters
- Do not dismiss pop-ups or consent banners for the visitor; that changes what the page does
- Stopping transitions can make some menus appear instantly; this is expected and harmless

*WCAG:* 2.2.2 Pause, Stop, Hide, 2.3.3 Animation from Interactions, 2.2.4 Interruptions, 2.2.1 Timing Adjustable, 1.4.2 Audio Control

*Sources:* [W3C WAI: Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/); [W3C WAI: Understanding SC 2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html); [W3C WAI: Understanding SC 2.3.3 Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html); [WebAIM: Cognitive Disabilities](https://webaim.org/articles/cognitive/)

### Autism and sensory sensitivity (`autism-sensory`)

People who may be sensitive to bright, busy or moving pages and sudden sounds, and who benefit from predictable layouts and clear, literal wording. Unexpected changes and vague language can make a site stressful to use.

**What gets in the way:**
- Autoplaying sound or video and flashing or moving content
- Very bright, saturated or high-clutter designs
- Unexpected changes: new windows, layout shifts, content that changes on focus
- Figurative, vague or ambiguous wording and instructions
- Inconsistent navigation between pages

**What helps:**
- Stop CSS animations, transitions and smooth scrolling so the page stays still. Evidence: moderate.
- Before guiding the visitor to anything that opens a new page, window, sound or video, Otto says what will happen first. Evidence: moderate.
- Use calm, low-saturation colours and no glow in Otto's own panel. *(optional)* Evidence: weak.
- Optionally soften very bright or saturated images and video by reducing saturation a little. Text is not affected. Offer, don't apply automatically. *(optional)* Evidence: weak.
- Otto uses literal, specific wording and avoids idioms, sarcasm and vague phrases like 'soon' or 'somewhere up there'. Evidence: moderate.
- If audio or video starts by itself, Otto immediately tells the visitor where the mute or pause control is. Evidence: moderate.

**How Otto speaks:**
- Use literal, precise language; name exact buttons and positions
- Say what is about to happen before it happens, and what the visitor will see
- Keep a steady, calm tone and consistent phrasing for the same actions
- Avoid sudden exclamations or jokes that could be read literally

**Careful:**
- Sensory needs vary widely: some people want less contrast, others more; ask before applying colour changes
- Do not lower text contrast below 4.5:1 to make the page 'calmer'
- CSS cannot stop JavaScript animations or autoplaying media; point to the page's own controls
- Do not describe the visitor or assume preferences beyond what they tell Otto

*WCAG:* 1.4.2 Audio Control, 2.2.2 Pause, Stop, Hide, 2.3.3 Animation from Interactions, 3.2.1 On Focus, 3.2.2 On Input, 3.2.3 Consistent Navigation, 3.2.5 Change on Request

*Sources:* [W3C WAI: Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/); [W3C WAI: Understanding SC 3.2.5 Change on Request](https://www.w3.org/WAI/WCAG22/Understanding/change-on-request.html); [W3C WAI: Understanding SC 1.4.2 Audio Control](https://www.w3.org/WAI/WCAG22/Understanding/audio-control.html)

### Low literacy and learning disability (`low-literacy`)

People who find reading long or complex text hard, including people with a learning (intellectual) disability and people who did not get much chance to learn to read. Jargon, long sentences and forms without help are the main barriers.

**What gets in the way:**
- Long sentences, jargon, abbreviations and unexplained terms
- Icons without text labels, or text without supporting pictures
- Forms with unclear instructions and error messages
- Important information buried in long pages
- Small text and crowded layouts

**What helps:**
- Otto reads sections aloud and explains them in plain, everyday words, one short sentence at a time. Evidence: strong.
- Otto explains unusual words, abbreviations and jargon when it meets them, without being asked. Evidence: moderate.
- Make body text a bit larger with more line spacing so it is less crowded. Evidence: moderate.
- When the page uses icons without words, Otto says what each icon means when it points at it ("the little cart picture is your basket"). Evidence: moderate.
- Otto walks through forms one field at a time, saying what to type and giving an example, and explains any error message in plain words. Evidence: moderate.
- Underline links and make focus outlines thick so clickable things are easy to spot. Evidence: moderate.

**How Otto speaks:**
- Use short sentences (aim for under 15 words) and common words
- Give one instruction at a time and check it worked
- Offer to read things aloud and to say them again
- Be respectful and adult in tone; simple does not mean childish

**Careful:**
- Never be patronising; the visitor is an adult making their own choices
- When simplifying legal, medical or money text, say it is a summary and point to the full wording
- Do not fill in forms or submit them for the visitor
- Bigger text can change layouts; check nothing is cut off

*WCAG:* 3.1.5 Reading Level, 3.1.3 Unusual Words, 3.1.4 Abbreviations, 3.3.2 Labels or Instructions, 3.3.3 Error Suggestion, 2.4.6 Headings and Labels

*Sources:* [W3C WAI: Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/); [W3C WAI: Understanding SC 3.1.5 Reading Level](https://www.w3.org/WAI/WCAG22/Understanding/reading-level.html); [WebAIM: Cognitive Disabilities](https://webaim.org/articles/cognitive/)

### Memory and processing difficulties (`memory-processing`)

People who find it hard to hold several steps in mind or need more time to take information in, including some older adults, people living with dementia and people after a brain injury or stroke. Multi-step tasks, time limits and having to remember information between pages are the main barriers.

**What gets in the way:**
- Multi-step processes with no clear sense of where you are
- Time limits and sessions that expire
- Having to remember codes, passwords or details from an earlier page
- Information that disappears (hover pop-ups, auto-advancing content)
- Fast or dense explanations

**What helps:**
- Otto keeps track of the task and tells the visitor where they are ("You are on step 2 of 3: your address") and what they have done so far. Evidence: moderate.
- Otto speaks more slowly, pauses between points and offers to repeat. Evidence: moderate.
- If the page shows a timer or session warning, Otto points it out and shows where the page's own 'extend time' control is. Evidence: moderate.
- Stop CSS animations and transitions so content does not change before the visitor has read it. *(optional)* Evidence: weak.
- Underline links and draw a thick outline around the focused element and the part Otto is talking about, so the visitor can find their place again. Evidence: moderate.
- When the visitor comes back after a pause, Otto gives a short summary of what they were doing and the next step. Evidence: moderate.

**How Otto speaks:**
- Speak more slowly, with pauses between steps
- Repeat key information (names, numbers, the next step) and offer to say it again
- Summarise progress often and before each new step
- Never rush the visitor; say there is no hurry unless the page really has a time limit

**Careful:**
- Otto must not store or read back passwords or full payment details to help memory
- Otto cannot change a site's time limit; it can only point to the site's own extend control
- Do not mention dementia or brain injury unless the visitor does; respond to the need they describe
- Slower speech should be adjustable; too slow can also make following harder

*WCAG:* 2.2.1 Timing Adjustable, 2.2.6 Timeouts, 3.3.7 Redundant Entry, 3.3.8 Accessible Authentication (Minimum), 2.4.8 Location, 1.4.13 Content on Hover or Focus, 3.2.6 Consistent Help

*Sources:* [W3C WAI: Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/); [W3C WAI: Understanding SC 2.2.1 Timing Adjustable](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html); [W3C WAI: Understanding SC 3.3.7 Redundant Entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html); [W3C WAI: Older Users and Web Accessibility](https://www.w3.org/WAI/older-users/)

### Aphasia and language processing difficulties (`aphasia`)

People who find it hard to understand or produce spoken or written language, often after a stroke or brain injury, while their thinking and knowledge are otherwise intact. Long sentences, fast speech and having to type or say exact words are hard.

**What gets in the way:**
- Long, complex sentences and idioms
- Fast speech without pauses or repetition
- Forms that require typing exact words or long answers
- Text-only information with no pictures or icons
- Voice interfaces that expect fluent, precise commands

**What helps:**
- Otto speaks in short phrases with key words, slowly, with clear pauses, and repeats the key word. Evidence: moderate.
- Otto accepts typed, spoken or short single-word replies and yes/no answers, and is patient with pauses and partial words before responding. Evidence: moderate.
- Otto offers choices as short yes/no questions or two clear options instead of open questions. Evidence: moderate.
- Otto's spotlight ring around what he is pointing at is drawn thicker (4px, blue #0072B2) and stays until the visitor moves on, so the thing being talked about is unmistakable. A spotlight setting, not CSS on the page. Evidence: moderate.
- Make body text a bit larger and more spaced so written words are easier to take in. *(optional)* Evidence: moderate.
- Otto waits longer before deciding the visitor has finished speaking, so slower or paused speech is not cut off. *(optional)* Evidence: weak.

**How Otto speaks:**
- Short phrases, key words first, one idea at a time
- Speak slowly with pauses and repeat key words; offer to repeat the whole thing
- Avoid idioms, metaphors and double negatives
- Wait patiently; never finish the visitor's sentence or rush them; confirm understanding with a yes/no question

**Careful:**
- Aphasia affects language, not intelligence; keep the tone adult and respectful
- Do not guess what the visitor meant and act on it; confirm with a yes/no question first
- Speech recognition may be less accurate; always allow typing as an alternative
- Do not mention stroke or diagnosis unless the visitor does

*WCAG:* 3.1.5 Reading Level, 3.3.2 Labels or Instructions, 3.3.3 Error Suggestion, 3.1.3 Unusual Words, 2.5.3 Label in Name

*Sources:* [W3C WAI: Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/); [W3C WAI: How People with Disabilities Use the Web: Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/); [W3C WAI: Understanding SC 3.1.5 Reading Level](https://www.w3.org/WAI/WCAG22/Understanding/reading-level.html)

### Reading in a second language (`non-native-reader`)

People reading a site in a language they are still learning. Idioms, jargon, long sentences and fast speech make it hard, even when they understand the topic well.

**What gets in the way:**
- Idioms, slang, cultural references and wordplay
- Long sentences and uncommon words
- Abbreviations and unexplained acronyms
- Fast or accented speech in videos without captions
- Forms with local formats (dates, addresses, phone numbers) that are not explained

**What helps:**
- Otto offers to explain or summarise the page by voice in the visitor's preferred language, while the page itself stays as it is. Evidence: moderate.
- If the visitor prefers to stay in the site's language, Otto uses common words, short sentences and no idioms. Evidence: moderate.
- Otto explains local formats on forms, such as date order, postcode or phone number format, with an example. Evidence: moderate.
- When explaining in another language, Otto also says the exact button or label text as written on the page so the visitor can find it. Evidence: moderate.
- Optionally add a little line spacing and limit line length so text is easier to read slowly. *(optional)* Evidence: weak.

**How Otto speaks:**
- Ask which language the visitor prefers and use it for explanations
- Speak a little more slowly and clearly; avoid idioms and slang
- Quote button and label text exactly as written on the page
- Say clearly that legal, medical or payment wording is a translation or summary and the page's own text is what counts

**Careful:**
- Machine translation can be wrong; flag that important terms (prices, legal terms, medical information) should be checked on the original page
- Do not assume a language from the visitor's accent or name; ask, or use the browser language as a hint only
- Do not rewrite the page content itself; explanations are spoken by Otto
- Being a non-native reader is not a disability; do not apply other cognitive profiles unless asked

*WCAG:* 3.1.1 Language of Page, 3.1.2 Language of Parts, 3.1.3 Unusual Words, 3.1.4 Abbreviations, 3.1.5 Reading Level, 3.3.2 Labels or Instructions

*Sources:* [W3C WAI: Understanding SC 3.1.5 Reading Level](https://www.w3.org/WAI/WCAG22/Understanding/reading-level.html); [W3C WAI: Understanding SC 3.1.3 Unusual Words](https://www.w3.org/WAI/WCAG22/Understanding/unusual-words.html); [plainlanguage.gov: Federal Plain Language Guidelines](https://www.plainlanguage.gov/guidelines/)

## Motion, seizures and movement

### Photosensitive epilepsy (flashing and flicker sensitivity) (`photosensitive-epilepsy`)

People whose seizures can be triggered by flashing or flickering light, fast-changing high-contrast patterns or saturated red flashes. On the web the risk comes from flashing video, GIFs, banners, carousels and strobing effects.

*How many:* approx. 3% of people with epilepsy are photosensitive (Epilepsy Society, UK)

**What gets in the way:**
- Autoplaying video, GIFs or ads that flash or flicker
- Strobe, glitch or rapid colour-cycling effects on banners and hero sections
- High-contrast striped or checkered patterns that move or scroll
- Saturated red flashes (e.g. alerts that blink red)
- No way to pause, stop or hide moving content before it starts

**What helps:**
- Stop CSS animations and transitions on the page and Otto's panel so nothing blinks, pulses or cycles; content stays visible in its final state. Evidence: strong.
- Otto never blinks its spotlight, never flashes colours and never uses quick light changes. Its own eye-blink is kept slow and occasional (well under 3 per second) or turned off, and its glow is removed. Evidence: strong.
- Otto stops walking and gliding: it moves by appearing in the new place (or a short fade under 200ms), the spotlight ring jumps to the target instead of sliding, and the ring is a steady outline with no pulse, glow sweep or bounce. Gestures are kept small and slow. Evidence: strong.
- Before pointing at or scrolling to a video, GIF, carousel or animated ad, Otto says what it is and asks whether to go there; it never starts media itself. Evidence: moderate.
- Offer to pause autoplaying videos and reduce GIFs to a still frame where the page provides a pause control (Otto tells the visitor where that control is and spotlights it; it does not press it). *(optional)* Evidence: moderate.
- Lower the intensity of images and video slightly so any unexpected flash is less extreme. This reduces, but does not remove, risk. *(optional)* Evidence: weak.

**How Otto speaks:**
- Calm and matter-of-fact; never describe or simulate flashing.
- Say up front when an area of the page has moving or flashing media and offer to skip it.
- If the visitor says they feel unwell, stop moving immediately and offer to pause and leave the page as it is.

**Careful:**
- CSS cannot stop GIFs, canvas, WebGL or video frames from flashing; Otto must not claim a page is 'safe'. Say it has reduced motion it can control.
- Do not hide or remove page content to stop flashing; point to the page's own pause control instead.
- Never give medical advice; if someone mentions a seizure, suggest they stop using the screen and follow their own care plan or seek help.
- Ask before turning on the image-dimming filter, since it also affects people who rely on photo detail.

*WCAG:* 2.3.1 Three Flashes or Below Threshold, 2.3.2 Three Flashes, 2.2.2 Pause, Stop, Hide, 2.3.3 Animation from Interactions

*Sources:* [Understanding SC 2.3.1 Three Flashes or Below Threshold (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html); [Understanding SC 2.2.2 Pause, Stop, Hide (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html); [Epilepsy Society (UK) — photosensitive epilepsy information](https://epilepsysociety.org.uk/)

### Vestibular disorder / motion sensitivity (`vestibular-motion`)

People whose balance system is affected, or who get dizziness, nausea or headaches from on-screen movement. Parallax, zooming, sliding panels, auto-scrolling and large moving characters can all be hard.

**What gets in the way:**
- Parallax scrolling and background layers moving at different speeds
- Smooth or animated scrolling that drags the whole page
- Zoom, slide-in and spin animations triggered by scrolling or clicking
- Auto-advancing carousels and looping background video
- An animated character walking across the screen and a spotlight gliding around

**What helps:**
- Turn animations and transitions to almost zero length, make scrolling jump instead of glide, and stop fixed-background parallax. Evidence: strong.
- Otto stops walking and gliding: it moves by appearing in the new place (or a short fade under 200ms), the spotlight ring jumps to the target instead of sliding, and the ring is a steady outline with no pulse, glow sweep or bounce. Gestures are kept small and slow. When idle Otto stands still rather than swaying or bobbing. Evidence: strong.
- When Otto needs to show something off-screen it scrolls the page instantly (scrollIntoView with behavior 'auto'), and says 'I've moved the page down to the pricing table' so the jump is not a surprise. Evidence: moderate.
- Remove Otto's moving glow around speech bubbles. Evidence: moderate.
- Point out carousels, background videos and auto-scrolling areas and their pause controls so the visitor can stop them. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Describe where things are in words ('the menu at the top right') rather than relying on movement to show them.
- Warn before any page jump or large change on screen.
- Offer to stay hidden and talk only if even a still character is distracting.

**Careful:**
- Reduced motion means less non-essential motion, not no feedback: keep instant state changes (e.g. a focus ring appearing) visible.
- Setting durations near zero can make some scripts that wait for 'transitionend' behave oddly; 0.01ms (not 0) keeps those events firing.
- Respect prefers-reduced-motion automatically, but still confirm with the visitor before applying page-wide changes when the signal is absent.

*WCAG:* 2.3.3 Animation from Interactions, 2.2.2 Pause, Stop, Hide

*Sources:* [Understanding SC 2.3.3 Animation from Interactions (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html); [Vestibular Disorders Association (VeDA)](https://vestibular.org/); [Media Queries Level 5: prefers-reduced-motion (W3C)](https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion)

### Migraine and light sensitivity (`migraine`)

People who get migraines or headaches that can be set off or made worse by bright screens, glare, strong contrast, flicker, busy patterns and motion.

**What gets in the way:**
- Large areas of bright white background
- Flashing, flicker or fast animation
- Busy, high-contrast striped or patterned backgrounds
- Saturated, vivid colours and glowing effects
- Lots of moving elements competing for attention

**What helps:**
- Stop non-essential animation, transitions and smooth scrolling on the page. Evidence: strong.
- Give Otto's panel a softer, warm off-white surface with dark grey text (about 13:1 contrast) and a blue accent instead of bright white and glow. Evidence: moderate.
- Replace pure white page backgrounds with a soft off-white, keeping dark text at well over 4.5:1 contrast. *(optional)* Evidence: weak.
- Slightly lower brightness of large images and video to reduce glare. *(optional)* Evidence: weak.
- Otto stops walking and gliding: it moves by appearing in the new place (or a short fade under 200ms), the spotlight ring jumps to the target instead of sliding, and the ring is a steady outline with no pulse, glow sweep or bounce. Gestures are kept small and slow. Evidence: moderate.
- Point out the site's own dark mode or the device's dark mode / brightness setting, since these work better than anything Otto can inject. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Speak softly and at a relaxed pace; keep answers short.
- Offer to read content aloud so the visitor can look away from the screen.
- Avoid sudden sounds; do not use chimes or alert noises.

**Careful:**
- Light sensitivity is individual: some prefer dark mode, others find light text on dark harder. Ask which is more comfortable rather than assuming.
- Lowering contrast helps some people but can break 4.5:1 text contrast for others; never drop text below 4.5:1.
- Evidence for specific tints or 'migraine colours' is weak; offer them as options only.
- No medical claims; do not suggest the site can prevent migraines.

*WCAG:* 2.3.1 Three Flashes or Below Threshold, 2.2.2 Pause, Stop, Hide, 2.3.3 Animation from Interactions, 1.4.8 Visual Presentation

*Sources:* [Understanding SC 2.3.3 Animation from Interactions (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html); [Understanding SC 1.4.8 Visual Presentation (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html); [Media Queries Level 5: user preference media features (W3C)](https://www.w3.org/TR/mediaqueries-5/)

### Tremor, limited dexterity or motor impairment (`motor-dexterity`)

People who find precise pointing, clicking, dragging or holding a mouse hard, for example because of tremor, arthritis, limb difference or muscle weakness. Small, close-together controls and hover-only menus are the main problems.

**What gets in the way:**
- Tiny buttons, icons and close (x) buttons
- Links and controls packed close together, so the wrong one gets hit
- Hover-only menus that close when the pointer slips
- Drag-and-drop, sliders and gestures with no simple alternative
- Time limits that expire before a task is done

**What helps:**
- Make buttons and form controls at least 44 by 44 CSS pixels, and checkboxes/radios at least 24px, so they are easier to hit. Evidence: strong.
- Add space around links and buttons in menus and toolbars so neighbouring targets are not hit by mistake. Evidence: moderate.
- Instead of making the visitor hunt, Otto spotlights the control, scrolls it into view and says exactly where it is ('the blue Continue button, bottom right of the form'). Otto does not click it. Evidence: moderate.
- Encourage the visitor to ask Otto by voice rather than navigating menus; Otto finds the page or section and brings it into view. Evidence: moderate.
- Otto's own panel buttons (mute, close, send) use at least 44px targets with space between them, and the close control is never a small corner 'x' only. Evidence: strong.
- When a menu opens on hover or a task needs dragging, Otto explains the keyboard or click alternative the page offers, or warns if there is none. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Never rush; do not time out while the visitor is reaching for a control.
- Give location in plain landmarks (top, left, under the photo) and offer to spotlight again.
- Accept short, imprecise commands ('that one', 'next') and confirm what was meant.

**Careful:**
- Larger targets can change layout on dense pages; offer to undo if anything breaks or overlaps.
- Otto must not click, submit or drag on the visitor's behalf, even if asked; explain where the control is instead.
- Avoid assuming a specific condition; ask what is hard (clicking, dragging, typing).

*WCAG:* 2.5.8 Target Size (Minimum), 2.5.5 Target Size (Enhanced), 2.5.7 Dragging Movements, 2.5.1 Pointer Gestures, 2.5.2 Pointer Cancellation, 1.4.13 Content on Hover or Focus, 2.2.1 Timing Adjustable

*Sources:* [Understanding SC 2.5.8 Target Size (Minimum) (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html); [Understanding SC 2.5.5 Target Size (Enhanced) (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html); [WebAIM: Motor Disabilities](https://webaim.org/articles/motor/); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/)

### Keyboard-only or switch access (`keyboard-switch`)

People who move through a page with a keyboard, switch device, head pointer or other tool that steps from control to control. They need to see where focus is, reach every control in a sensible order, and skip repeated blocks.

**What gets in the way:**
- Focus outline removed or too faint to see
- Focused element hidden behind sticky headers, cookie banners or a floating character
- No skip link, so every page means tabbing through the whole menu
- Controls that only work with a mouse, or focus that gets trapped in a widget
- Illogical tab order that jumps around the page

**What helps:**
- Show a thick two-colour focus ring (blue outline with a white halo) that is visible on light and dark backgrounds. Evidence: strong.
- Leave room at the top and bottom when the page scrolls to a focused element, so sticky headers and Otto do not cover it. Evidence: moderate.
- Otto steps out of the way (or shrinks to a small docked button) whenever the focused element would be under it, and its spotlight ring is drawn outside the focus ring, never over it. Evidence: strong.
- When Otto spotlights a focusable element it also moves keyboard focus there (element.focus()), so the next Tab or Enter starts from what Otto showed. If the target is not focusable, Otto says how to reach the nearest control ('press Tab twice from the search box'). Evidence: moderate.
- Otto tells the visitor if the page has a skip link or landmarks and how to use them, and can jump focus to the main content. Evidence: moderate.
- Otto's own panel is reachable with Tab, has a visible focus ring, closes with Escape and never traps focus. Evidence: strong.

**How Otto speaks:**
- Name the key to press ('press Enter', 'Tab three times') rather than 'click'.
- After moving focus, say what now has focus.
- Keep instructions to one step at a time for switch users, who may move slowly.

**Careful:**
- Moving focus is allowed, but never activate the element; Enter is the visitor's choice.
- Do not move focus while the visitor is typing in a field; ask first.
- Do not change tab order or add tabindex to page content; that can make things worse.
- The white halo may clash on some designs; keep the 3px blue outline as the minimum.

*WCAG:* 2.1.1 Keyboard, 2.1.2 No Keyboard Trap, 2.4.1 Bypass Blocks, 2.4.3 Focus Order, 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured (Minimum), 2.4.12 Focus Not Obscured (Enhanced), 2.4.13 Focus Appearance

*Sources:* [Understanding SC 2.4.11 Focus Not Obscured (Minimum) (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html); [Understanding SC 2.4.13 Focus Appearance (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html); [Understanding SC 2.4.7 Focus Visible (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html); [WebAIM: Keyboard Accessibility](https://webaim.org/techniques/keyboard/)

### Fatigue, chronic illness or limited energy (`fatigue-low-energy`)

People with limited physical or mental energy, for example from chronic illness, pain or treatment side effects. Long pages, many steps, repeated typing and time limits use up energy quickly.

**What gets in the way:**
- Long, multi-step journeys to reach one piece of information
- Having to type the same details more than once
- Session time-outs that lose progress
- Dense pages that must be read in full to find the key point
- Hard log-ins and puzzles

**What helps:**
- Otto gives the short answer first (one or two sentences), then offers more detail only if asked. Evidence: moderate.
- Otto takes the visitor straight to the section or page they need and says how many steps are left ('two more fields, then Submit'). Evidence: moderate.
- Otto points out time-outs and any 'extend time' option, and suggests what to have ready before starting a form. Evidence: moderate.
- Otto remembers where the visitor got to in this visit and can pick up from there after a break. *(optional)* Evidence: weak.
- Reduce non-essential motion, which some people with fatigue find draining. *(optional)* Evidence: weak.

**How Otto speaks:**
- Short sentences, one idea at a time, no filler.
- Offer breaks and never pressure ('take your time, I'll wait').
- Ask before reading long passages aloud and offer a summary instead.

**Careful:**
- Summaries must not drop important details such as prices, deadlines or legal terms; mention that the full text exists.
- Do not fill in or submit forms for the visitor; Otto can tell them what each field needs.
- Avoid assumptions about the visitor's condition; ask what would help most.

*WCAG:* 2.2.1 Timing Adjustable, 2.2.6 Timeouts, 2.4.5 Multiple Ways, 3.3.7 Redundant Entry, 3.3.8 Accessible Authentication (Minimum), 3.2.6 Consistent Help

*Sources:* [Understanding SC 2.2.1 Timing Adjustable (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html); [Understanding SC 3.3.7 Redundant Entry (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html); [W3C WAI: Making Content Usable for People with Cognitive and Learning Disabilities](https://www.w3.org/TR/coga-usable/)

## Hearing, speech and other needs

### Deaf (no or very little hearing) (`deaf`)

People who hear little or nothing, including Deaf sign-language users for whom written English may be a second language. Sound-only content and audio cues are unusable, so everything Otto says must also appear as text.

*How many:* WHO estimates over 430 million people worldwide have disabling hearing loss (WHO fact sheet); figure covers all degrees, not only deaf people

**What gets in the way:**
- Spoken answers with no matching text transcript
- Sound-only cues (chirps, beeps) that signal Otto is listening, thinking or done
- Voice-only input with no visible way to type
- Videos and audio on the host page without captions or transcripts
- Dense, idiom-heavy written text for people whose first language is a sign language

**What helps:**
- Switch Otto to text conversation: keep the panel open with the typing box focused and stop requiring the microphone, so the visitor can ask everything by typing. *(switched on automatically)* Evidence: strong.
- Show every word Otto speaks as text in the panel, in step with the speech, and keep the full transcript visible and scrollable. *(switched on automatically)* Evidence: strong.
- Replace Otto's chirps and sound cues with visible status (a text label such as 'Listening', 'Thinking', 'Done' plus a non-colour icon), so no state is signalled by sound alone. *(switched on automatically)* Evidence: strong.
- Offer to turn Otto's spoken voice off entirely while keeping text answers, so audio does not play to a room the visitor cannot monitor. *(optional)* Evidence: moderate.
- Write answers in short, plain sentences with common words, one idea per sentence, avoiding idioms and wordplay; helps people reading in a second language such as after a sign language. Evidence: moderate.
- Make Otto's visual status label clear and readable: larger text, strong contrast and an icon, so it works as a reliable replacement for sound cues. Evidence: moderate.
- When the host page has video or audio, tell the visitor in text whether captions or a transcript are available and point to the captions control; Otto cannot add captions the site does not provide. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Reply in text first; treat speech as an extra, not the main channel
- Keep sentences short and literal; avoid idioms, sarcasm and puns
- Never say 'listen to this' or refer to sounds; describe things visually
- Do not ask the visitor to speak; invite them to type

**Careful:**
- There is no browser setting that reveals hearing loss; only adapt when the visitor asks or chooses text mode
- Use respectful terms: many sign-language users identify as culturally Deaf (capital D); do not frame this as something to fix
- Plain wording must not become patronising or remove important detail
- Otto cannot caption the site's own videos; say so honestly instead of implying it can
- Some deaf visitors speak clearly and may still want to use voice input; keep the microphone available, not removed

*WCAG:* 1.2.1 Audio-only and Video-only (Prerecorded), 1.2.2 Captions (Prerecorded), 1.2.4 Captions (Live), 1.3.3 Sensory Characteristics, 1.4.2 Audio Control, 4.1.3 Status Messages, 3.1.5 Reading Level

*Sources:* [WebAIM: Auditory Disabilities](https://webaim.org/articles/auditory/); [W3C WAI: Understanding SC 1.2.2 Captions (Prerecorded)](https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded.html); [WHO fact sheet: Deafness and hearing loss](https://www.who.int/news-room/fact-sheets/detail/deafness-and-hearing-loss); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/)

### Hard of hearing (`hard-of-hearing`)

People with some hearing, often using hearing aids or cochlear implants, who may catch some speech but miss words, especially with background sound or fast talking.

*How many:* WHO estimates over 1.5 billion people live with some degree of hearing loss (WHO fact sheet)

**What gets in the way:**
- Fast or quiet speech, or speech mixed with background music
- Audio that autoplays with no way to pause or lower it
- Answers given only by voice, so missed words cannot be re-read
- High-pitched or short sound cues that are hard to hear
- Videos without captions

**What helps:**
- Turn on live captions: show Otto's words as text while he speaks, so missed words can be read. *(switched on automatically)* Evidence: strong.
- Speak more slowly with short pauses between sentences and clear endings; do not shout or exaggerate. Evidence: moderate.
- Raise Otto's output volume where the browser allows, and offer a volume control in the panel. *(optional)* Evidence: moderate.
- Pause or lower background sound Otto controls (ambient chirps, music) while speaking; tell the visitor where the host page's own audio controls are. *(switched on automatically)* Evidence: strong.
- Make Otto's sound cues optional and always pair them with a visual status, so nothing depends on hearing a chirp. *(switched on automatically)* Evidence: strong.
- Offer to repeat or rephrase the last answer, and keep it on screen to re-read. *(switched on automatically)* Evidence: moderate.
- Make the transcript text in Otto's panel larger and higher contrast so captions are easy to follow. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Speak at a calm, slightly slower pace with short sentences
- Put the key answer first so it is easy to catch
- Offer to repeat or type out anything without being asked twice
- Avoid talking over page audio; wait until it is quiet or paused

**Careful:**
- Louder is not always clearer: raising volume can distort sound in hearing aids; let the visitor choose
- Do not autoplay audio to test volume
- Do not exaggerate lip-reading style speech or talk down
- Otto cannot change the host page's own audio or add captions to its videos

*WCAG:* 1.2.2 Captions (Prerecorded), 1.2.4 Captions (Live), 1.4.2 Audio Control, 1.4.7 Low or No Background Audio, 1.3.3 Sensory Characteristics

*Sources:* [WHO fact sheet: Deafness and hearing loss](https://www.who.int/news-room/fact-sheets/detail/deafness-and-hearing-loss); [W3C WAI: Understanding SC 1.4.2 Audio Control](https://www.w3.org/WAI/WCAG22/Understanding/audio-control.html); [WebAIM: Auditory Disabilities](https://webaim.org/articles/auditory/); [NIDCD: Quick Statistics About Hearing](https://www.nidcd.nih.gov/health/statistics/quick-statistics-hearing)

### Speech difficulties (stammering, dysarthria, non-verbal) (`speech-difficulties`)

People whose speech is slow, repeated, interrupted or hard for speech recognition to understand, or who do not speak at all. Voice assistants often time out, cut them off or mishear them.

*How many:* Stammering: about 1 in 100 adults (STAMMA); other speech conditions: null

**What gets in the way:**
- Voice input that stops listening during a pause or block
- Speech recognition that mishears atypical speech
- Voice-only interfaces with no typing option
- Time limits that rush the response
- Assistants that interrupt or guess the end of a sentence

**What helps:**
- Make typing an equal first option: show the text box prominently and keep it focused, so the visitor never has to speak. *(switched on automatically)* Evidence: strong.
- Lengthen the end-of-speech timeout considerably so pauses, blocks and repetitions do not end the turn; let the visitor end it with a button or by typing. *(switched on automatically)* Evidence: moderate.
- Never interrupt or start answering while the visitor may still be speaking; never finish their sentence for them. *(switched on automatically)* Evidence: moderate.
- Show what Otto heard as text and let the visitor correct it before Otto acts on a misheard request. Evidence: moderate.
- Offer a hold-to-talk or tap-to-start/tap-to-stop microphone mode so the visitor controls when speech starts and ends. *(optional)* *(switched on automatically)* Evidence: moderate.
- Make the typing box and send button larger and easier to target. *(optional)* Evidence: moderate.

**How Otto speaks:**
- Wait patiently; silence is fine and is not the end of the turn
- Never finish the visitor's sentence or guess ahead
- If unsure what was said, show the text heard and ask to confirm, rather than asking them to repeat aloud
- Do not comment on how the visitor speaks

**Careful:**
- Do not advise 'slow down' or 'take a breath'; that is unhelpful and can feel patronising
- Longer timeouts make Otto seem slower for others; apply only when chosen
- Speech difficulty does not imply any cognitive difference; keep normal language level
- Do not store or analyse voice characteristics

*WCAG:* 2.2.1 Timing Adjustable, 2.1.1 Keyboard, 2.5.8 Target Size (Minimum), 3.3.1 Error Identification

*Sources:* [STAMMA (British Stammering Association)](https://stamma.org/); [NHS: Stammering](https://www.nhs.uk/conditions/stammering/); [W3C WAI: Understanding SC 2.2.1 Timing Adjustable](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/)

### Older adults (comfort preferences) (`older-adults`)

Many older people prefer larger text, stronger contrast, slower speech and fewer steps, often because of gradual changes in vision, hearing, dexterity or memory. Needs vary widely; treat these as preferences, not assumptions.

**What gets in the way:**
- Small, low-contrast text
- Small click targets and gestures that need precision
- Fast speech and answers with many steps at once
- Unclear icon-only buttons and jargon
- Content that moves or times out

**What helps:**
- Increase base text size and line spacing on the page and in Otto's panel so reading is less tiring. Evidence: strong.
- Use darker text and clearer borders in Otto's panel for higher contrast. Evidence: strong.
- Enlarge buttons and links in Otto's panel to at least 44 by 44 pixels with space between them. Evidence: moderate.
- Speak at a slightly slower pace with pauses between steps. Evidence: moderate.
- Give instructions one step at a time and wait for 'next' before continuing; point at the exact control on the page. Evidence: moderate.
- Keep Otto's words visible as text so they can be re-read. *(switched on automatically)* Evidence: strong.
- Use the words shown on the page's buttons and plain terms instead of jargon or icon names. Evidence: moderate.

**How Otto speaks:**
- Respectful, unhurried and never patronising
- One step at a time; recap at the end
- Use the exact labels visible on screen
- Offer to repeat without making it feel like a failure

**Careful:**
- Never infer age or apply this automatically; only on request
- Avoid words like 'elderly' or 'senior' unless the visitor uses them
- Larger text must not break layout; check reflow and do not hide content
- Conflicts with dark-mode or light-sensitivity profiles: ask which contrast the visitor prefers

*WCAG:* 1.4.3 Contrast (Minimum), 1.4.4 Resize Text, 1.4.12 Text Spacing, 2.5.8 Target Size (Minimum), 2.2.1 Timing Adjustable, 3.3.2 Labels or Instructions, 2.4.6 Headings and Labels

*Sources:* [W3C WAI: Web Accessibility for Older Users](https://www.w3.org/WAI/older-users/); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/)

### Deafblind / braille display user (`deafblind`)

People with combined sight and hearing loss, many of whom read with a refreshable braille display connected to a screen reader. Content must be text, well-structured and announced properly, with nothing relying on sound or sight alone.

**What gets in the way:**
- Spoken-only answers that never reach the braille display
- Visual-only status (animation, colour, pointing) and sound-only cues
- Updates that screen readers do not announce
- Long, unstructured replies that are slow to read in braille
- Controls without accessible names or keyboard access

**What helps:**
- Use text-only conversation: no voice output by default, answers written into the panel and typed input focused. Evidence: strong.
- Announce each new Otto message and status change through a polite ARIA live region so it reaches the screen reader and braille display. Evidence: strong.
- Instead of visually highlighting or pointing at things, describe them by heading, landmark and accessible name so the visitor can navigate there with screen reader commands. Evidence: moderate.
- Keep replies short with the answer first; avoid emoji, ASCII art and decorative symbols that clutter braille. Evidence: moderate.
- Keep all Otto controls keyboard-operable with a clearly visible focus outline, and return focus to the input after each reply. Evidence: strong.

**How Otto speaks:**
- Text first; no reliance on speech, sound cues or visuals
- Lead with the answer; keep messages brief so they fit braille lines
- Refer to page elements by heading or button name, never by colour or position
- Give the visitor time; do not time out the conversation

**Careful:**
- Screen reader presence cannot be reliably detected and must not be sniffed; adapt on request
- Do not move focus unexpectedly or flood the live region with frequent updates
- Visual highlighting is fine to keep for sighted helpers but must not be the only output
- Needs vary widely: some deafblind people have usable vision or hearing; ask what works

*WCAG:* 1.3.1 Info and Relationships, 1.3.3 Sensory Characteristics, 2.1.1 Keyboard, 2.4.7 Focus Visible, 4.1.2 Name, Role, Value, 4.1.3 Status Messages, 2.2.1 Timing Adjustable

*Sources:* [Sense (UK deafblind charity)](https://www.sense.org.uk/); [W3C WAI: Understanding SC 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/)

### Temporary or situational needs (`situational`)

Anyone whose abilities are limited for a while or by their surroundings: a broken arm, holding a baby, a noisy street, a quiet library, or sun glare on a phone. Microsoft Inclusive Design calls these temporary and situational disabilities.

**What gets in the way:**
- Voice output that cannot be used in a quiet place, or heard in a noisy one
- Voice input that fails in noise
- Low-contrast screens that wash out in bright light
- Small targets and two-handed gestures when only one hand is free
- Fine pointer actions on a moving phone

**What helps:**
- In quiet places: switch to text in and text out, mute voice and sound cues, keep captions on. Evidence: strong.
- In noisy places: keep captions on, offer typing instead of the microphone, and show what Otto heard so mistakes can be fixed. Evidence: moderate.
- For bright light: raise Otto's panel to maximum contrast (black on white) and thicker borders so it stays readable in glare. *(optional)* Evidence: moderate.
- For one-handed or temporary injury use: larger targets in Otto's panel and voice as the primary way to interact. *(optional)* Evidence: moderate.
- For a broken arm or busy hands: favour voice input and spoken answers, and let Otto scroll to or point at sections so fewer taps are needed (never clicking for the visitor). *(optional)* Evidence: moderate.
- Treat these settings as temporary: offer to switch back when the visitor says the situation has changed, and do not persist them longer than the visit unless asked. *(optional)* Evidence: weak.

**How Otto speaks:**
- Ask briefly which mode fits now (quiet, noisy, one-handed, bright light) instead of guessing
- In quiet mode, never play sound, even for confirmations
- Keep answers short; the visitor may be on the move

**Careful:**
- Never turn on the microphone or play audio without the visitor's action
- Do not assume a permanent disability; these needs change minute to minute
- Sunlight mode may clash with dark-mode or light-sensitivity preferences; offer, don't force
- Background noise detection should not record or upload ambient audio beyond what the visitor started

*WCAG:* 1.4.2 Audio Control, 1.2.4 Captions (Live), 1.4.3 Contrast (Minimum), 1.4.6 Contrast (Enhanced), 2.5.1 Pointer Gestures, 2.5.8 Target Size (Minimum)

*Sources:* [Microsoft Inclusive Design](https://inclusive.microsoft.design/); [W3C WAI: Diverse Abilities and Barriers](https://www.w3.org/WAI/people-use-web/abilities-barriers/); [WebAIM: Motor Disabilities](https://webaim.org/articles/motor/)
