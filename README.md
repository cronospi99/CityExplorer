# City Explorer 🏙️

A 3D low-poly city where English learners practise **directions, places,
prepositions of place and grammar** by walking around, reading shop signs and
talking to the people who live there.

It is the 3D successor to *City Quest 2* (the original single-file prototype is
kept in [`legacy/`](legacy/city-quest-2-original.html) for reference). Same
teaching content, same arcade energy — rebuilt as a real project.

```bash
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Unit tests (city geometry, quest generation, saves) |
| `npm run smoke` | Boots the built game in headless Chromium and screenshots it |
| `npm run verify` | Typecheck + tests + build — what CI runs |

## What it is

- **A city that is actually true.** 91 named places and 3 parks on 9 streets,
  each with a real position, a real street and real neighbours. Nothing is
  hand-positioned: a place declares which block and which slot it occupies and
  the geometry follows, so the street on a shop's sign can never disagree with
  the street it faces. Every question a citizen asks is generated *from that
  geometry* — and so are the distractors, which are the true answer with
  exactly one property flipped.
- **Street names you can actually read.** The name of every street is painted
  along its kerb, block by block, and bolted to an enamel blade on every corner
  post (blue for avenues, green for streets). "Go straight on Oak Street" is
  only followable if you can see which street you are standing on.
- **Three question families.** Giving directions (BFS route → natural
  language), prepositions of place (real neighbours → `between / opposite /
  next to / on the corner of`), and a grammar bank of 39 items across seven
  language points (`there is/are`, `some/any/no`, `much/many/a lot of`, `a/an`,
  countability, `in/on/at`, question words). The citizens who teach grammar
  never run out: answer one and they deal the next item from the bank.
- **A day that passes.** A full day/night cycle drives the sun, the sky, the
  fog, the stars and every window, street lamp, shop sign and headlight in the
  city. A clock on the HUD shows the hour; teachers can slow it down, speed it
  up, freeze it, or jump the whole class to dusk from the settings panel.
- **Pedestrian rules that force the language.** You can only walk on the
  pavement and cross at the crossings, so "go straight for two blocks and turn
  left" is the only way to get anywhere. Cars stop at red lights, put their
  hazards on while they wait, brake for you, and switch their headlights on
  after dark.
- **Progress that a teacher can read.** First-try accuracy per language point,
  exportable as CSV, saved in the browser between lessons. One mission per
  language point, generated from the grammar bank's own tags.

## Controls

| | |
| --- | --- |
| Move | `W A S D` / arrow keys / drag on the left of a touch screen |
| Run | `Shift` |
| Talk | `E`, `Enter`, `Space`, or the round button on mobile |
| Orbit the camera | Drag the city with the mouse, or a finger on the right of the screen |
| Zoom | Mouse wheel |
| Face north again | `R`, or the 🧭 **View** button |
| Full screen | `F`, or the ⛶ **Full** button |
| Close | `Esc` |

Movement is screen-relative: however far you have spun the view, "forward"
walks away from the camera. The minimap stays north-up on purpose — reading a
fixed map and then walking the route is the skill the directions quests test —
and a compass needle shows which way the camera is looking.

## The art

Every building, tree, vehicle, lamp and street sign is a **GLB model** from one
of five [Kenney](https://kenney.nl) asset kits — City Kit Commercial, Suburban,
Industrial and Roads, plus the Car Kit — all CC0 and vendored whole under
`public/models/`. The ground they stand on is still generated in code, because
the road markings and the painted street names have to agree with the grid the
direction quests are computed from. [`docs/ASSETS.md`](docs/ASSETS.md) is the
full story.

The look is low-poly forms in a desaturated palette, warm key light with a cool
sky fill, and a hazy horizon that swallows the distance.

What does the heavy lifting:

- **One material per kit.** Every model in a kit samples a single 512² palette
  atlas, so ninety modelled buildings merge into a handful of meshes and the
  static city is still drawn in a few dozen calls. Swapping the atlas for one of
  the kit's colour variations recolours a whole building without touching a
  vertex, which is how a row of shops avoids looking copy-pasted.
- **Image-based lighting.** A gradient sky is pre-filtered into an environment
  map at boot, so every surface picks up blue from above and green bounce from
  the ground instead of one flat ambient term.
- **Real geometry, not painted detail.** Balconies, dormers, shopfronts,
  roof plant, wheels and wing mirrors are modelled on all sides, so orbiting the
  camera reveals a different face of a building rather than a flat back. The
  National Stadium — which no kit has anything like — keeps its bespoke shell: a
  tiered bowl inside a colonnaded facade under a cantilevered roof, lit by four
  floodlight towers.
- **A city that turns on at dusk.** Kenney's models have no emissive channel and
  no separate window material, so the boot derives one: each palette atlas is
  re-tinted on a canvas, every glass texel becoming warm lamplight and everything
  else black, and hung on `emissiveMap`. One number from the day/night cycle then
  lights every window in the city, alongside the lamps, signs and headlights that
  register with the palette directly. Street lamps also throw an additive pool of
  light on the pavement — a hundred real point lights is not something a school
  laptop will render.

Procedural canvas textures (asphalt, paving, grass) are UV-baked per geometry so
they tile at a constant world size, and everything is merged per material. The
lettering merges too: every repeat of one street's name shares a texture, so the
whole city's pavement signage is nine draw calls. Floating name plates paint
their canvas the first time they are needed, because two of the ninety-odd are on
screen at any moment.

This is the one thing the models cost: about nine megabytes on first load, where
the old all-procedural city was a few hundred kilobytes. The loading bar follows
the real download rather than guessing at it, the browser caches the lot, and
every lesson after the first starts as fast as it ever did.

The streets run sixteen tiles past the last block and fade into woodland, so
the map never ends on a visible edge, and the canvas is pinned to the viewport
with no border, margin or letterbox around it.

One trick worth naming: at this camera angle a five-storey block sits between
the camera and the player every time you walk on the near pavement, so building
materials punch a soft dithered hole around the player's screen position
(`src/render/palette.ts`, `cutoutMat`). You always see your character.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the code is laid out and why
- [`docs/ASSETS.md`](docs/ASSETS.md) — the 3D kits, their licence and how a model reaches a plot
- [`docs/TEACHING.md`](docs/TEACHING.md) — curriculum mapping and lesson plans
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — how this becomes a serious product

## Deployment (GitHub Pages)

One-time setup, in the repository on github.com:

1. **Settings → Pages → Build and deployment → Source: _GitHub Actions_.**
   (Not "Deploy from a branch" — this repo builds with Vite first.)
2. The repository must be **public**, or on a plan that allows Pages on
   private repositories.
3. Push. `.github/workflows/deploy.yml` builds and publishes automatically;
   watch it under the **Actions** tab, or start it by hand with
   **Actions → Deploy to GitHub Pages → Run workflow**.

The site lands at `https://<user>.github.io/<repo>/`. The build uses a
relative base path, so the same `dist/` also works from any static host, an
intranet server, or a folder served locally — no configuration change.

## Licence

Code in this repository is MIT licensed. See [`LICENSE`](LICENSE).

The 3D models and their palette textures under `public/models/` are by
[Kenney](https://kenney.nl) and are released under
[CC0 1.0](http://creativecommons.org/publicdomain/zero/1.0/) — public domain,
free for personal, educational and commercial use, attribution not required.
Each kit folder keeps the `LICENSE.txt` it shipped with. Thank you, Kenney.
