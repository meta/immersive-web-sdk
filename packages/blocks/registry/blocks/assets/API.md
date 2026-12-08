# assets block: authoring API (for agents adding assets)

Source: `registry/blocks/assets/files/src/blocks/assets/`. Builders read `USAGE.md`; this file is for people adding assets.

```
core.ts        P builder + rbox, lathe, rod, tube, ext, crease, paint, petal, rng, noise3 (verbatim copy of props/core.ts)
look.ts        tokens, 13 themes, mat()/M(), setTheme, applyTheme, tint, ao (fake AO)
geo.ts         surface, sweep, blob, sphere, ellipsoid, torus, disc, cyl, rboxN, smoothPath, arc, roundShape, extrude, catenary, helix, deform, mirror, grain, faceted
builder.ts     B (framed builder), aim(), gripRot(), basis(), BuildCtx type
asset.ts       AssetDef, makeAsset, defineAsset(s), assetInfo, listAssets, setAssetState, getAnchor, holdOptions, galleryEntries
parts/*.ts     parametric parts (below)
assets/*.ts    category files: each exports one AssetCatalog
assets/categories.ts   the ONLY shared list: one import per category file (the coordinator edits it)
index.ts       public API (re-exports everything above)
```

## Adding assets: one file per category

Write `assets/<category>.ts` (or `assets/<category>-<topic>.ts` when a category is split between agents). It exports one
`AssetCatalog` and imports only `../core.js`, `../geo.js`, `../look.js`, `../builder.js`, `../parts/*.js`, plus
`import type { AssetCatalog } from '../asset.js'` (type-only: a runtime import of asset.ts would be circular).
Then add one line to `assets/categories.ts` (or ask the coordinator to). Ids are camelCase and unique across all files
(`defineAsset` warns on duplicates).

```ts
import type { AssetCatalog } from '../asset.js';
import { gripRot } from '../builder.js';
import { setLiquidLevel, liquid, vessel } from '../parts/vessel.js';
import { handle } from '../parts/handle.js';

export const kitchenware: AssetCatalog = {
  mug: {
    desc: 'Ceramic mug, 10 cm, with a loop handle and a fill state',      // one line, real size
    category: 'kitchen',
    tags: ['cup', 'coffee', 'tea'],
    variants: ['plain', 'striped'],                                      // first = default
    slots: { body: 'ceramic.white', drink: 'liquid.coffee' },            // slot -> default token (makeAsset({ slots }) recolours)
    anchors: ['grip', 'inside', 'surface', 'rim'],                       // makeAsset warns when one is missing
    tool: { shape: 'compact', forward: [0, 1, 0] },                      // only for held things
    heroScale: 1.3,
    states: { fill: { desc: 'drink level 0..1', default: 0.7, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) } },
    gallery: { empty: { state: { fill: 0 } }, striped: { variant: 'striped' } },   // extra gallery rows "mug:empty"...
    build(c) {
      const v = vessel(c.b, { profile: 'mug', h: 0.095, r: 0.042, look: c.m('body') });
      liquid(c.b, v, { look: c.m('drink') });
      handle(c.b, { type: 'loop', a: [0.04, 0.08, 0], b: [0.04, 0.025, 0], out: [1, 0, 0], look: c.m('body') });   // sets 'grip'
    },
  },
};
```

Reference implementations: `assets/kitchen.ts` (teaBowl: vessel, liquid, fill + whisked states, variant glazes),
`assets/tools.ts` (axe: handle + blade with grip / grip2 / edge / tip), `assets/characters.ts` (customer: body part,
seeded looks, pose / expression states).

### Rules every asset follows

- Real metres, origin at the base centre on y = 0, front = +Z. Held tools stand upright, handle down, business end +Z.
- Silhouette first: identifiable at 2 m (a kettle has spout + handle, a drill a pistol grip + chuck).
- Over 30 cm: at least 2 materials plus an accent (trim, handle, label, bolts). Use tokens, not hex, so themes work.
- Man-made boxes use `rbox`/`slab` (r >= 4 mm); organic things are flat-shaded (`blob`, `faceted`).
- Budgets (visible triangles): held <= 3k, medium <= 8k, large hero <= 25k, character <= 6k. `check-assets.mjs` prints them.
- Deterministic: randomness only from `c.rnd()` / `c.seed`. DOM-free (labels go through `labelPlate` + `setDrawText`).
- States change parts by name (`obj.getObjectByName`, `api.part(name)`), never by closure, so clones still work.
- Use the standard anchor names below; extra names are fine (`trigger`, `hang`, `oarlock`) when documented in `desc` or USAGE.

## AssetDef

`{ desc, category, tags?, variants?, slots?, anchors?, tool?, states?, heroScale?, budget?, ao?, params?, gallery?, build(c) }`

- `category`: tools, kitchen, shop, sports, music, vehicles, characters, creatures, buildings, nature, furniture, lab, space, game.
- `tool`: `{ shape: 'stick'|'compact'|'shield'|'nozzle', forward: V3, grip?: 'grip', tip?: 'tip', twoHanded?: 'grip2' }`.
- `states[key]`: `{ desc, default, values? (string enum), range? [min,max], apply(obj, value, api) }`; makeAsset calls every
  `apply` once with the initial value after building, `setAssetState` later.
- `budget`: 'held' | 'medium' | 'large' | 'character' | 'crowd' (default from size). `ao`: fake AO strength (default 0.35 above 30 cm).
- `params`: documented free-form options read with `c.param(key, fallback)`.

## BuildCtx (`build(c)`)

`c.b` root builder · `c.variant` · `c.seed` · `c.rnd()` · `c.m(slotOrLook, fallback?)` material for a slot (override-aware; `fallback`
replaces the slot default for a variant) or any token / colour · `c.slot(name)` the slot's Look · `c.overridden(name)` ·
`c.param(key, fallback)` · `c.state(key)` initial state value.

## B builder (builder.ts)

- `b.add(geo, look, tf?)` merge geometry (one mesh per material per part). `tf = { p?: V3, r?: V3 (Euler XYZ), s?: V3 | number }`.
- `b.at(tf)` child frame, same merge bucket (place a part: `handle(b.at({ p: [0, 0.2, 0] }), {...})`).
- `b.part(name, tf?)` named pivot group (lid, door, trigger, limb); returns its B. Rotate / move `getAnchor(obj, name)`.
- `b.mark(name, p?, r?)` anchor empty; `b.mesh(name, geo, look, tf?)` standalone mesh with UVs (labels, screens, liquids).
- `aim(dir, up?)` Euler turning +Z to dir · `gripRot(along, forward)` grip anchor rotation (+Y along the handle, +Z forward) ·
  `basis(x, y, z)` Euler of a rotation from axis images (to turn canonical part frames).

## Parts (parts/*.ts): `(b: B, opts) => info`

Every part takes numbers + Looks (+ seed), adds geometry to `b` in its own frame and sets its default anchors.

| part | signature (main opts) | frame / anchors |
| --- | --- | --- |
| `vessel` | `{ profile, h, r, wall?, floor?, lip?: round/flat/roll, foot?: flat/ring, look, inner?, footLook?, footHeight?, tint?, wobble?, seed?, solid? }` -> VesselInfo | profiles: cup mug chawan bowl mixingBowl pot pan wok vase jar bottle wineBottle flask erlenmeyer beaker testTube bucket barrel cone tub pitcher cauldron kettleBody lampShade bell planter (or custom `[r/R, y/H, corner?][]`); anchors inside, rim, base |
| `liquid` / `setLiquidLevel` | `liquid(b, vesselInfo, { level?, look, surface?, margin?, name? })` -> Mesh; `setLiquidLevel(root, 0..1)` | mesh `liquid`, anchor `surface` |
| `slab` | `(b, w, h, d, look, r?)` | rounded box on y = 0 |
| `plank` | `{ len, w, t, look, axis?: x/z, grain?, wear?, seed?, top? }` | board on y = 0, grain + dark ends |
| `beam` / `post` | `{ len, section: [w,d] or r, look, axis?: y/x/z, bolts?, cap? }` / `post(b, len, section, look, cap?)` | post on y = 0 |
| `frameRail` | `{ pts, look, r? or box?: [w,h], closed?, joints? }` | tube / box frame along a polyline |
| `panelInset` | `{ w, h, t?, frame?, look, panel?, style?: recessed/raised/flat, face? }` | faces +Z, anchor `face` |
| `handle` | `{ type: straight/wrapped/pommel/pistol/loop/bail/arch/knob/T/D, look, accent?, len?, r?, oval?, bend?, a?, b?, out?, reach?, span?, rise?, rake?, ferrule?, at?, anchor?, forward? }` -> grip point | straight types grow +Y from y = 0; pistol hangs down from the origin; loop between a and b; bail/arch over lugs at x = +-span/2; anchor `grip` |
| `blade` | `{ shape: knife/cleaver/sword/axe/hatchet/saw/crosscut/putty/scraper/spatula/trowel/razor, look, len?, w?, t?, teeth?, body? }` | plate in XY, thickness Z, attach at origin, length +Y; side edges face +X, end edges at +Y; anchors `edge` (+Z = cut dir), `tip` |
| `head` | `{ type: claw/ballPeen/crossPeen/sledge/mallet/rubberMallet/pestle/gong/tenderiser, look, accent?, size? }` | handle enters from -Y, strike face +Z; anchors `strike` (+ `claw`) |
| `bristles` | `{ type: paint/flat/dust/broom/pushBroom/scrub/tooth/chasen, look, w?, d?, len?, tipLook?, accent?, splay?, count?, seed? }` | grows +Y; anchor `tip` |
| `nozzleTip` | `{ type: hose/fireHose/spray/horn/sprayCan/piping/glue/rose, look, accent?, size? }` | grows +Y; anchors `tip`, `aim` (+Z = spray) |
| `spout` | `{ from, to, r0, r1, look, bend?, anchor? }` -> pour dir | tapered tube; anchor `spout` (+Z = pour) |
| `rope` / `cable` | `{ a?, b?, pts?, sag?, r?, look, twist? (turns/m: 3 strands), seg?, ends? }` -> path | catenary or spline |
| `chain` | `{ a?, b?, pts?, sag?, link?, wire?, look, ends? }` -> link count | |
| `spring` | `{ r, len, turns, wire?, look }` | helix on y = 0 |
| `wheel` | `{ r, width?, style?: car/cart/bike/ship/valve/caster, look, rim?, spokes?, name?, at? }` -> pivot B | axle X (spin rotation.x), anchor `axle` |
| `gear` | `{ teeth, r, thickness?, look, hole?, name?, at? }` -> pivot B | faces +Z, spin rotation.z |
| `door` / `lid` / `drawer` / `hinge` | `door{ w, h, t?, side?, look, panel?, handleLook?, handleType?, name?, at? }`, `lid{ w, d, t?, look, at?, name? }`, `drawer{ w, h, d, look, front?, handleLook?, at?, name? }`, `hinge{ len, r?, look }` | door pivots on its hinge edge (rotation.y), lid on its back edge (rotation.x < 0 opens), drawer slides +Z; anchors handle, hinge, inside |
| controls | `button{ r?, look, base?, ring?, name?, square? }` `knob{ r?, look, pointer?, skirt?, name? }` `lever{ len?, look, knob?, base?, name? }` `toggle{ size?, look, plate?, name? }` `dial{ r?, look?, rim?, needle?, ticks?, sweep?, zones?, name? }` + `dialAngle(t)` `keypad{ rows?, cols?, key?, gap?, look, base? }` `slider{ len?, look, track?, name? }` `lamp{ r, look, rim?, name?, at? }` | face +Z; moving cap / arm / needle is a named part; `glow.interact` ring; anchors press, axis, pointer, key0..N |
| `screenFace` | `{ w, h, bezel?, look?, screen?, depth?, name? }` -> Mesh | `display` plane with UVs, faces +Z |
| `labelPlate` / `setLabel` / `setDrawText` / `canvasDrawText` | `labelPlate(b, { w, h, text?, bg?, fg?, plate?, font?, border?, name?, t? })` -> Mesh | `label` plane; text renders once the app calls `setDrawText(canvasDrawText)` |
| `cloth` | `{ w, h, look, look2?, stripes?, bands?, pin?: top/corners/left, sag?, wave?, waves?, billow?, scallops?, scallopDepth?, trim?, res?, seed?, anchors? }` -> hem points | top edge on X at y = 0, hangs to -h, faces +Z; anchors pins, edge |
| `foliage` | `{ type: blob/cluster/leafy/cone/frond/petalRing, r, look, h?, count?, seed?, anchor? }` | anchor `canopy` |
| `trunk` | `{ h, r, look, branches?, seed?, lean? }` -> { top, tips } | anchors top, branch0..N |
| `rockBlob` | `{ r, look, seed?, amp?, flat? }` | sits on y = 0 |
| `fruit` | `{ kind: apple/appleGreen/orange/lemon/lime/tomato/pear/peach/plum, r?, look?, seed?, stem?, leaf? }` -> height | sits on y = 0 |
| `terrain` | `{ size, res?, height?, amp?, palette?: grass/sand/snow/soil/mars/cobble/forest, flatRadius?, edgeDip?, seed? }` -> { surfaceAt(x, z) } | centred, faceted, vertex-colour patches |
| `waterSurface` / `animateWater` | `{ size: [w, d], look?, waves?, foam?, res?, name? }` -> Mesh; `animateWater(mesh, t)` | `water` mesh at y = 0, anchor `surface` |
| `glassShell` | `{ w?, h, d?, r?, look?, frame?, frameW?, open? }` | anchor `inside` |
| `flame` / `puffs` / `stream` | `flame{ size?, look?, core?, name? }` `puffs{ n?, r?, rise?, look?, seed?, name? }` `stream{ from, dir, drop, r?, look, name? }` -> pivot B | named parts to toggle / scale |
| `hull` | `{ len, beam, depth, sheerBow?, sheerStern?, rocker?, fullness?, flat?, asym?, look, inside?, rim?, t?, res? }` -> HullInfo | bow +Z, keel y = 0; anchors deck, bow, stern, seat |
| architecture | `roof{ type?: gable/hip/shed/flat/cone, w, d, h, look, overhang?, trim?, tiles? }` `windowFrame{ w, h, look, glass?, shutters?, sill?, arch?, bars? }` `facadeBay{ w, h, look, trim?, frame?, shutters?, floors?, cols?, door?, style?, t? }` `stairs{ w, steps, rise?, run?, look, side? }` `railing{ len, h?, look, rail?, posts?, balusters? }` `fence{ len, h?, type?, look, accent? }` `arch{ w, h, depth?, thick?, look, keystone? }` | walls face +Z, stand on y = 0 |
| `body` | `{ height?, child?, skin, hair, hairStyle?, top, topStyle?: tee/long/apron/jacket, bottom, bottomStyle?: trousers/shorts/skirt, shoes, accent?, build?, expressions?, seed? }` | parts hips > spine > neck / upperArmL..lowerArmR / upperLegL..lowerLegR, `face:<expression>`; anchors handL, handR, head, hat, mouth, eye, overhead, bubble, seat; `setPose(obj, pose)`, `setExpression(obj, e)`, `animateBody(obj, 'walk'/'idle'/'wave'/'talk', t)` |
| creatures | `quadruped{ species: dog/puppy/cat/fox/rabbit, look, belly?, nose?, size? }` + `setQuadPose(obj, stand/sit/lie)`, `wing{ type: bird/insect/butterfly/bat, span, look, side?, name?, at? }`, `fin{ type, size, look }`, `tailChain{ n?, len, r, look, name? }`, `insectBody{ type: bee/ant/beetle/fly/spider, size?, look?, accent? }` | quadruped parts body, neck, legFL..legBR, tail; anchors head, mouth, back, eye, pawXX |

## Look tokens (look.ts) and themes

Pass a token string wherever a `Look` is expected (or a CSS / hex colour, or a material). `M(look, finish?)` resolves one.

- woods: `wood.light wood.mid wood.dark wood.raw wood.painted bamboo` · metals: `metal.steel metal.brushed metal.dark metal.iron metal.brass metal.copper metal.chrome metal.gold`
- painted / plastic: `paint.primary paint.secondary paint.accent paint.white paint.dark`, `plastic.primary plastic.secondary plastic.accent plastic.white plastic.grey plastic.dark`, `rubber.black rubber.grip rubber.accent`
- textiles / paper: `fabric.primary fabric.secondary fabric.accent fabric.light fabric.dark fabric.denim fabric.velvet leather paper.kraft paper.white paper.money cardboard cotton straw`
- ceramics / glass: `ceramic.white ceramic.glaze ceramic.dark ceramic.celadon ceramic.clay ceramic.terracotta lacquer.black lacquer.red glass.clear glass.tinted glass.amber`
- liquids: `liquid.water liquid.tea liquid.coffee liquid.milk liquid.juice liquid.glue` · emissive meaning: `glow.interact glow.hot glow.ok glow.bad glow.warm glow.screen`
- people: `skin.pale skin.light skin.tan skin.mid skin.brown skin.deep`, `hair.black hair.brown hair.auburn hair.blond hair.grey hair.dyed`, `ink eye.white mouth.dark blush`
- nature: `foliage.leaf foliage.dark foliage.light foliage.dry foliage.flower bark stone.light stone.dark stone.marble stone.brick soil sand grass snow water.sea water.canal`
- food: `food.waffle food.vanilla food.chocolate food.strawberry food.mint food.cherry food.apple food.appleGreen food.orange food.lemon food.greens food.bread food.matcha`
- fx: `ghost steam` · absolute vertex colours (white base): `vc.matte vc.satin vc.gloss vc.flat vc.leaf`

Themes: casual (default), cozyWood, brightRetail, neonNight, carnival, nature, beach, snow, lab, medieval, space, haunted,
venetian. They remap the paint / plastic / fabric families (primary, secondary, accent) and some woods, stones and glows,
so prefer `paint.primary` for "the main colour" of man-made things. Vertex colours multiply token colours (`tint()`,
`grain()`); use `vc.*` when a part paints absolute colours (`paint()` from core). `doubleSided(look)` for cloth and sheets.

## Anchor vocabulary (asset.ts `ANCHORS`)

grip, grip2 (+Y along the handle towards the business end, +Z forward) · tip · strike · edge (+Z = cutting direction) ·
aim (+Z) · spout (+Z = pour) · inside · surface · top · shelfN · tierN · slotN · seat · standOn · eye · mountN · pivot ·
hinge · axle · label · hit (makeAsset({ hit: true })) · handL · handR · head · hat · mouth.

## Gallery, checks, typecheck

- The gallery needs no edits: `bench/asset-gallery/assets-registry.ts` renders `galleryEntries()` (every asset + its `gallery` extras).
  `PATH=$HOME/.local/bin:$PATH node bench/asset-gallery/render.mjs bench/asset-gallery/assets-registry.ts /tmp/sheet.png --rows 25 --only mug,kettle`
  (3 views per row, size in the label; `--only` is a substring filter on gallery names).
- `PATH=$HOME/.local/bin:$PATH node bench/asset-gallery/check-assets.mjs mug,kettle` builds entries in node and prints size,
  visible triangles vs budget, draw calls, anchors, errors and warnings (missing declared anchors, unknown states).
- Typecheck: copy the block into a scratch copy of a staged project (`/tmp/assets-tc/src/blocks/assets`) and run
  `PATH=$HOME/.local/bin:$PATH npx --package typescript tsc --noEmit -p /tmp/assets-tc`. Never edit `bench/stage`.
