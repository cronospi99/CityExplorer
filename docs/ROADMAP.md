# Roadmap — how this becomes a serious product

The honest summary: the hard part of an educational game is **not** the 3D. It
is content volume, evidence that it teaches, and the boring infrastructure that
lets a teacher use it on a Tuesday morning without asking IT for help. The
engine below is deliberately built so that content is data and the teaching
layer has no rendering dependencies.

## Phase 0 — Foundation (done)

- [x] Real project: Vite + TypeScript + three.js, modular, typechecked
- [x] A 3D city built from CC0 Kenney kits, vendored in the repository — real
      modelled art with no licensing exposure and nothing to fetch at build time
- [x] The full quest engine ported and made testable without a browser
- [x] Save/resume, per-language-point progress, CSV export
- [x] 33 unit tests + a headless browser smoke test, both in CI
- [x] GitHub Pages deploy on every push to `main`
- [x] Quality tiers for old classroom hardware

## Phase 1 — A product a teacher can run a term on (4–6 weeks)

**Content volume is the bottleneck.** Sixteen citizens is one lesson. A term
needs hundreds of items.

- [ ] Grow the grammar bank to 150+ items across the same tags; add
      `past simple`, `comparatives`, `can/can't` — the city supports them all
      ("There **were** three shops here", "The mall is **bigger than** the
      bakery")
- [ ] **Production tasks, not just recognition.** Typed answers with tolerant
      matching ("turn left onto Oak Street" ≈ "turn left on Oak St"), and
      drag-to-build sentence tasks. Recognition alone plateaus fast
- [ ] **Listening.** Web Speech API TTS for every question, and a listening
      quest type where the citizen *says* the route and the student walks it
- [ ] **Speaking.** Web Speech API recognition for "say the directions"; even
      rough scoring is a large motivational jump
- [ ] Spaced repetition: items a student failed come back, in a different
      citizen's mouth, two sessions later
- [ ] Difficulty tiers (route length, number of turns, distractor subtlety)
      driven by rolling first-try accuracy

## Phase 2 — Classroom infrastructure (6–10 weeks)

- [ ] **Teacher dashboard.** Start with zero backend: a class code seeds the
      RNG, and the student's report is exportable as a signed URL / QR code the
      teacher scans. This buys 80 % of the value with none of the compliance
      cost
- [ ] Then a real backend (Cloudflare Workers + D1, or Supabase): rosters,
      assignments, longitudinal progress
- [ ] **Privacy first, because schools.** No third-party analytics, no
      advertising SDKs, pseudonymous student ids, data export and deletion.
      GDPR and COPPA/FERPA posture documented before the first pilot
- [ ] Google Classroom / Microsoft Teams assignment links, LTI 1.3 for the
      institutions that need it
- [ ] Accessibility pass: full keyboard navigation, screen-reader labels on the
      dialog, colour-blind-safe answer states, dyslexia-friendly font option,
      motion reduction

## Phase 3 — Content as a platform (ongoing)

- [ ] **Cities as data files.** `layout.ts` + `buildings.ts` become JSON: a
      seaside town for holidays vocabulary, an airport for travel English, a
      hospital for `should/shouldn't`. One engine, many syllabi
- [ ] A browser map editor so a teacher can build a city that matches their
      textbook unit — this is the moment the project stops being one game
- [ ] Localisation of the *interface* (the target language stays English):
      Spanish first, given the current place names
- [ ] Optional glTF art pipeline: keep the procedural city as the default and
      lightweight path, allow authored models where they add character
- [ ] Day/night and weather tied to lesson topics ("What's the weather like?")

## Phase 4 — Reach

- [ ] PWA with a service worker: installable, fully offline, survives a school
      network that drops at 10:15
- [ ] Capacitor wrapper for tablet app stores if a pilot school needs MDM
      distribution
- [ ] Performance budget in CI (frame time on a simulated low-end device),
      bundle-size budget, error reporting
- [ ] **Evidence.** A pre/post test with two classes and the CSV export is
      enough for a first efficacy claim. Nothing else on this list matters as
      much for adoption

## Engineering guard rails to keep

1. `game/` must never import three.js. It is what keeps the teaching engine
   testable, portable and reviewable by non-graphics people.
2. Every new question type ships with tests asserting the correct answer is
   correct and the distractors are wrong. A content bug teaches a student
   something false — treat it as a P0.
3. Content is data. If adding a shop requires touching more than one file,
   the abstraction is wrong.
4. No third-party art or fonts without a written licence in the repository.

## What I would do first

In order, with the reasoning:

1. **Question volume + production tasks.** The engine is finished enough; the
   game currently runs out of content in 20 minutes. Nothing else matters until
   that is fixed.
2. **The QR-code report.** Teachers adopt what closes the loop for them
   personally, and it needs no servers, no accounts and no privacy review.
3. **A pilot with one real class**, instrumented with the CSV export. Two weeks
   of that will reorder everything else on this page.
