# props: ready-made stylised 3D models

```ts
import { makeProp, PROP_KINDS, propInfo } from './blocks/props/props.js';
world.createTransformEntity(makeProp('flower', { variant: 'rose' }));      // or scene.add(...)
const car = makeProp('car', { variant: 'sports', color: '#3f7fd6', scale: 0.25 });
const fish = makeProp('fish', { variant: 'tang' }); fish.userData.parts.tail.rotation.y = Math.sin(t * 8) * 0.4;
```

Every prop is a `Group` in real metres with its origin at the base centre (sits on y=0) and its front facing +Z (so `lookAt` aims it).
`userData`: `kind`, `variant`, `size` (Vector3, includes `scale`), `parts` (named Object3Ds to animate, attach to or hit-test; markers such as `top`, `inside`, `seat`, `tier0` are empty attach points: `parts.top.add(cup)`).
`opts`: `color` (main colour), `variant` (default = first listed), `scale`, `seed` (random layout of trees, rocks, grass, books).
Furniture (table, desk, counter, shelf, stand, cabinet, seats) is life-size: keep `scale` 1, because scaling changes its
height too (`check` fails on it). For a longer counter place two side by side; put things on top at `userData.size.y`
or with `parts.top.add(item)`.
Materials are shared per colour+finish: never mutate one, clone it first. Deterministic and DOM-free, so props work inside `src/assets.ts` factories. `propInfo(kind).line` gives a one-line summary.

| kind | variants | parts |
| --- | --- | --- |
| table, desk, counter, cabinet | table: square, round; cabinet: doors, drawers | top; desk drawer0-2; cabinet doorL, doorR (hinge pivots) |
| shelf, stand | shelf: bookcase, wall; stand: angled, tiered, market (awning) | shelf0-4; stand top, tier0-2 |
| chair, stool, sofa, bench | chair: wood, office; stool: bar, low; bench: park, plain | seat |
| floorLamp, plant, rug, frame | plant: leafy, cactus, snake; rug: rect, round; frame: art, plain, mirror | lamp shade, bulb; plant pot, foliage; frame panel (UV plane) |
| crate, barrel, bucket, bin | crate: closed, open; bin: office, kitchen | inside; bucket handle; bin lid |
| screen, speaker | screen: tv, monitor | display (UV plane for a texture); woofer |
| ball | soccer, basketball, baseball, tennis, bowling, beach, paper | ball (pivot at the centre) |
| bat, paddle, racket, hammer, sword | (upright, handle down) | handle, tip / blade / head |
| sponge, nozzle, shield, cup, bottle, can, book | cup: mug, paper, glass; bottle: water, soda, wine; book: closed, stack | nozzle nozzle, tip, hose; shield face, handle; cup inside |
| tree, rock, bush, flower, grass | tree: round, pine, palm; rock: boulder, pebbles, flat; bush: green, flowering; flower: rose, tulip, daisy, sunflower, lavender, lily; grass: patch, tuft | tree trunk, canopy; flower head, stem |
| fish, bird, butterfly | fish: clownfish, tang, goldfish, puffer, angelfish, shark; bird: perched, flying; butterfly: monarch, morpho, lemon | fish body, tail; wingL, wingR (flap on rotation.z) |
| car, kart | car: sedan, sports, van | body, wheelFL/FR/RL/RR (spin rotation.x, steer rotation.y), kart steering |
| fan, catapult, tank | fan: pedestal, desk; tank: tank, stand | fan head, blades (spin rotation.z); catapult arm (rotation.x 0.1 rest -> 1.4 fired), cup; tank glass, water, sand |
| coin, gem, star, heart, trophy, target, arrow | gem: brilliant, emerald, crystal; target: stand, board; arrow: down, flat | coin/gem/star/heart (centre pivot, spin); target face (`face.userData.ringRadii`); arrow arrow, ring |

## Recipes

```ts
// Flower shop: tiered stand with buckets of flowers
const stand = makeProp('stand', { variant: 'tiered' });
['sunflower', 'tulip', 'rose'].forEach((variant, i) => {
  for (const x of [-0.4, 0, 0.4]) {
    const bucket = makeProp('bucket'); bucket.position.x = x; stand.userData.parts[`tier${i}`].add(bucket);
    for (let k = 0; k < 5; k++) {
      const f = makeProp('flower', { variant, seed: k }); f.position.set(Math.cos(k * 1.3) * 0.06, 0, Math.sin(k * 1.3) * 0.06); f.rotation.set(Math.sin(k * 1.3) * 0.25, k * 1.3, 0);
      bucket.userData.parts.inside.add(f);
    }
  }
});
// Aquarium: fish swim inside the water box (parts.water is a centred BoxGeometry mesh)
const tank = makeProp('tank', { variant: 'stand' }), water = tank.userData.parts.water;
for (const v of ['clownfish', 'tang', 'goldfish']) { const f = makeProp('fish', { variant: v }); f.position.set(Math.random() * 0.5 - 0.25, -0.05, 0); water.add(f); }
// Batting cage: bat in the right hand (barrel forward), sweet spot for hit tests
const bat = makeProp('bat'); bat.rotation.x = -Math.PI / 2; bat.position.z = 0.12; world.player.gripSpaces.right.add(bat);
const tip = new Vector3(); bat.userData.parts.tip.getWorldPosition(tip); // test against makeProp('ball', { variant: 'baseball' })
// Office: desk with a monitor and desk fan on top, office chair, waste bin beside it
const desk = makeProp('desk'), top = desk.userData.parts.top;
const monitor = makeProp('screen', { variant: 'monitor' }); monitor.position.z = -0.15; top.add(monitor);
const fan = makeProp('fan', { variant: 'desk' }); fan.position.set(-0.5, 0, -0.1); fan.rotation.y = 0.5; top.add(fan); // spin fan.userData.parts.blades.rotation.z
const chair = makeProp('chair', { variant: 'office' }); chair.position.set(-0.2, 0, 0.6); chair.rotation.y = Math.PI;
const bin = makeProp('bin'); bin.position.set(-0.85, 0, 0.1);
```
