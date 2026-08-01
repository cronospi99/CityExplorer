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
│   ├── buildings.ts    91 places, slot-placed, + spatial relations
│   ├── kit.ts          which kit model stands on which plot, and how it is fitted
│   ├── city.ts         kit models + procedural ground, merged per material
│   └── traffic.ts      vehicles, traffic-light state machine
├── entities/
│   ├── character.ts    shared low-poly rig + walk cycle
│   ├── player.ts       movement, pedestrian collision rules
│   ├── npcData.ts      the 32 citizens, their outfits and their small talk
│   └── npcs.ts         their 3D bodies, name plates and quest markers
├── game/               the teaching layer — no three.js in this folder
│   ├── quests.ts       route BFS → English; relations → prepositions
│   ├── grammar.ts      the grammar bank, tagged by language point
│   ├── missions.ts     the lesson plan as goals
│   ├── state.ts        progress + localStorage persistence
│   └── vocab.ts        reference material for the vocabulary book
├── render/
│   ├── kits.ts         GLB loading, palette atlases, kit materials, night atlas
│   ├── stage.ts        renderer, IBL, fog, orbiting follow camera, quality tiers
│   ├── daynight.ts     the clock: sun, sky, fog, exposure, stars, night factor
│   ├── signage.ts      shop fascias, street blades, pavement lettering
│   ├── textures.ts     procedural canvas textures + UV baking
│   └── palette.ts      art direction, the cut-out shader, the night-glow registry
└── ui/                 DOM only — never touches three.js
    ├── hud.ts  dialog.ts  modals.ts  victory.ts  minimap.ts  styles.css
```

## Layers and their contracts

**`world/layout.ts` — coordinates.** One tile is one world unit. Tile `(x, y)`
maps to world `(x, y_up, z)`; `y` in the grid is `z` in 3D. Every other module
speaks tiles, which is what makes "two blocks" mean the same thing to the route
generator, the collision test and the minimap.

Road width lives in one constant, `ROAD_W`. Intersection centres, lane centres,
crossing geometry, the reach of a pedestrian crossing, the land bands between
the roads, the block bounds used for "on the corner of", the park zones and the
minimap are all derived from it.

So are the buildings. A place no longer carries coordinates at all: it declares
a band cell, a side and which slot of how many it occupies, and `footprint()`
computes the rest — pushed against the street it faces, inset from the kerb by
exactly one tile, which is what leaves a walkable pavement in front of every
door. Widening the roads, adding an avenue or growing the grid therefore moves
every shop with it, and the street on a sign is *derived* from the band, so it
cannot disagree with the street the door opens onto. The tests assert all of
this from the layout rather than from hard-coded coordinates, so the suite
survives the next redesign too.

**`game/` never imports three.js.** That is not tidiness for its own sake: it
is what makes the quest engine unit-testable in Node, and what would let the
same engine drive a different front end (a 2D version for old hardware, a
server-side generator for printable worksheets).

**`ui/` never imports three.js either.** The interface is plain DOM and CSS on
top of the canvas. It reflows, it is selectable, it is screen-reader-reachable,
and it costs nothing to restyle.

## Lighting and the clock

`render/daynight.ts` owns one number — the hour — and turns it into a
`SkySample`: sky gradient, fog colour and distance, key-light direction,
colour and intensity, hemisphere fill, exposure, environment intensity, star
opacity, and a single `night` factor from 0 to 1.

Three consumers apply it, and nothing else in the codebase knows what time it
is. `Stage.applySky` re-tints the environment. `palette.setNightGlow` walks a
registry of every material registered with a `glow` kind and drives its emissive
term, which is how a *merged* city can still switch its windows on: an
individual mesh cannot be lit, but a material can. `City.setNight` dims the
unlit road markings (they are `MeshBasicMaterial`, so the sun cannot reach
them) and fades in the additive pools of lamplight on the pavement.

A kit building joins that registry through a texture rather than a colour.
Kenney's models have no emissive channel and no separate window material — a
whole block is one mesh sampling one atlas — so `render/kits.ts` derives a night
copy of each atlas on a canvas at boot: every texel that is glass becomes warm
lamplight, everything else goes black, and the result is hung on `emissiveMap`.
Glass is identified by hue, not by luminance: in all five kits the window ramps
are a pale blue no wall, roof or leaf comes near (`b > r + 55 && b > g + 30`),
whereas the walls are neutral and the foliage is green-dominant. The warmth is
then modulated along the ramp, so the shaded side of a building lights a little
dimmer than the sunlit one and a tower is not a uniform slab of gold.

## Rendering

The whole city is a few dozen draw calls, and the reason is the same before and
after the models arrived: **merge per material.**

- **Kit geometry** carries no material worth keeping, only a UV into its kit's
  512² palette atlas. `city.ts` collects placed copies into a bag keyed by
  `(kit, colour variation)` and merges once per bucket, so ninety modelled
  buildings are eight or so meshes. `KitBag` does the same for props.
- **Procedural geometry** — the ground, the kerbs, the parks, the stadium —
  collects into a bag keyed by colour and merges once per colour, with
  `surface colour × baked ambient occlusion` in the vertex-colour attribute so
  a whole batch can share one white material.
- **Trees** are `InstancedMesh`, one per model and colour variation.

Consequences worth knowing before you edit it:

- A merged mesh cannot be moved or hidden individually. Anything that animates
  (vehicles, characters, markers) is deliberately *not* merged.
- Per-building transparency is therefore impossible, which is why the
  see-through effect is a screen-space shader patch instead — and it works
  unchanged on kit materials, because it is a patch on a material, not on a
  mesh.
- **A batch must agree about its attributes.** Kenney exports tangents for a
  normal map that does not exist, and `mergeGeometries` refuses to merge two
  geometries whose attribute sets differ, so `kits.ts` strips everything except
  position, normal and UV as each model is loaded. The procedural side has the
  matching rule: `RoundedBoxGeometry` is non-indexed and `BoxGeometry` is
  indexed, so `box()` normalises everything to non-indexed.
- **Canvas textures are the expensive part, not triangles.** Ninety shop
  fascias at full resolution is fifty megabytes of canvas before a single
  triangle is drawn, so fascias rasterise at two thirds of their drawing
  resolution and floating name plates are painted lazily, the first time
  something asks to show one.
- **The atlases must not mip-map.** Every face samples a few texels of a flat
  ramp, so a mip level only ever bleeds one swatch into its neighbour. They are
  loaded with `generateMipmaps = false`, `flipY = false` (glTF UVs run from the
  top-left) and linear filtering.

### Why nothing z-fights

Surfaces that are nearly coplanar flicker as the camera moves. Two rules keep
that from happening: the camera's near plane sits at 3 units (it is never
closer than ~10), which buys a lot of depth precision; and nothing in the city
is built by laying one flat face on another. The kit models are solid volumes
that were modelled to intersect rather than touch; the procedural detail that
survives — kerbs, parapets, park furniture — puts every ledge at its own depth.
The only things that blink are the beacons and the hazard indicators on the
vehicles, and those are driven by the clock.

Shadows come from a single directional light whose orthographic frustum is
pinned to the player each frame, so the 2048² shadow map is spent entirely on
what is on screen. `Stage.setQuality()` trades that down to 1024² or off.

## Where the models come from

`render/kits.ts` owns the download and the materials; `world/kit.ts` owns the
decision of what stands where. The split matters: `kit.ts` may choose a model
and stretch it, but it may not move anything, because the footprint it is
fitting to is the same one the pavement rule, the door position and the
direction quests are computed from. [`ASSETS.md`](ASSETS.md) has the details,
including how to reach for a model that is vendored but not yet loaded.

Loading is asynchronous and happens before `new City()`, which is the one thing
that changed about boot order. The progress bar follows the real download.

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
  hints never contain the answer, grammar citizens keep dealing new items)
- the citizens (every one of them stands, and paces, on ground the player can
  reach; nobody who gives directions ever wanders off their corner)
- the missions (every language point in the grammar bank has one, and every
  goal is reachable)
- saves (round trip, corrupted data, reset)
- the assets (every model the city asks for exists in the vendored kits, every
  palette variation the material cache reaches for is on disk, and nothing the
  city places was left out of the download list)

`npm run smoke` boots the built game in headless Chromium, plays a few seconds,
answers a question and fails on any console error. It is the "does the city
still start?" check, and CI runs it on every push.
