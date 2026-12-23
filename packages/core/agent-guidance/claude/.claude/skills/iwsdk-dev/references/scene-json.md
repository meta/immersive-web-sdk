# Scene JSON (`public/scenes/*.iwsdk.scene.json`) at a glance

Composition only: nodes place catalog assets (`src/assets.ts` ids) and carry components. No URLs, geometry or
materials in the file. Units are metres, angles degrees. A refused value names the allowed ones.

## Document

```json
{
  "version": "iwsdk.scene.v1",
  "units": "meters",
  "components": { "com.iwsdk.components.DomeGradient": { "sky": [0.1, 0.1, 0.2, 1] } },
  "environment": { "toneMapping": "aces", "exposure": 1.2, "shadows": true, "shadowMapType": "pcf" },
  "resources": {},
  "nodes": []
}
```

- `components` (top level): components of the level root: `DomeGradient`/`DomeTexture` (sky), `IBLGradient`/
  `IBLTexture` (image-based light). Only there do they work.
- `environment`: `toneMapping` one of `none`, `linear`, `reinhard`, `cineon`, `aces`; `exposure` (number);
  `shadows` (boolean); `shadowMapType` one of `basic`, `pcf`, `pcf-soft`; `fog`.
- `resources.prefabs`: `[{ "id", "root": <node> }]` for repeated objects (see `instance` and `pattern`).
- `player`: components for the persistent player-rig entities.

## Node

```json
{
  "id": "ball",
  "name": "Ball",
  "content": { "type": "asset", "asset": "ball", "castShadow": true, "receiveShadow": false },
  "transform": { "position": [0, 1, -1.5], "rotationDeg": [0, 45, 0], "scale": 1 },
  "framingRole": "content",
  "visible": true,
  "components": { "PhysicsBody": { "state": "DYNAMIC" }, "PhysicsShape": { "shape": "Sphere" } },
  "children": []
}
```

| Field | Values |
|---|---|
| `id` | unique, stable: code finds the node with `world.requireSceneObject(id)` / `requireSceneEntity(id)`; CLI `panel`/`namePattern` accept it |
| `name` | what `ecs find` and clock conditions (`on 'Ball'`) match |
| `content.type` | `group` (no fields), `asset` (`asset`, `castShadow`, `receiveShadow`), `instance` (`prefab`, `overrides`), `pattern` (`prefab`, `distribution`, `overrides`) |
| `transform` | `position` `[x, y, z]`, `rotationDeg` `[x, y, z]`, `scale` (number or `[x, y, z]`, positive) |
| `framingRole` | `content` (default) or `support` (floors, backdrops: left out of camera framing) |
| `visible` | boolean, default true |
| `constraints.lookAt` | `{ "mode": "yaw-v1", "target": [x, y, z] }`: turns the node to face a point |
| `parent` | top-level only: `{ "type": "player-space", "target": <t> }`, `<t>` one of `player`, `camera`, `head`, `left-target-ray`, `right-target-ray`, `left-grip`, `right-grip` |
| `children` | nested nodes (transforms are relative to the parent) |

`pattern.distribution.type`: `linear` (`count`, `step`), `grid` (`count` `[x, y, z]`, `spacing`), `radial` (`count`,
`radius`, `startAngleDeg`, `arcDeg`, `faceCenter`), `along-path` (`points`, `count`, `orientToPath`), `scatter`
(`count`, `seed`, `algorithm: "pcg32-box-rejection-v1"`, `collision` `allow`|`skip`, `region` box `size` or sphere
`radius`), `explicit` (`transforms`). Optional `variation`: `scale` `[min, max]`, `yawDeg` `[min, max]`,
`positionJitter`.

## Components on nodes

Keys are component ids; IWSDK's own also go by their short name (`PhysicsBody` = `com.iwsdk.components.PhysicsBody`).
Values are the component's fields; omitted fields keep their defaults. The full list with every field, default,
min/max and enum value: `npx @iwsdk/cli ecs components` (session up), or `npx @iwsdk/cli reference components`.

| Component | Common fields |
|---|---|
| `RayInteractable`, `PokeInteractable` | `{}`: pointer/poke targets (Hovered/Pressed tags); UI panels need both |
| `DistanceGrabbable`, `OneHandGrabbable`, `TwoHandsGrabbable` | `{}` or their options (`ecs components`) |
| `PhysicsBody` | `state` `STATIC`, `DYNAMIC` (default) or `KINEMATIC`; `linearDamping`, `angularDamping`, `gravityFactor` |
| `PhysicsShape` | `shape` `Sphere`, `Box`, `Cylinder`, `Capsules`, `ConvexHull`, `TriMesh` or `Auto` (default: from the geometry); `dimensions`, `density`, `restitution`, `friction` |
| `LocomotionEnvironment` | `{}` on every walkable surface when locomotion is on |
| `DomeFade` | `start`, `end` (m): fades a floor into the sky |
| `DirectionalLight`, `HemisphereLight`, `AmbientLight`, `PointLight`, `SpotLight` | `color` `[r, g, b, 1]`, `intensity`, shadow fields |
| `ContactShadow`, `ShadowCatcher` | soft blob shadow / AR shadow floor |
| your own | declared with `createComponent` and listed in `src/components.ts` |

Colours are linear `[r, g, b, a]` in 0-1. Keep `"framingRole": "support"` for big floors so screenshots frame the
content.
