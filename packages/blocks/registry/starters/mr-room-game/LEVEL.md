# Level brief: mr-room-game

Passthrough AR: the user's room is the level. Do not add floors, skies or walls.

Required tags:
- `spawn_area` (1): placeholder region used only when there are no room planes and no beacon ring
  yet (browser, emulator, unscanned room), about 2 m in front of the player at 1-1.8 m high.
- `play_center` (1): the `spawn-beacon` node (XRAnchor + DistanceGrabbable + RayInteractable), on the
  floor about 1.5-2 m in front of the player and off to one side so it never blocks the menu.

Required nodes: `game-menu` about 1 m in front at chest height, `game-hud` floating above it
(both from the hud block), and `room-panel` beside the menu, turned toward the player. Keep them
small and close: rooms are small.

Optional: a ShadowCatcher on the floor so virtual things ground themselves.
