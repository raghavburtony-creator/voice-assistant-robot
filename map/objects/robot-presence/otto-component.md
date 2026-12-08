---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/Otto.tsx
description: Session lifecycle; OttoStage, OttoDock
---

# Otto component

`Otto.tsx`: the one component that is Otto. It owns the voice session, the dock and robot, the voice panel, "Hey Otto" and the keyboard shortcut. `OttoStage` and `OttoDock` are its body parts.

## Why this shape

A host puts one `<Otto>` near the top of the app and everything else (stage, gestures, events, guide) is optional and defaults to its own. Otto is the single place that joins the hooks, so the pieces stay separate files and none imports the host.

## Shape

- Props and the usage comment: [`web/src/otto/Otto.tsx:1-16`](../../../web/src/otto/Otto.tsx); `OttoInner`: [`web/src/otto/Otto.tsx:90`](../../../web/src/otto/Otto.tsx).
- Own stage when none is given: [`web/src/otto/Otto.tsx:96`](../../../web/src/otto/Otto.tsx); session: [`web/src/otto/Otto.tsx:127`](../../../web/src/otto/Otto.tsx).
- Gesture triggers and cues follow session status: [`web/src/otto/Otto.tsx:131`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:133`](../../../web/src/otto/Otto.tsx).
- Avatar events become Otto events: [`web/src/otto/Otto.tsx:126`](../../../web/src/otto/Otto.tsx).
- Wake word and `Alt+<hotkey>`: [`web/src/otto/Otto.tsx:279`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:294`](../../../web/src/otto/Otto.tsx).
- Renders the dock and the panel: [`web/src/otto/Otto.tsx:322`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:325`](../../../web/src/otto/Otto.tsx).
- `OttoStage` hosts the robot, idle lifecycle and awareness: [`web/src/otto/OttoStage.tsx:71`](../../../web/src/otto/OttoStage.tsx), [`web/src/otto/OttoStage.tsx:86`](../../../web/src/otto/OttoStage.tsx), [`web/src/otto/OttoStage.tsx:111`](../../../web/src/otto/OttoStage.tsx); `OttoDock` maps status to pose and face: [`web/src/otto/OttoDock.tsx:36`](../../../web/src/otto/OttoDock.tsx), [`web/src/otto/OttoDock.tsx:39`](../../../web/src/otto/OttoDock.tsx).

## Connected to

- **owns:** [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Voice panel](../voice-client/voice-panel.md); [Idle lifecycle](../robot-presence/idle-lifecycle.md); [Movement stage](../robot-presence/movement-stage.md)
- **owned-by:** [React package](../packages-host/react-package.md) and [Element package](../packages-host/element-package.md) (wrap it); [Demo host app](../packages-host/demo-app.md) (mounts it)
- **joins:** [Awareness event bus and reactions](../awareness-perception/awareness-events.md); [Guide](../guidance/guide.md); [Robot renderer](../robot-presence/robot-renderer.md)
- **looks-like-but-is-not:** [Element package](../packages-host/element-package.md) (`<otto-mascot>`) is the custom element; this is the app's React component.

## If you change this

- **Hits:** [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Voice panel](../voice-client/voice-panel.md); [Idle lifecycle](../robot-presence/idle-lifecycle.md); [Movement stage](../robot-presence/movement-stage.md); [Task runner](../guidance/task-runner.md); [Demo host app](../packages-host/demo-app.md)
- **Does not hit:** [Voice route](../session-wire/voice-route.md)

## Surfaces

| Surface | Role |
|---|---|
| Host `App.tsx` | mounts, passes `onAction`, events, guide |
| Visitor | uses dock, panel, hotkey, wake word |

## See

- Source: [`web/src/otto/Otto.tsx`](../../../web/src/otto/Otto.tsx)
- [`README.md`](../../../README.md)
