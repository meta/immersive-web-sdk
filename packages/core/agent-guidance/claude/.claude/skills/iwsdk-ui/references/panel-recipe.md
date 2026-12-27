# A world-space panel, end to end

A score panel with a status line and a button, placed beside the play area and readable at its distance. Four
pieces, each with a stable identity: the UIKitML file, its asset id, the scene node id, the element ids.

## 1. `public/ui/hud.uikitml`

```html
<style>
  .root {
    flex-direction: column;
    width: 360px;
    padding: 20px;
    gap: 12px;
  }
  .title {
    color: #1c1d20;
    font-size: 36px;
    font-weight: 700;
  }
  .title:dark {
    color: #fafaf7;
  }
  .line {
    color: #3a3b40;
    font-size: 28px;
  }
  .line:dark {
    color: #dddfe3;
  }
  .button {
    height: 64px;
  }
  .button-label {
    font-size: 28px;
  }
</style>
<Panel class="root">
  <div class="title" id="score">Score 0</div>
  <div class="line" id="status">Press Start</div>
  <Button id="start-button" class="button">
    <ButtonLabel class="button-label">Start</ButtonLabel>
  </Button>
</Panel>
```

## 2. Register it in `src/assets.ts`

```ts
'hud-panel': {
  url: `${import.meta.env.BASE_URL}ui/hud.uikitml`,
  type: AssetType.UIKitML,
  name: 'Hud Panel',
},
```

## 3. Place it in `public/scenes/main.iwsdk.scene.json`

Above and left of the play area, ~17° off centre (it holds the score, the main readout), 1.3 m away, turned to face
the player (head at `[0, 1.6, 0]` looking down -Z). A UIKit px is 1 cm at scale 1, so scale 0.13 at 1.3 m makes
28 px text 3.6 cm tall (1.6° of view). A panel of controls only (no score or timer) goes further out, 25-35° off
centre on the side of the hand that does not act.

```json
{
  "id": "hud-panel",
  "name": "Hud Panel",
  "content": { "type": "asset", "asset": "hud-panel" },
  "transform": { "position": [-0.35, 1.75, -1.25], "rotationDeg": [7, 16, 0], "scale": 0.13 },
  "components": { "RayInteractable": {}, "PokeInteractable": {} }
}
```

`RayInteractable` + `PokeInteractable` on the node make its buttons work with controller rays and hand pokes.

## 4. Wire it in a system (`src/hud.ts`, registered in `src/index.ts`)

```ts
import { createSystem, UIKitMLAsset } from '@iwsdk/core';

export class HudSystem extends createSystem({}) {
  private score?: ReturnType<UIKitMLAsset['requireElementById']>;

  init(): void {
    const panel = this.world.requireSceneObject<UIKitMLAsset>('hud-panel');
    this.score = panel.requireElementById('score');
    const start = panel.requireElementById('start-button');
    const onStart = () => {
      panel.requireElementById('status').setProperties({ text: 'Go!' });
      // start the round: set your game-state component here
    };
    start.addEventListener('click', onStart);
    this.cleanupFuncs.push(() => start.removeEventListener('click', onStart));
  }

  /** Call when the score changes (not every frame). */
  showScore(value: number): void {
    this.score?.setProperties({ text: `Score ${value}` });
  }
}
```

Verify: `npx @iwsdk/cli ui placement` (no warnings), `npx @iwsdk/cli ui inspect --input-json '{"panel":"hud-panel"}'`, then in
XR `npx @iwsdk/cli xr press-ui --input-json '{"panel":"hud-panel","selector":"#start-button"}'` and
`npx @iwsdk/cli clock advance 1s --until "input last done"`.

## Placement rule

- **Size:** scale ≈ 0.1 × distance (m); body text ≥ 28 px, headings ≥ 36 px; text at least 1.4° tall.
- **Distance:** 0.8-2 m for panels a person reads or presses; never closer than 0.5 m.
- **Where:** off the interaction axis, on the side of the hand that does not act, 25-35° off centre, angled to face
  the player, y 1.0-1.6. Never over the play area (pins, pads, drawing space, targets) or between the player and what
  they aim at.
- **Front view:** inside about ±45° left/right and ±40° up/down of straight ahead from the XR start pose.
- **Main readout (score / time):** at least 1.5° tall (≥ 32 px) and within 20° of straight ahead: 15-20° off centre,
  just above or beside the play area, not 25-35° off to the side.
- **Fit:** labels and rows fit their boxes and the panel (no clipped "Resume", no swatch row past the edge): give
  containers room or no fixed width/height, shorten labels, or let rows wrap (`flex-wrap: wrap`).

## UIKitML style properties

Write them kebab-case in CSS (`flex-grow: 1`, `background-color: #222`) or as attributes. Numbers are px (1 px = 1 cm
at scale 1); percentages work for sizes.

- Layout: `display` (`flex` | `none`), `flex-direction`, `flex-wrap`, `flex-grow`, `flex-shrink`, `flex-basis`,
  `justify-content`, `align-items`, `align-self`, `align-content`, `gap`, `gap-row`, `gap-column`,
  `position-type` (`relative` | `absolute`), `position-top`, `position-left`, `position-right`, `position-bottom`,
  `inset`, `z-index`, `overflow`, `aspect-ratio`.
- Size and spacing: `width`, `height`, `min-width`, `min-height`, `max-width`, `max-height`, `padding`, `padding-x`,
  `padding-y`, `padding-top` (…`-left`, `-right`, `-bottom`), `margin`, `margin-x`, `margin-y`, `margin-top`
  (…`-left`, `-right`, `-bottom`).
- Look: `background-color`, `opacity`, `border-width`, `border-color`, `border-radius`, `border-top-left-radius`
  (and the other corners), `border-bend`, `visibility`.
- Text: `color`, `font-size`, `font-weight`, `font-family`, `line-height`, `letter-spacing`, `text-align`,
  `vertical-align`, `white-space`, `word-break`.
- Transform: `transform-translate-x` (`-y`, `-z`), `transform-rotate-x` (`-y`, `-z`), `transform-scale`,
  `transform-scale-x` (`-y`, `-z`), `transform-origin-x` (`-y`).
- Conditionals: `.name:hover`, `.name:active`, `.name:focus`, `.name:dark`.

Not supported (the panel fails to load with `Unknown property`): the CSS shorthands `flex` (use `flex-grow`),
`background` (use `background-color`), `border` (use `border-width` + `border-color`), `font`, `transform`,
`position`/`top`/`left` (use `position-type` + `position-top`/`position-left`), `box-shadow`, `text-shadow`,
`transition`, `animation`, `grid-*`.

UIKit spells some values differently: there is no `white-space: nowrap` (keep a label on one line with
`word-break: keep-all`), no `overflow: auto` (use `scroll`) and no `display: block` (use `flex`). A refused value
names the property and its allowed values.
