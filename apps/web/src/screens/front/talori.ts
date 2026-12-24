/** Words of Talori, the invented language of the example project. A test holds them against its texts. */
export const TALORI = { tag: 'mis-x-talori', direction: 'ltr' } as const;

export const STORY = 'Sena mirat talanoshi oru velka. Tomi sirana lepu, hevi sirana teru. Kuma velkani dorat, miratna sole.';

/** A typing mistake, the sentence it stands in, and the word that was meant. */
export const ODD = { word: 'siruna', before: 'Tomi sirana lepu, hevi ', after: ' teru.', near: 'sirana', nearCount: 17 };

/** One word and its forms, cut into what stays and what is added: house, in the house, in the houses. */
export const FORMS = [
  ['tala'],
  ['tala', 'shi'],
  ['tala', 'no', 'shi'],
];

/** Words that behave like it: market, basket, road. `seen` says which of the forms occur in the texts. */
export const ALIKE: { base: string; seen: boolean[] }[] = [
  { base: 'teŋa', seen: [true, true, true] },
  { base: 'kesta', seen: [true, true, false] },
  { base: 'riva', seen: [true, false, false] },
];
