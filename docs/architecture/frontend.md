> **Section:** A2 · **Scope:** The browser-side Otto kit, its package surfaces, user interface adapters and robot presentation.
> **Responsibilities and boundaries:** The web kit separates core rules/data from shell adapters/React. Application composition is outside the kit; the dependency direction is enforced by the existing layer test.
> **Relationships and contracts:** The browser consumes the server-owned WebSocket protocol, validates server messages and re-checks actions before passing them to the host callback.
> **Status:** Core/shell and package rules are implemented in source; the optional direct-to-Gemini package adapter is Experimental under D-33.
> **Decisions:** D-06, D-07, D-10–D-13, D-15, D-31.
> **Implementation:** web/src/otto/; layers.test.ts; element/, react/, gemini/; web/package.json.
> **Tests:** layers.test.ts; Vitest suite; package build/dist checks.
> **Related:** A4–A6; frontend-and-packaging and architecture-boundaries decisions; UML 02/04; map/objects/voice-client/, robot-presence/, packages-host/.
# A2 Frontend architecture

## Responsibilities and layers

The browser frontend is the browser side of the reusable kit. Its directory-level map and package entry points are described in [web/CLAUDE.md](../../web/CLAUDE.md); the public behaviour and API surface remain in the root [README](../../README.md).

- **Core** owns pure rules and data that can be tested without React or browser globals.
- **Shell** owns React components and browser adapters such as WebSocket, Web Audio, storage, speech and DOM integrations. The shell may read app config where the existing layer rule permits it.
- **Application composition** owns the host app and `otto.config.ts`; the kit must not import application composition back into core, except for the explicit shell-to-config seam already covered by the layer test.

The code-enforced boundary is [web/src/otto/layers.test.ts](../../web/src/otto/layers.test.ts) and the decision is D-13. D-27 records that the server does not share this exact pure core/shell architecture.

## Robot and presentation

Otto's clay robot is a presentation layer, not a source of authority. Its WebGL 2 shader implementation is vendored and marked according to D-10; the robot itself is decorative (D-06). Reduced-motion behaviour, sound and gestures are constrained by D-07 and D-11. The authoritative user-facing description lives in the root README under Otto's robot, Gestures, Movement, Idle and sleep, and Sound.

## Package entry points

The kit publishes the custom element, React adapter and optional Gemini adapter through distinct entry points: `otto-mascot`, `otto-mascot/react` and `otto-mascot/gemini` (D-12, D-15). The direct Gemini transport in `web/src/otto/gemini/transports.ts` is not the production app voice path; see [A4](voice-session.md) and Q-01.

## Local hand control

`web/src/otto/gesture-control/` handles visitor-started local hand control. D-31 keeps it separately consented and on-device; it does not become part of the voice session or a server tool path. Implementation navigation is in [map/objects/awareness-perception/gesture-control.md](../../map/objects/awareness-perception/gesture-control.md).

## Interfaces and traceability

| Concern | Implementation | Decision / tests |
|---|---|---|
| Core/shell dependency direction | `web/src/otto/` | D-13; `layers.test.ts` |
| Public package surfaces | `web/package.json`, `web/src/otto/element/`, `react/`, `gemini/` | D-12, D-15; build:lib and dist check |
| Robot, gestures and motion | `web/src/otto/robot/`, `movement/`, `mouth.ts`, `sound.ts` | D-06, D-07, D-10, D-11, D-12 |
| Voice panel and messages | `web/src/otto/VoiceAssistant.tsx`, `messages.ts`, `useVoiceAssistant.ts` | D-02, D-18, D-23; web tests and A5 |
| Hand control | `web/src/otto/gesture-control/` | D-31; web tests |

Related implementation map: `map/objects/voice-client/`, `robot-presence/`, `packages-host/` and `awareness-perception/`.
