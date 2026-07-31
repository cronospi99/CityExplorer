# Teaching with City Explorer

## What it practises

| Language point | Where it appears | Tag in the report |
| --- | --- | --- |
| Places in town (`a bakery`, `an airport`) | 91 shop signs + 3 parks, discovery toasts, vocabulary book | — |
| Street names | painted on every kerb, on a blade at every corner, spoken in every route | — |
| Giving directions | 9 citizens, generated from real routes | `directions` |
| Prepositions of place | 10 citizens (`between`, `opposite`, `next to`, `on the corner of`) | `prepositions` |
| `there is` / `there are` | grammar bank | `there-is-are` |
| `some` / `any` / `no` | grammar bank | `some-any-no` |
| `much` / `many` / `a lot of` | grammar bank | `much-many-a-lot-of` |
| `a` / `an` | grammar bank | `a-an` |
| Countable & uncountable nouns | grammar bank | `countability` |
| `in` / `on` / `at` | grammar bank | `in-on-at` |
| Question words (`where`, `how`, `how many`, `what time`) | grammar bank | `wh-questions` |

Every language point in that table has a **mission of its own**, generated from
the grammar bank's tags: three correct answers each. The missions list is
therefore the syllabus, in order.

Level: roughly **A2 / pre-intermediate**, ages 10–15. The reading load of a
directions answer is the hardest part; the grammar items are A1–A2.

## Why the design is what it is

**XP only for correct answers.** Discovering a shop is free — it costs nothing
to explore, so exploring is what students do. Points come only from language.

**Wrong answers are cheap.** The option locks, the explanation appears, and the
student answers again. Nobody is thrown out of the conversation for being
wrong; they are told why and given another go.

**Questions never change.** Each citizen asks one fixed question forever. This
is what makes "go and check, then come back" a legitimate strategy — which is
the actual skill being taught. The **Check the map** button exists precisely to
encourage it.

**Except the grammar citizens, who never run out.** Once you have helped one,
they deal the next item from the bank and keep going, worth a little less XP
each time. That is what makes a per-language-point mission drillable: a student
who is weak on `much / many` can stand in front of one citizen and work at it,
rather than walking the city hoping to meet the right question.

**The clock is a teaching control.** The day/night cycle can be slowed, sped
up or frozen, and the whole class can be jumped to 07:00, 13:00, 19:00 or 23:00
from ⚙️ Settings — useful both for `What time does the supermarket close?` and
for keeping thirty screens showing the same thing.

**Hints cost half the points, never the answer.** Every hint is a question
back: *"Can you count 'traffic'? One traffic, two traffics…?"* Tests enforce
that a grammar hint never contains its own answer.

## A 50-minute lesson

1. **10 min — vocabulary.** Play with the **Vocabulary book** open on the
   projector. Students walk to five shops and read the signs aloud.
   Target: mission 1 (*Discover 15 places*).
2. **15 min — prepositions.** Find the citizens with ❓ who ask *Where is…?*
   Students must walk to the place, look at its neighbours, and only then
   answer. Elicit the full sentence orally before they click.
3. **15 min — directions.** The route questions. Pair students: one reads the
   answer aloud, the other walks it. If the walk does not arrive, the answer
   was wrong — the city is the marking scheme.
4. **10 min — grammar sprint + report.** The grammar citizens, then open
   **📊 Report** and look at first-try accuracy together. Whichever bar is
   shortest is next lesson's warm-up.

## Homework / assessment

- **Missions as a checklist.** The five missions are a complete unit of work;
  "City Champion" is the pass condition.
- **CSV export.** 📊 Report → *Export CSV* gives one row per language point
  with asked / solved / first-try / hints-used / accuracy, plus totals. Drop it
  straight into a gradebook.
- **First-try accuracy is the number to grade**, not XP. XP rewards
  persistence; first-try accuracy measures knowledge.

## Classroom logistics

- **Offline.** After the first load the game needs no network — nothing is
  fetched at runtime except the two Google fonts, and it falls back cleanly if
  they are blocked.
- **Old hardware.** ⚙️ Settings → *Low* turns shadows off and halves the
  resolution. The game auto-detects mobile and low core counts on first run.
- **Progress is per-browser** (localStorage). Shared machines share progress —
  use *Reset progress* between groups, or one browser profile per student.
- **Sound** can be switched off entirely in Settings.

## Adding your own content

Grammar items live in `src/game/grammar.ts` and are just objects:

```ts
{
  q: 'There ___ a lot of taxis on Market Street. 🚕',
  o: ['are', 'is', 'am'],
  c: 0,
  e: '<b>Taxis</b> is plural → <b>there ARE</b>.',
  h: "Is 'taxis' one taxi or many? 🤔",
  tag: 'there-is-are',
}
```

Add one and it is dealt to a citizen automatically, tagged in the report, and
covered by the existing tests. New places go in `src/world/buildings.ts` — give
it a position, a street and a facing, and the directions engine, the
prepositions engine, the minimap and the 3D city pick it up with no other
changes.
