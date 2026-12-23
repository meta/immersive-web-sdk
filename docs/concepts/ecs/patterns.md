---
title: Patterns & Tips
---

# Patterns & Tips

## One entity, many features

Prefer small components that compose:

```ts
player.addComponent(Health);
player.addComponent(Wallet);
player.addComponent(Locomotion, { mode: MovementMode.Walk });
```

## Events via qualify/disqualify

Use query events to perform expensive setup once:

```ts
this.cleanupFuncs.push(
  this.queries.panels.subscribe('qualify', (e) => {
    /* load UI config, attach */
  }),
  this.queries.panels.subscribe('disqualify', (e) => {
    /* cleanup */
  }),
);
```

## Rebuildable systems

Do anything you want in Three.js, as long as your system can rebuild it from components.

- Keep everything that must survive in components: score, timers, phase, velocity, random seed. Three.js objects are a
  view of them.
- Set up from current component values, for entities that already exist as well as new ones. After a hot reload no
  change event fires. `subscribe('qualify', fn, true)` also calls `fn` for the entities that match already.
- Clean up everything the system created or changed: listeners, objects, materials, and any property it replaced on an
  imported model. Push each undo into `this.cleanupFuncs`. If you override `destroy()`, call `super.destroy()`.
- If a transition must resume part-way, store its progress or start time in a component.
- Play sounds and other one-time outputs when something happens during play, not during setup.
- Purely cosmetic state may be lost if the system says so.

Think of React effects: set up, update, clean up. A system written this way can be replaced while the app runs, and
its scene can be restored later from the components alone.

```ts
export class LampSystem extends createSystem({ lamps: { required: [Lamp] } }) {
  private views = new Map<
    Entity,
    { glow: MeshStandardMaterial; undo: () => void }
  >();

  init() {
    const add = (lamp: Entity) => {
      const mesh = lamp.object3D as Mesh;
      const original = mesh.material;
      const glow = new MeshStandardMaterial({ emissive: 0x0066ff });
      mesh.material = glow;
      const undo = () => {
        mesh.material = original;
        glow.dispose();
      };
      this.views.set(lamp, { glow, undo });
    };
    const remove = (lamp: Entity) => {
      this.views.get(lamp)?.undo();
      this.views.delete(lamp);
    };
    this.cleanupFuncs.push(
      // `true`: also called for the lamps that exist already
      this.queries.lamps.subscribe('qualify', add, true),
      this.queries.lamps.subscribe('disqualify', remove),
      () => this.views.forEach(({ undo }) => undo()),
    );
  }

  update(delta: number) {
    for (const [lamp, { glow }] of this.views) {
      const elapsed = lamp.getValue(Lamp, 'elapsed')! + delta; // progress lives in the component
      lamp.setValue(Lamp, 'elapsed', elapsed);
      glow.emissiveIntensity = 1 + Math.sin(elapsed * 3);
    }
  }
}
```

### Edit systems while the app runs

New projects have `"dev": { "hotSystems": true }` in `iwsdk.config.json`. When you save a file whose exports are all
systems, IWSDK replaces those systems in the running app. Entities, components, physics and the XR session stay as
they are. Every other edit reloads the page.

Existing projects reload the page for every edit until you add the setting. Before you do, start the app with it and
run:

```bash
npx @iwsdk/cli ecs check-reload
```

It rebuilds each system and reports component values or pixels that changed, and entities, objects, listeners,
subscriptions and GPU resources that were left behind. If it finds any, it exits with 1. It compares one moment, so it does not notice a private field
that only matters to later frames.

If an edit reloads the page when you expected it not to, the same command lists the file and the reason under
`notReplaceable`. Usually the file also exports a constant or defines a component; move that to its own file.

On the Node runtime started with `@iwsdk/cli`, edits wait for `npx @iwsdk/cli browser reload`, which loads a fresh page.

## Avoid O(N²)

When relating two sets, build an index or tag results to avoid nested loops each frame.

## Keep schema public, hide internals

If a component needs internal fields for systems, prefix with `_` so docs and tools can hide them.

## Debugging

- Log query sizes in `update()` to spot performance issues.
- Temporarily expose config signals to tweak behavior from devtools.

## ECS vs OOP (Why composition wins)

- Composition scales: add/remove components at runtime to change behavior.
- No inheritance diamonds: independent systems operate on shared data safely.
- Testability: systems are plain functions over data; easy to unit test with fake entities/components.

## Performance Mental Models

- Columnar storage keeps per‑field arrays tightly packed → better cache behavior.
- Queries precompute masks and track membership; iterate query.entities directly.
- Prefer numbers/enums over nested objects in components.
- Use `getVectorView` to avoid allocations in hot paths.

## WebXR Integration Notes

- XR session visibility affects when your systems should do heavy work; check `world.visibilityState`.
- Input/locomotion should run at high priority (more negative) to avoid visual lag.

## Advanced Composition Patterns

### State Machine Components

Use enum components to drive complex behaviors:

```ts
const PlayerState = {
  Idle: 'idle',
  Walking: 'walking',
  Grabbing: 'grabbing',
} as const;
const PlayerController = createComponent('PlayerController', {
  state: { type: Types.Enum, enum: PlayerState, default: PlayerState.Idle },
  previousState: {
    type: Types.Enum,
    enum: PlayerState,
    default: PlayerState.Idle,
  },
});

// Different systems handle different states
export class WalkingSystem extends createSystem({
  walkers: {
    required: [PlayerController],
    where: [eq(PlayerController, 'state', 'walking')],
  },
}) {
  /* handle walking logic */
}

export class GrabbingSystem extends createSystem({
  grabbers: {
    required: [PlayerController],
    where: [eq(PlayerController, 'state', 'grabbing')],
  },
}) {
  /* handle grab logic */
}
```

### Component Flags for Optimization

Use boolean flags to control expensive operations:

```ts
const OptimizationFlags = createComponent('OptimizationFlags', {
  isDirty: { type: Types.Boolean, default: false },
  isVisible: { type: Types.Boolean, default: true },
  needsLODUpdate: { type: Types.Boolean, default: false },
});

// Only process dirty, visible objects
export class ExpensiveSystem extends createSystem({
  targets: {
    required: [SomeComponent, OptimizationFlags],
    where: [
      eq(OptimizationFlags, 'isDirty', true),
      eq(OptimizationFlags, 'isVisible', true),
    ],
  },
}) {
  update() {
    for (const entity of this.queries.targets.entities) {
      // Do expensive work
      this.doExpensiveWork(entity);
      // Mark clean
      entity.setValue(OptimizationFlags, 'isDirty', false);
    }
  }
}
```

### Hierarchical System Communication

Use parent-child relationships for coordinated behavior:

```ts
// Parent entity coordinates children
export class SquadLeaderSystem extends createSystem({
  squads: { required: [SquadLeader, Transform] },
}) {
  update() {
    for (const leader of this.queries.squads.entities) {
      // Find all squad members (children with SquadMember component)
      const members = this.findChildrenWithComponent(leader, SquadMember);
      this.coordinateSquad(leader, members);
    }
  }

  private findChildrenWithComponent(parent: Entity, component: Component) {
    // Walk transform hierarchy looking for component
    return (
      parent.object3D?.children
        .map((child) => this.world.getEntityByObject3D(child))
        .filter((entity) => entity?.hasComponent(component)) || []
    );
  }
}
```

### Performance-Critical Patterns

#### Batch Processing

Process entities in chunks to maintain frame rate:

```ts
export class BatchedSystem extends createSystem(
  {
    targets: { required: [ExpensiveComponent] },
  },
  {
    batchSize: { type: Types.Int32, default: 50 },
  },
) {
  private currentIndex = 0;

  update() {
    const entities = Array.from(this.queries.targets.entities);
    const batchSize = this.config.batchSize.peek();

    // Process only a subset each frame
    for (let i = 0; i < batchSize && this.currentIndex < entities.length; i++) {
      this.processEntity(entities[this.currentIndex]);
      this.currentIndex++;
    }

    // Wrap around when done
    if (this.currentIndex >= entities.length) {
      this.currentIndex = 0;
    }
  }
}
```

#### Pooled Entity Pattern

Reuse entities instead of creating/destroying frequently:

```ts
export class ProjectileSystem extends createSystem(
  {
    active: { required: [Projectile, Transform] },
    inactive: { required: [Projectile], excluded: [Transform] },
  },
  {
    poolSize: { type: Types.Int32, default: 100 },
  },
) {
  init() {
    // Pre-create pooled entities
    for (let i = 0; i < this.config.poolSize.peek(); i++) {
      const entity = this.createEntity();
      entity.addComponent(Projectile);
      // Start inactive (no Transform = not in scene)
    }
  }

  spawnProjectile(position: [number, number, number]) {
    // Reuse inactive entity
    const entity = this.queries.inactive.entities[0];
    if (entity) {
      entity.addComponent(Transform, { position });
      // Now active (has Transform)
    }
  }

  update() {
    for (const entity of this.queries.active.entities) {
      // Move projectile
      if (this.shouldDespawn(entity)) {
        entity.removeComponent(Transform); // Back to pool
      }
    }
  }
}
```

## Common Anti-Patterns to Avoid

### ❌ Storing References in Components

```ts
// Bad: storing objects breaks ECS data orientation
const BadComponent = createComponent('Bad', {
  mesh: { type: Types.Object, default: null }, // Three.js mesh object
  callbacks: { type: Types.Object, default: [] }, // Function array
});
```

```ts
// Good: use indices/IDs and lookup in systems
const GoodComponent = createComponent('Good', {
  meshId: { type: Types.String, default: '' },
  callbackTypes: { type: Types.String, default: '' }, // comma-separated
});
```

### ❌ Fat Components

```ts
// Bad: kitchen sink component
const PlayerComponent = createComponent('Player', {
  health: { type: Types.Float32, default: 100 },
  ammo: { type: Types.Int32, default: 30 },
  experience: { type: Types.Int32, default: 0 },
  inventory: { type: Types.Object, default: {} },
  achievements: { type: Types.Object, default: {} },
});
```

```ts
// Good: focused, composable components
const Health = createComponent('Health', { current: ..., max: ... });
const Inventory = createComponent('Inventory', { itemIds: ..., capacity: ... });
const Experience = createComponent('Experience', { points: ..., level: ... });
```

### ❌ Systems Doing Too Much

```ts
// Bad: god system
export class PlayerSystem extends createSystem({
  players: { required: [Player] },
}) {
  update() {
    for (const player of this.queries.players.entities) {
      this.updateHealth(player);
      this.updateMovement(player);
      this.updateInventory(player);
      this.updateAchievements(player);
      this.updateUI(player);
      this.playAudio(player);
    }
  }
}
```

```ts
// Good: focused systems
export class HealthSystem extends createSystem(...)
export class MovementSystem extends createSystem(...)
export class InventorySystem extends createSystem(...)
// Each system handles one concern
```
