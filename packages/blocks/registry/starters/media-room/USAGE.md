Turns a fresh VR scaffold into a media room: a looping procedural film on a WebXR quad layer
(XRQuadLayer), a curved "now playing / playlist" cylinder layer (XRCylinderLayer), each drawing
its own offscreen three.js scene in a renderCallback through world.renderer.render; four pressable
spatial-audio speakers (AudioSource, 45/180 degree cone) that differ only in playbackMode
(restart, fade-restart, overlap, ignore) with labels that show the mode and what each press did;
a ScreenSpace welcome panel with Enter/Exit XR, a world-space remote (pause film, dim lights, stop
speakers) with a non-positional click sound, and locomotion. CONFIG lives in `src/game.ts`; the
systems in `src/media/`.

All sounds are synthesized (src/media/synth.ts) into WAV blob URLs; set a speaker node's
AudioSource `src` in the scene to use a recorded file instead. Outside XR, and in the emulator,
IWSDK shows layer content on a textured plane/cylinder; on a headset the compositor draws it.

# Level brief: media-room

A closed room (`room-shell`, carries `LocomotionEnvironment`) with the viewing seat at the origin
facing -Z. `screen-layer` holds the quad layer in front of the screen frame; `playlist-layer` holds
the cylinder layer, centred on the seat with its arc `radius` along the node's -Z (turn the node to
aim it). Speakers (`speaker-1..4`) face the seat within a step of it. In XR, layers are drawn over
the whole scene, so keep everything the visitor needs out of the line to either layer.
