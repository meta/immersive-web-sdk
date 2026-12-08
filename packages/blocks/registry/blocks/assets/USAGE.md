# assets: procedural, themeable 3D assets with anchors and states

```ts
import { makeAsset, listAssets, assetInfo, getAnchor, setAssetState, setTheme, holdOptions } from './blocks/assets/index.js';
setTheme('cozyWood');                                        // palette for everything built after this
const kettle = makeAsset('kettle', { variant: 'tetsubin' }); // Group: real metres, base on y = 0, front +Z
world.createTransformEntity(kettle);                          // or scene.add(kettle)
setAssetState(kettle, 'pour', 1);                             // tilts it and shows the water stream
```

Use an asset rather than building props from primitives: assets read as the real thing from 2 m (spouts, grips, teeth,
faces), carry the standard anchors that the other blocks use, and recolour per theme. Deterministic and DOM-free, so
`makeAsset` is safe inside `src/assets.ts` factories.

## Pick an asset

- `listAssets()` lists every id. `listAssets('tools')` filters by category (tools, kitchen, shop, sports, music, vehicles,
  characters, creatures, buildings, nature, furniture, lab, space, game). `listAssets('tea')` searches ids, descriptions and tags.
- `assetInfo(id).line` gives a one-line summary: size, variants, slots, anchors and states. `assetInfo(id)` returns all fields.
- Examples: `teaBowl`, `kettle`, `chasen`, `iceCreamScoop`, `iceCreamCone`, `axe`, `drill`, `crosscutSaw`, `swab`, `puttyKnife`,
  `glueBottle`, `cashTin`, `hangingScale`, `paperBag`, `marketStall`, `gondola`, `oar`, `customer`, `ghost`.

## Make it

`makeAsset(id, { variant, seed, scale, theme, slots, color, state, params, ao, hit })`

- `variant`: one of `assetInfo(id).variants` (the default is the first). `seed`: a different look or layout (customers, piles).
- `slots`: recolour named parts, e.g. `{ awning: 'fabric.accent', stripe: '#ffffff' }`. A token keeps theming working; a
  raw colour keeps the slot's finish. `color` sets the first slot.
- `state`: initial states, e.g. `{ fill: 0.2 }`. `params`: asset-specific options, listed in `assetInfo(id).params`
  (for example `marketStall` `{ sign: 'FRESH FISH' }`).
- `scale`: keep it at 1 for furniture, characters and anything the player uses at real size. For hero readability at
  a distance (targets, small game pieces) use `assetInfo(id).heroScale`.
- `hit: true` adds an invisible box collider named `hit` for ray picking and physics.
- Materials are shared and cached, so never mutate one; clone it first. `disposeAsset(obj)` frees geometry.
- Material names are GLSL-safe identifiers (`look_2ea05a_satin`): three.js writes the name into `#define SHADER_NAME`, and
  Quest's compiler rejects names such as `look:#2ea05a|satin`. Name your own materials with `shaderSafeName(name)`.

## Theme it

`setTheme(name)` with one of: casual, cozyWood, brightRetail, neonNight, carnival, nature, beach, snow, lab, medieval, space,
haunted, venetian. Pass `makeAsset(id, { theme })` for a single asset. `applyTheme(obj, name)` re-skins an existing
one. `tokenColor('paint.primary')` returns the theme colour, so UI panels can match the props.

## Anchors

`getAnchor(obj, name)` returns the named empty or part (it also works on clones). `anchorPosition(obj, name)` returns its world position.

| anchor | meaning |
| --- | --- |
| `grip`, `grip2` | where the hand(s) hold: `holdTool(world, axe, holdOptions(axe))` puts the grip in the fist with the edge forward; `holdOptions(saw, 'grip2')` for the second hand |
| `tip`, `edge`, `strike`, `aim` | business end for hit tests; `edge` and `aim` point along +Z |
| `spout` | where liquid leaves (+Z = pour direction): start your fx stream here |
| `inside`, `surface` | container floor and fill surface (`surface` moves with the `fill` state); `getAnchor(bowl, 'inside').add(item)` |
| `top`, `tierN`, `shelfN`, `slotN` | where to put things (stall counter and tiers, cash tin coin cups) |
| `seat`, `standOn`, `seat0..` | where people sit or stand (gondola `seat0`/`seat1`, `standOn`; a customer's own `seat` is its sit bones) |
| `handL`, `handR`, `head`, `hat`, `mouth`, `overhead`, `bubble` | characters: hand an order to `handR`, put a patience bar at `overhead` |
| `label` | text plane (signs, price tags): `setLabel(obj, 'SOLD OUT')` |
| `hinge`, `pivot`, `axle`, named parts | moving parts: `getAnchor(drill, 'chuck').rotation.z += 30 * dt`, `getAnchor(tin, 'lid')` |

Text: labels (signs, price tags, scoreboards) show their text wherever a canvas exists; v95 apps never registered a
painter, so every kit sign was a blank plate (Muse round 2 ramen: "a large blank white signboard"). Pass the sign text
the request names (`params: { sign: 'RAMEN' }`). A sign-sized plate with no text gets an ornament, kana / kanji signs
fall back to their Latin alt text on a device without CJK fonts, and `setDrawText(null)` turns text off.

## States

`setAssetState(obj, key, value)`. The states for each asset are listed in `assetInfo(id).states`. Examples: `teaBowl` fill
0..1 and whisked; `kettle` lid, steam, pour; `drill` trigger and light; `cashTin` open; `hangingScale` weight in kg (moves the
needle); `iceCreamCone` scoops 0..3; `glueBottle` open; `swab` dirty; `customer` pose (idle, holdOut, wave, sit, point,
cheer) and expression (neutral, happy, delighted, impatient, angry, sad, surprised, thinking); `ghost` expression.
`animateBody(customer, 'walk', t)` adds procedural walk, idle, wave or talk motion on top of the pose.

Cooking shows on the pot: `cookingPot` has `lid` (0 = ON and hiding the inside, 1 = off, the default), `fill`, `boil`
0..1 (bubbles and froth), `steam` 0..1, `contents` (noodles, pasta, dumplings, vegetables, eggs at the soup surface) and
`cooked` 0..2 (their colour raw > cooked > burnt). `noodleBowl` toppings are 5-9 cm pieces and float on a broth-only
bowl too; `strainer` has `cooked` 0..1. A `fill` change alone is hard to see from 1-1.5 m (the surface keeps its size
and colour), and nothing shows under a closed lid (Muse round 2 ramen stall: both apps cooked in a `lid: 0` pot).
For a live boil, a timer ring and done / burnt, use fx `processState(pot)` (fx USAGE), which works on these assets.
Put the dish the player builds (bowl, pizza, burger, cake) 0.5-0.8 m in front of them at the asset's `heroScale`.

## Compose a new asset from parts

Parts are functions that take a builder, numbers and look tokens. They add merged geometry and set their own anchors.
Place a part with `b.at({ p, r })`. Use `b.part(name)` for a pivot that you animate.

```ts
import { defineAsset, makeAsset, vessel, liquid, setLiquidLevel, handle, spout, gripRot } from './blocks/assets/index.js';

defineAsset('wateringCan', {
  desc: 'Garden watering can, 30 cm, long spout and top handle',
  category: 'tools',
  slots: { body: 'paint.secondary', trim: 'metal.brushed' },
  states: { fill: { desc: 'water 0..1', default: 0.6, range: [0, 1], apply: (o, v) => setLiquidLevel(o, Number(v)) } },
  build(c) {
    const v = vessel(c.b, { profile: 'bucket', h: 0.22, r: 0.1, look: c.m('body'), lip: 'roll' });   // sets inside, rim
    liquid(c.b, v, { look: 'liquid.water' });                                                            // sets surface
    handle(c.b.at({ p: [0, 0.22, -0.02], r: [0, Math.PI / 2, 0] }), { type: 'arch', span: 0.16, rise: 0.08, look: c.m('trim') }); // sets grip
    spout(c.b, { from: [0, 0.05, 0.09], to: [0, 0.28, 0.3], r0: 0.018, r1: 0.008, look: c.m('body') });  // sets spout
  },
});
const can = makeAsset('wateringCan', { theme: 'nature' });
```

Main parts: `vessel` (cup, mug, chawan, bowl, pot, pan, bottle, flask, kettleBody, bucket, barrel, cone and more) with
`liquid`; `slab`, `plank`, `beam`/`post`, `frameRail`, `panelInset`; `handle` (straight, wrapped, pistol, loop, bail, arch,
knob, T, D); `blade` (knife, axe, saw, crosscut, putty...); `head`, `bristles`, `nozzleTip`, `spout`; `rope`, `chain`, `spring`;
`wheel`, `gear`, `door`, `lid`, `drawer`; controls (`button`, `knob`, `lever`, `toggle`, `dial`, `keypad`, `slider`,
`screenFace`, `labelPlate`); `cloth`; `foliage`, `trunk`, `rockBlob`, `fruit`, `terrain`, `waterSurface`; `glassShell`, `flame`,
`puffs`; `hull`; `roof`, `facadeBay`, `windowFrame`, `stairs`, `railing`, `fence`, `arch`; `body` (humanoid); `quadruped`,
`wing`, `fin`, `tailChain`, `insectBody`. Full signatures are in API.md next to this file.

Rules that keep assets looking finished:
- Use real sizes.
- Anything over 30 cm needs at least 2 materials plus an accent.
- Give boxes rounded edges (`slab`, `rbox`).
- Use tokens, not hex colours, so themes apply.
- Stay within the triangle budgets: held item 3k, medium prop 8k, large hero 25k, character 6k.

## Scene kits: replace the void with a whole setting

`dressSet(world, kitId, opts)` builds a complete themed scene: ground or room shell with floor collider (static physics +
locomotion), backdrop / sky / fog, lights, library assets as set dressing, and named **activity spots**. Call it once
in place of `buildRoom` (it clears the scaffold and moves the player to `spots.player`, facing `spots.work`).
Decorative hand tools the kit would place (knives, smokers, hammers) are left out so they never look like your
interactive ones; pass `keepTools: true` to keep them. Put your own interactive tools at the spots.

```ts
import { dressSet, listKits, kitInfo } from './blocks/assets/index.js';
const set = dressSet(world, 'dentalSurgery');            // opts: { theme, size, seed, at, facing, density, floor, mr, params, time, ground }
tool.position.copy(set.spots.work);                       // the activity object goes on the work point
await createPanel(world, { title: 'Clinic', at: set.spots.ui.toArray(), faceTowards: set.spots.player.toArray(), rows: [] });
npc.position.copy(set.spots.customer); npc.rotation.y = set.spotYaw.customer ?? 0;
set.spots.queue.forEach((p, i) => queue[i]?.position.copy(p));
// optional, from a system: set.update(elapsedSeconds)   (canal water waves)
```

| kit | use it for | extra spots |
| --- | --- | --- |
| `stationExterior` | spacewalks, EVA repair, satellites, anything "outside in orbit" (floats: no physics floor) | airlock, path[], handrails[], solar, planet |
| `dentalSurgery` | dentist, doctor, vet, clinic, check-ups, hospital rooms | chair, tray, light, counter, monitor, door |
| `marketStreet` | market stalls, farmers market, street food, florist, any vendor-and-customer game outdoors | till, scale, sign, stalls[], shoppers[] |
| `cozyWorkshop` | carpentry, toy workshop, repair bench, crafts, maker / assembly games | vice, shelf[], door, table |
| `mineTunnel` | mining, caves, dwarves, gold / crystal digging, dark exploration | cart, ore[], rails[], lanterns[], face |
| `snowForest` | winter, snowball fights, hiking, sledding, Christmas, campfire scenes | trail[] (ground spline), fire, sled, clearing |
| `canalCity` | Venice, gondola rides, boats, docks, waterfront cities | dock, boat, seat, route[], bridge, docks[], cafe |
| `gymHall` | basketball, PE, dodgeball, fitness classes, indoor sports | hoop, hoop2, balls[], bleachers[], mats[], court |

- `ground: 'stone'` (v96) paves the kit's play area with the surface the request names (stone, cobblestone, wood,
  sand, marble, tile, grass, snow...: see kit/floor.ts) over the kit's own ground and its markings: a castle courtyard
  on the archery range is stone, not the range's lawn (Muse round 2 castle archery). `plan` adds it to the dressSet
  call when the request names a floor the kit does not have.
- Flames (`flame()` part, torches, lanterns, castle sconces, braziers) are unlit fire colours that are not tone mapped,
  flicker in the vertex shader and carry an additive glow halo: no real lights, two draw calls per flame. Your own
  flame shapes: `fireMesh(b, name, geometry, height)` (Muse round 2 castle archery: "the torch flame is a pale blob").
- Every kit sets `player`, `work`, `customer`, `queue[]` and `ui`; `kitInfo(id).spots` lists the rest with meanings.
  Spots are world-space `Vector3`s (feet on the ground, or the surface point for work / tray / counter).
- `mr: true` for passthrough: no ground, walls, sky, fog or backdrop; only the compact work footprint (chair + tray,
  stall, bench, cart...) with the same spot names. Put it on a real table with `at`.
- `density: 'minimal' | 'normal' | 'rich'` trades dressing for speed; `seed` varies layout and NPC looks; `size` scales
  the footprint where the kit supports it; `at` / `facing` move and turn the whole set (spots follow).
- Do not also call `buildRoom`. Add your game objects with `world.createTransformEntity` as usual; to drop physics
  objects, the floor collider is already there. `set.dispose()` removes everything.
- `time: 'dusk' | 'night'` re-lights an outdoor kit for the request's time of day: sunset or night sky dome, a low warm
  sun or moonlight, dimmer fill and image light, haze (lamps stay lit). Tinting `DomeGradient` afterwards is not
  enough: the kit's sky dome covers it. Indoor kits keep their own lights.
- `params`: kit-specific switches in `kitInfo(id).params`, e.g. `miniGolfHole` `{ carnival: true }` for the striped
  MINI GOLF booth and bunting (only for carnival or fair requests; the default is a park course).
- Moving parts with collision boxes (the `miniGolfHole` windmill sails) get kinematic bodies that follow them; spin
  the sails with `set.update(elapsedSeconds)` from a system and the bodies turn too. For a standalone asset:
  `world.createTransformEntity(mill); kinematicColliders(world, mill)` (`miniGolfObstacle` 'windmill',
  `miniGolfWindmill`).
- New kits: see `bench/assets-audit/KITS-API.md` (one file per kit under `kits/`).
