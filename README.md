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

- **A city that is actually true.** 55 named places on 7 streets, each with a
  real position, a real street and real neighbours. Every question a citizen
  asks is generated *from that geometry*, so "It's on Oak Street, between the
  Public Library and Central School" is verifiably correct — and so are the
  distractors, which are the true answer with exactly one property flipped.
- **Three question families.** Giving directions (BFS route → natural
  language), prepositions of place (real neighbours → `between / opposite /
  next to / on the corner of`), and a grammar bank (`there is/are`,
  `some/any/no`, `much/many/a lot of`, `a/an`, countability).
- **Pedestrian rules that force the language.** You can only walk on the
  pavement and cross at the crossings, so "go straight for two blocks and turn
  left" is the only way to get anywhere. Cars stop at red lights and brake for
  you.
- **Progress that a teacher can read.** First-try accuracy per language point,
  exportable as CSV, saved in the browser between lessons.

## Controls

| | |
| --- | --- |
| Move | `W A S D` / arrow keys / drag on the left of a touch screen |
| Run | `Shift` |
| Talk | `E`, `Enter`, `Space`, or the round button on mobile |
| Zoom | Mouse wheel |
| Close | `Esc` |

## The art

Everything you see is generated in code — geometry, colours, signs, characters
and the sky. There are no model files and no textures beyond the shop-sign
canvases, which is why the whole game is a few hundred kilobytes and starts
instantly on a school laptop.

The look is a homage to the technique behind
[Infinitown](https://demos.littleworkshop.fr/infinitown) by Little Workshop:
flat-shaded low-poly forms with softly rounded edges, a desaturated pastel
palette, warm key light with a cool sky fill, and a hazy horizon that swallows
the distance. None of their assets are used or redistributed — this repository
contains no third-party art.

One trick worth naming: at this camera angle a five-storey block sits between
the camera and the player every time you walk on the near pavement, so building
materials punch a soft dithered hole around the player's screen position
(`src/render/palette.ts`, `cutoutMat`). You always see your character.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the code is laid out and why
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
