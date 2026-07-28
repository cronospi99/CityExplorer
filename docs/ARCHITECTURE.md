# Architecture

The rule the whole codebase follows: **the world is the source of truth, the
language is derived from it.** Nothing about a place is written twice. Move a
shop in `buildings.ts` and the directions, the prepositions, the minimap, the
3D geometry and the vocabulary book all change with it.

```
src/
├── main.ts             orchestration + frame loop, nothing else
├── core/               engine-agnostic utilities
│   ├── rng.ts          seeded PRNG (why quests never change under a student)
│   ├── input.ts        keyboard + thumbstick + gamepad → one movement axis
│   └── audio.ts        synthesised SFX, no audio files
├── world/              the city as data, then as geometry
│   ├── layout.ts       street grid, pavements, crossings, blocks
│   ├── buildings.ts    55 places + spatial relations (left/right/opposite/corner)
│   ├── city.ts         procedural meshes, merged per material
│   └── traffic.ts      cars, buses, traffic-light state machine
├── entities/
│   ├── character.ts    shared low-poly rig + walk cycle
│   ├── player.ts       movement, pedestrian collision rules
│   ├── npcData.ts      the 16 citizens
│   └── npcs.ts         their 3D bodies, name plates and quest markers
├── game/               the teaching layer — no three.js in this folder
│   ├── quests.ts       route BFS → English; relations → prepositions
│   ├── grammar.ts      the grammar bank, tagged by language point
│   ├── missions.ts     the lesson plan as goals
│   ├── state.ts        progress + localStorage persistence
│   └── vocab.ts        reference material for the vocabulary book
├── render/
│   ├── stage.ts        renderer, IBL, fog, orbiting follow camera, quality tiers
│   ├── textures.ts     procedural canvas textures + UV baking
│   └── palette.ts      art direction + the see-through cut-out shader
└── ui/                 DOM only — never touches three.js
    ├── hud.ts  dialog.ts  modals.ts  victory.ts  minimap.ts  styles.css
```

## Layers and their contracts

**`world/layout.ts` — coordinates.** One tile is one world unit. Tile `(x, y)`
maps to world `(x, y_up, z)`; `y` in the grid is `z` in 3D. Every other module
speaks tiles, which is what makes "two blocks" mean the same thing to the route
generator, the collision test and the minimap.

Road width lives in one constant, `ROAD_W`. Intersection centres, lane centres,
crossing geometry, the reach of a pedestrian crossing and the minimap are all
derived from it, so streets can be widened without touching anything else —
only the building table has to move, and the tests catch it if it doesn't.

**`game/` never imports three.js.** That is not tidiness for its own sake: it
is what makes the quest engine unit-testable in Node, and what would let the
same engine drive a different front end (a 2D version for old hardware, a
server-side generator for printable worksheets).

**`ui/` never imports three.js either.** The interface is plain DOM and CSS on
top of the canvas. It reflows, it is selectable, it is screen-reader-reachable,
and it costs nothing to restyle.

## Rendering

The city is ~2 200 boxes. Drawn naively that is 2 200 draw calls and a
slideshow on a Chromebook. Instead `city.ts` collects geometry into a bag keyed
by colour and calls `mergeGeometries` once per colour, so the static city is a
few dozen draw calls. Trees and street furniture use `InstancedMesh`.

Consequences worth knowing before you edit it:

- A merged mesh cannot be moved or hidden individually. Anything that animates
  (vehicles, characters, markers) is deliberately *not* merged.
- Per-building transparency is therefore impossible, which is why the
  see-through effect is a screen-space shader patch instead.
- **Every geometry in a batch must be non-indexed.** `RoundedBoxGeometry` is
  non-indexed and `BoxGeometry` is indexed, and `mergeGeometries` refuses to
  mix them, so `box()` normalises everything. UVs are scaled *before* that
  conversion, while a box still has its tidy four-vertices-per-face layout.
- **Colour travels in the mesh, not the material.** Anything with vertex
  colours bakes `surface colour × ambient occlusion` into the colour attribute
  and shares one white material. Without this, 55 shopfronts meant 55
  materials and ~200 draw calls.

### Why nothing z-fights

Surfaces that are nearly coplanar flicker as the camera moves. Two rules keep
that from happening: the camera's near plane sits at 3 units (it is never
closer than ~10), which buys a lot of depth precision; and window panes,
frames and sills are all different sizes at different depths, so no two faces
ever share a plane.

Shadows come from a single directional light whose orthographic frustum is
pinned to the player each frame, so the 2048² shadow map is spent entirely on
what is on screen. `Stage.setQuality()` trades that down to 1024² or off.

## Determinism

`mulberry32(1000 + npc.id * 77)` seeds each citizen's quest, and
`mulberry32(5000 + npc.id * 31)` its option order. A student can leave a
conversation, walk across town to check the answer and come back to the *same*
question with the options in the *same* places. Tests assert this
(`tests/quests.test.ts`).

## Where the difficulty lives

Distractors are generated by flipping exactly one property of the true answer:

| Flip | Produces |
| --- | --- |
| `1` | every turn mirrored (left ↔ right) |
| `2` | the final side mirrored ("on your left" instead of "on your right") |
| `3` | the first leg one block too long |

This is why a wrong answer is diagnostic: which distractor a student picks tells
you whether they miscounted blocks or confused left and right.

## Testing

`npm test` covers the parts that must not silently rot:

- the grid (pavements, crossings, nothing walkable inside a building)
- the places (unique ids, on-grid, off-road, doors reachable, symmetric
  neighbour relations)
- the quests (three distinct options, correct answer present, deterministic,
  hints never contain the answer)
- saves (round trip, corrupted data, reset)

`npm run smoke` boots the built game in headless Chromium, plays a few seconds,
answers a question and fails on any console error. It is the "does the city
still start?" check, and CI runs it on every push.
