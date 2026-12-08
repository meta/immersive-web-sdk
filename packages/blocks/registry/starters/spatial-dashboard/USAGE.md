Turns a fresh VR scaffold into a spatial work dashboard: a desk with six cards you point at, pinch or poke (gaze + pinch when gaze tracking is enabled) (tasks, calendar, notes, inbox, focus, progress) that glow with hover and pinch strength and pin on select, a distance-grabbable focus widget (translate only) that flies back to its dock on release, a widget panel that recolors or resets it (GrabSystem.forceRelease), a ScreenSpace welcome panel with Enter/Exit XR and a counter button with its own chime, and a desk assistant you can poke or ray-press that turns to face you and chimes (positional AudioSource). Every mesh is procedural (src/scene-assets/dashboard.scene-asset.ts); content lives in `src/content.ts`, behavior in `src/app.ts`, `src/assistant.ts` and `src/panels.ts`.

# Level brief: spatial-dashboard

Player stands at the origin facing -Z (locomotion on, worker mode). The desk is the anchor: a
`work-desk` node 1 m ahead with its top at 0.74 m. Everything else is placed around it:

- Cards: six nodes with `RayInteractable` (no PokeInteractable, no Grabbable: the card system
  excludes those) in a 2 x 3 arc 1.6 m ahead at 1.34 and 1.66 m, each yawed to face the player.
  They are gaze targets: keep them at least 0.3 m apart and away from panels.
- `focus-widget`: `DistanceGrabbable { movementMode: MoveAtSource, translate only }` +
  `RayInteractable` resting on the dock at the right of the desk. Its node position is the dock
  it flies back to.
- `assistant`: `Assistant` + `PokeInteractable` + `RayInteractable` + `AudioSource` (positional
  chime) on the front of the desk within arm's reach (about 0.9 m from the player).
- `welcome-panel` (`ScreenSpace` + Ray + Poke + `AudioSource` for its counter button) and
  `widget-panel` (Ray + Poke): at arm's reach to the left and right, angled toward the player and
  clear of the lines from the eyes to the cards, the widget and the assistant.

The level root authors the DomeGradient and IBLGradient. Nothing here needs physics.

Panels the user arranges (dashboards, control centres): give each panel node the focus widget's
`DistanceGrabbable { movementMode: MoveAtSource, translate only }` without the fly-back-to-dock step,
remember the authored positions, and add a "Reset layout" button that restores them. Keep the buttons
on the panel (Ray + Poke) working while it is grabbable. Panels that cannot move or reset read as
missing a feature (playtests v16-v17, smart-home dashboard).
