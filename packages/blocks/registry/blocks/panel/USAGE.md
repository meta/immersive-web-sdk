```ts
import { createPanel } from './blocks/panel/panel.js';

const ui = await createPanel(world, {
  title: 'Petal & Stem', subtitle: 'Pick flowers at the stands, pay here.',
  at: [-0.6, 1.1, -1.0],         // metres, beside and below the view; turns to face the player start (or faceTowards)
  width: 0.72,                   // metres (default 0.72); height follows the content
  rows: [
    { stat: 'total', label: 'Total', value: '$0.00' },
    { bar: 'budget', label: 'Budget used', value: 0.3 },
    { chart: 'cats', unit: '$', items: [{ label: 'Food', color: '#f59e0b' }, { label: 'Rent' }] },
    { buttons: [{ id: 'rose', label: 'Rose $3.50' }, { id: 'tulip', label: 'Tulip', variant: 'secondary' }], columns: 3 },
    { slider: 'mix', label: 'Crossfade A - B', min: 0, max: 1, value: 0.5, steps: 10 },
    { list: 'recent', max: 4 },
    { text: 'status', value: 'Your bouquet is empty.', size: 'sm' },
  ],
});
ui.on('rose', () => { ui.set('total', '$3.50'); ui.select(['rose', 'tulip'], 'rose'); });
ui.onChange('mix', (v) => setCrossfade(v));  ui.setSlider('mix', 0.2);
ui.setBar('budget', 0.8, '#ef4444');  ui.setChart('cats', [120, 450]);  ui.setList('recent', ['Rose $3.50']);
ui.show('tulip', false);  ui.setEnabled('rose', false);  ui.dispose();
```

- One call replaces a `.uikitml` file, its asset registration, the scene node and the click wiring. Buttons work by
  controller ray, hand pinch and fingertip poke, and play a click.
- Text is made font-safe (the panel font has printable ASCII only: dashes, curly quotes and check marks are mapped).
- Rows: `text`, `stat`, `buttons` (grid with `columns`), `bar` (0..1), `chart` (one bar per item, auto-scaled),
  `slider` (clickable steps + - / + buttons; use it for volume, crossfade, size: never hand-build a drag knob), `list` (fixed number of lines), `gap` (metres). Ids must be unique per panel.
- Keep panels 1-1.5 m from the player and 0.5-0.8 m wide; use two panels instead of one tall one.
- Keep panels out of the view of the scene: beside the player and below eye level, never between the player and what
  they look at. Without `at` a panel goes beside the start view, out of a level forward view: 65 degrees to the left,
  0.45 m below the eyes, 1.2 m away, square to the eyes, so the player turns to read it and a level view shows at most
  a corner of it (0% of a 90 degree view, under 1% of 96; v95's 30 degree spot covered 15%). An unparented panel
  whose `at` lands in the middle of the view when it first appears (within ~20 degrees of straight ahead and ~12 of
  eye level, closer than 2.5 m), and a `follow` panel whose `at` is anywhere in a level forward view (more than 1% of
  a 96 degree view), moves there about a second after it appears, with a console note, unless every spot aside is
  taken by other panels or things to use; `place: 'exact'` keeps the spot (a sign or screen that must sit there, like
  a cockpit screen below the window). Muse round 2: centred instruction and order panels hid the fireplace, hay bales,
  lanterns and pots; on v95 the follow panel "covers the left edge of most look-around and angle frames".
- Panels are opaque near-black with light text, and draw after fx particles (render order 8), so smoke and steam never
  veil their text; scenery in front still hides them.
- Place relative to the player with `placeInFront(ui.object, headObject)`.
- Free-standing panels turn to face the player when seen from more than ~35 degrees off (`turn: false` for a fixed
  sign).
- Room-scale apps (escape rooms, gardens, shops the player walks around): give the main status panel `follow: true`
  so it glides back in front of the player when they walk more than 2.2 m away; feedback is useless on a panel they left behind.
  It parks beside them out of the forward view (the spot above, on the panel's side), and while the player rides
  something (cart, car, crane, coaster) it docks low beside them, dashboard style, so it never covers the view. Tell
  the player where it is ("your score is on the panel to your left"). Do not move panels to the head every frame yourself.
- `frameCoverage(corners, eye, forward, fov)` and `panelCorners(ui.object)` measure how much of a level view a panel
  covers (tests, tours).
- `createPanel` is async: await it in your system's `init()` (or `.then`) before calling `on`/`set`.
