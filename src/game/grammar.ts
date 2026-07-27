/**
 * Grammar bank — "there is / there are", quantifiers, articles.
 *
 * Each item carries the explanation the student reads after answering and a
 * hint that reformulates the rule as a question instead of giving the answer.
 * `c` is the index of the correct option inside `o`.
 */
export interface GrammarItem {
  q: string;
  o: string[];
  c: number;
  /** Explanation shown after answering. */
  e: string;
  /** Socratic hint (never states the answer). */
  h: string;
  /** Teaching tag, used by the progress report. */
  tag: GrammarTag;
}

export type GrammarTag =
  | 'there-is-are'
  | 'some-any-no'
  | 'much-many-a-lot-of'
  | 'a-an'
  | 'countability';

export const GRAMMAR_BANK: GrammarItem[] = [
  {
    q: 'Look at Main Street! There ___ a lot of cars today. 🚗🚗🚗',
    o: ['are', 'is', 'am'],
    c: 0,
    e: '<b>Cars</b> is plural → <b>there ARE</b> a lot of cars.',
    h: "Is 'cars' singular or plural? 🤔",
    tag: 'there-is-are',
  },
  {
    q: '___ there a pharmacy near here? 💊',
    o: ['Is', 'Are', 'Do'],
    c: 0,
    e: '<b>A pharmacy</b> is singular → <b>Is there…?</b>',
    h: "'A pharmacy' = one place. Singular or plural?",
    tag: 'there-is-are',
  },
  {
    q: "There aren't ___ buses on 1st Avenue right now. 🚌",
    o: ['any', 'some', 'much'],
    c: 0,
    e: 'Negative sentence → use <b>any</b>.',
    h: "'Aren't' is NEGATIVE. Which word do we use in negatives?",
    tag: 'some-any-no',
  },
  {
    q: 'There are ___ beautiful trees in Central Park. 🌳',
    o: ['some', 'any', 'a'],
    c: 0,
    e: 'Affirmative + plural → <b>some</b>.',
    h: "It's an affirmative ✅ sentence with a plural noun.",
    tag: 'some-any-no',
  },
  {
    q: 'How ___ traffic is there on River Road? 🚦',
    o: ['much', 'many', 'a lot'],
    c: 0,
    e: '<b>Traffic</b> is uncountable → How <b>much</b>.',
    h: "Can you count 'traffic'? One traffic, two traffics…? 🚫",
    tag: 'much-many-a-lot-of',
  },
  {
    q: 'How ___ shops are there on Market Street? 🛍️',
    o: ['many', 'much', 'some'],
    c: 0,
    e: '<b>Shops</b> is countable plural → How <b>many</b>.',
    h: 'Can you count shops? 1 shop, 2 shops… ✅',
    tag: 'much-many-a-lot-of',
  },
  {
    q: 'There is ___ airport at the end of Market Street. ✈️',
    o: ['an', 'a', 'some'],
    c: 0,
    e: '<b>Airport</b> starts with a vowel sound → <b>an</b>.',
    h: 'A-irport. Does it start with a vowel sound?',
    tag: 'a-an',
  },
  {
    q: 'There is ___ hotel next to El Dorado Restaurant. 🏨',
    o: ['a', 'an', 'any'],
    c: 0,
    e: '<b>Hotel</b> starts with the consonant sound /h/ → <b>a</b>.',
    h: 'Say it out loud: /HOtel/. Vowel or consonant sound?',
    tag: 'a-an',
  },
  {
    q: 'There is ___ time — the bus leaves in 1 minute! ⏱️',
    o: ['no', 'any', 'many'],
    c: 0,
    e: '<b>No</b> + noun in an affirmative form = zero.',
    h: 'The sentence is affirmative but the meaning is ZERO. ⭕',
    tag: 'some-any-no',
  },
  {
    q: 'There are ___ of people at the National Stadium today! 🏟️',
    o: ['a lot', 'much', 'many'],
    c: 0,
    e: '<b>A lot OF</b> + plural or uncountable.',
    h: "Which one goes with 'OF'? 👀",
    tag: 'much-many-a-lot-of',
  },
  {
    q: 'Is there ___ bank on Oak Street? 🏦',
    o: ['a', 'some', 'many'],
    c: 0,
    e: 'Questions with singular countable nouns use <b>a/an</b>.',
    h: "'Bank' is singular and countable.",
    tag: 'a-an',
  },
  {
    q: "There isn't ___ noise in the Public Library. 🤫📖",
    o: ['much', 'many', 'some'],
    c: 0,
    e: '<b>Noise</b> is uncountable → not <b>much</b> noise.',
    h: "Can you count 'noise'? 1 noise, 2 noises…? 🚫",
    tag: 'countability',
  },
  {
    q: 'Are there ___ police officers near the station? 👮',
    o: ['any', 'much', 'a'],
    c: 0,
    e: 'Questions with plurals → <b>any</b>.',
    h: "It's a QUESTION with a plural noun. ❓",
    tag: 'some-any-no',
  },
  {
    q: 'There ___ an ice cream shop on Oak Street. 🍦',
    o: ['is', 'are', 'have'],
    c: 0,
    e: 'Singular (<b>an ice cream shop</b>) → <b>there IS</b>.',
    h: "'An ice cream shop' — one place or many?",
    tag: 'there-is-are',
  },
  {
    q: "We don't have ___ money for the cinema. 🎬💸",
    o: ['much', 'many', 'a'],
    c: 0,
    e: '<b>Money</b> is uncountable → not <b>much</b> money.',
    h: "Can you count 'money'? 1 money, 2 moneys…? 🚫",
    tag: 'countability',
  },
  {
    q: 'There are ___ churches in this city — only one. ⛪',
    o: ['not many', 'not much', 'no a'],
    c: 0,
    e: 'Countable plural → <b>not many</b> churches.',
    h: "'Churches' is countable and plural.",
    tag: 'countability',
  },
];

export const GRAMMAR_TAG_LABEL: Record<GrammarTag, string> = {
  'there-is-are': 'there is / there are',
  'some-any-no': 'some / any / no',
  'much-many-a-lot-of': 'much / many / a lot of',
  'a-an': 'a / an',
  countability: 'countable & uncountable nouns',
};
