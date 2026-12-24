import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { indexForms } from '../../src/measure/forms.ts';
import type { FormOp, Pattern } from '../../src/types.ts';
import { applyOp } from '../../src/patterns/index.ts';

const op = (preStrip: string, preAdd: string, sufStrip: string, sufAdd: string): FormOp => ({
  pre: { strip: preStrip, add: preAdd },
  suf: { strip: sufStrip, add: sufAdd },
});

const pattern = (ops: FormOp[], members: Pattern['members'], over: Partial<Pattern> = {}): Pattern => ({
  id: 'p',
  name: 'p',
  example: { base: members[0]?.word ?? 'x', forms: [] },
  ops,
  members,
  enabled: true,
  ...over,
});

describe('indexForms', () => {
  test('finds the word behind a form', () => {
    const forms = indexForms([
      pattern([op('', '', '', 'ler'), op('', '', 'k', 'ğe')], [
        { word: 'ev', verdict: 'yes', except: [] },
        { word: 'çiçek', verdict: 'yes', except: [0] },
        { word: 'göl', verdict: 'no', except: [] },
      ]),
    ]);
    expect(forms.basesOf('evler')).toEqual(['ev']);
    expect(forms.basesOf('çiçeğe')).toEqual(['çiçek']);
    expect(forms.basesOf('ev')).toEqual(['ev']);
    expect(forms.basesOf('çiçekler')).toEqual([]);
    expect(forms.basesOf('göller')).toEqual([]);
    expect(forms.basesOf('göl')).toEqual([]);
  });

  test('knows irregular forms the user typed in', () => {
    const forms = indexForms([pattern([], [{ word: 'go', verdict: 'yes', except: [] }], { example: { base: 'go', forms: ['went'] } })]);
    expect(forms.basesOf('went')).toEqual(['go']);
  });

  test('leaves patterns alone that are switched off', () => {
    const off = pattern([op('', '', '', 's')], [{ word: 'cat', verdict: 'yes', except: [] }], { enabled: false });
    expect(indexForms([off]).basesOf('cats')).toEqual([]);
    expect(indexForms([off]).basesOf('cat')).toEqual([]);
  });

  test('agrees with writing out all forms, for any patterns', async () => {
    const piece = fc.string({ unit: fc.constantFrom('a', 'b'), maxLength: 2 });
    const word = fc.string({ unit: fc.constantFrom('a', 'b'), minLength: 1, maxLength: 4 });
    const anyOp = fc.tuple(piece, piece, piece, piece).map((p) => op(...p));
    const anyPattern = fc
      .record({
        ops: fc.array(anyOp, { maxLength: 4 }),
        members: fc.uniqueArray(fc.record({ word, verdict: fc.constantFrom<'yes' | 'no'>('yes', 'yes', 'no'), except: fc.subarray([0, 1, 2]) }), {
          selector: (m) => m.word,
          maxLength: 5,
        }),
      })
      .map(({ ops, members }) => pattern(ops, members));
    await fc.assert(
      fc.property(fc.array(anyPattern, { maxLength: 3 }), (patterns) => {
        const expected = new Map<string, Set<string>>();
        const add = (form: string, base: string) => expected.set(form, (expected.get(form) ?? new Set()).add(base));
        for (const { ops, members } of patterns) {
          for (const { word: base, verdict, except } of members) {
            if (verdict === 'no') continue;
            add(base, base);
            ops.forEach((o, i) => {
              const form = applyOp(base, o);
              if (form !== null && !except.includes(i)) add(form, base);
            });
          }
        }
        const forms = indexForms(patterns);
        for (const [form, bases] of expected) expect(forms.basesOf(form).sort(), form).toEqual([...bases].sort());
        for (const other of ['a', 'bb', 'aba', 'babab', 'aabbaabb']) {
          if (!expected.has(other)) expect(forms.basesOf(other)).toEqual([]);
        }
      }),
      { numRuns: 500 },
    );
  });
});
