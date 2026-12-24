import type { Pattern } from '../../src/types.ts';

/** A pattern that adds the given endings to the given words. */
export const endings = (words: string[], add: string[]): Pattern => ({
  id: 'p',
  name: 'p',
  example: { base: words[0]!, forms: [] },
  ops: add.map((a) => ({ pre: { strip: '', add: '' }, suf: { strip: '', add: a } })),
  members: words.map((word) => ({ word, verdict: 'yes', except: [] })),
  enabled: true,
});
