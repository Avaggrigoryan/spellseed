import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../src/project/create.ts';
import { packProject } from '../../src/project/files.ts';
import { mergeProjects } from '../../src/project/merge.ts';
import type { Decision, Pattern, Project, Verdict } from '../../src/types.ts';
import { decide, plural, report, sample, source, turkish } from './fixtures.ts';

const empty = (): Project => createProject(turkish);
const words = (project: Project): Record<string, string> =>
  Object.fromEntries([...project.decisions].map(([word, d]) => [word, d.verdict]));

/** Merges both ways round, insists that the outcome is the same, and returns it. */
function merge(a: Project, b: Project, base?: Project): ReturnType<typeof mergeProjects> {
  const there = mergeProjects(a, b, base);
  const back = mergeProjects(b, a, base);
  expect(back.project).toEqual(there.project);
  expect(back.conflicts.length).toBe(there.conflicts.length);
  return there;
}

describe('words', () => {
  it('adds up when nobody disagrees', () => {
    const { project, conflicts } = merge(
      decide(empty(), { word: 'ev', verdict: 'yes' }, { word: 'göl', verdict: 'later', note: 'ask' }),
      decide(empty(), { word: 'evlre', verdict: 'no', fix: 'evler' }, { word: 'göl', verdict: 'yes', by: 'Ayşe' }),
    );
    expect(conflicts).toEqual([]);
    expect(Object.fromEntries(project.decisions)).toEqual({
      ev: { word: 'ev', verdict: 'yes' },
      evlre: { word: 'evlre', verdict: 'no', fix: 'evler' },
      göl: { word: 'göl', verdict: 'yes', by: 'Ayşe', note: 'ask' },
    });
  });

  it('leaves yes against no open and says who thinks what', () => {
    const yes: Decision = { word: 'gül', verdict: 'yes', by: 'Ayşe', at: '2026-01-02' };
    const no: Decision = { word: 'gül', verdict: 'no', fix: 'göl' };
    const { project, conflicts } = merge(decide(empty(), yes), decide(empty(), no));
    expect(conflicts).toEqual([{ kind: 'word', word: 'gül', a: yes, b: no }]);
    expect(project.decisions.get('gül')).toEqual({
      word: 'gül', verdict: 'later', note: 'Two copies disagree: yes [Ayşe, 2026-01-02] / no (göl)',
    });
  });

  it('keeps a refusal but asks about two different corrections', () => {
    const { project, conflicts } = merge(
      decide(empty(), { word: 'evlre', verdict: 'no', fix: 'evler' }),
      decide(empty(), { word: 'evlre', verdict: 'no', fix: 'evlere' }),
    );
    expect(conflicts).toHaveLength(1);
    expect(project.decisions.get('evlre')).toEqual({
      word: 'evlre', verdict: 'no', note: 'Two copies disagree: no (evlere) / no (evler)',
    });
  });

  // base, a, b, result, conflict. "-" means there is no decision.
  it.each<[Verdict | '-', Verdict | '-', Verdict | '-', Verdict | '-', boolean]>([
    ['yes', 'no', 'yes', 'no', false],
    ['yes', 'yes', '-', '-', false],
    ['yes', 'no', '-', 'no', false],
    ['later', 'yes', 'no', 'later', true],
    ['-', 'yes', 'no', 'later', true],
    ['-', '-', 'yes', 'yes', false],
    ['yes', 'later', 'yes', 'later', false],
    ['yes', 'later', 'no', 'no', false],
    ['yes', 'no', 'no', 'no', false],
  ])('three-way: from %s to %s and %s gives %s', (base, a, b, result, conflict) => {
    const project = (v: Verdict | '-'): Project => (v === '-' ? empty() : decide(empty(), { word: 'ev', verdict: v }));
    const merged = merge(project(a), project(b), project(base));
    expect(merged.project.decisions.get('ev')?.verdict ?? '-').toBe(result);
    expect(merged.conflicts.length > 0).toBe(conflict);
  });

  it('takes a change of mind over a change of detail', () => {
    const base = decide(empty(), { word: 'ev', verdict: 'yes' });
    const { project, conflicts } = merge(
      decide(base, { word: 'ev', verdict: 'yes', note: 'common' }), decide(base, { word: 'ev', verdict: 'no', fix: 'ova' }), base,
    );
    expect(project.decisions.get('ev')).toEqual({ word: 'ev', verdict: 'no', fix: 'ova' });
    expect(conflicts).toEqual([]);
  });
});

describe('any two projects', () => {
  const decision = fc.record({
    word: fc.constantFrom('a', 'b', 'c', 'ç', 'd'),
    verdict: fc.constantFrom<Verdict>('yes', 'no', 'later'),
    fix: fc.constantFrom('x', 'y'),
    by: fc.constantFrom('Ayşe', 'İbrahim'),
    at: fc.constantFrom('2026-01-01', '2026-02-02'),
    note: fc.constantFrom('n', 'm'),
    noSuggest: fc.constant(true as const),
  }, { requiredKeys: ['word', 'verdict'], noNullPrototype: true });
  const op = fc.constantFrom('ler', 'lar', 'de').map((add) => ({ pre: { strip: '', add: '' }, suf: { strip: '', add } }));
  const pattern: fc.Arbitrary<Pattern> = fc.record({
    id: fc.constantFrom('p', 'q'),
    name: fc.constantFrom('one', 'two'),
    example: fc.record({ base: fc.constantFrom('ev', 'kol'), forms: fc.uniqueArray(fc.constantFrom('x', 'y'), { maxLength: 2 }) }, { noNullPrototype: true }),
    ops: fc.uniqueArray(op, { selector: (o) => o.suf.add, maxLength: 3 }),
    members: fc.uniqueArray(fc.record({
      word: fc.constantFrom('ev', 'göl', 'kol'), verdict: fc.constantFrom('yes' as const, 'no' as const), except: fc.constantFrom([], [0]),
    }, { noNullPrototype: true }), { selector: (m) => m.word }),
    enabled: fc.boolean(),
  }, { noNullPrototype: true }).map((p) => ({
    ...p, members: p.members.map((m) => ({ ...m, except: m.except.filter((i) => i < p.ops.length) })),
  }));
  const project = fc.tuple(
    fc.array(decision, { maxLength: 6 }),
    fc.uniqueArray(pattern, { selector: (p) => p.id }),
    fc.uniqueArray(fc.tuple(fc.constantFrom('s', 't', 'u'), fc.constantFrom('one', 'two', 'three'), fc.boolean()), { selector: ([id]) => id }),
    fc.record({ title: fc.constantFrom('A', 'B'), version: fc.constantFrom('1.0.0', '1.10.0', '1.9'), authors: fc.uniqueArray(fc.constantFrom('x', 'y', 'z')) }, { noNullPrototype: true }),
    fc.boolean(),
  ).map(([decisions, patterns, sources, info, dedupeLines]): Project => ({
    ...decide(createProject(turkish, info), ...decisions),
    clean: { dedupeLines, fixMixedScripts: true, replacements: [], excludedLines: sources.map(([id]) => `${id}:1`) },
    patterns,
    sources: sources
      // Two copies of one text inside a single project would be the user's own choice.
      .filter(([, text], i) => sources.findIndex(([, other]) => other === text) === i)
      .map(([id, text, shareText]) => source(id, text, { shareText })),
  }));
  const bytes = (p: Project): Uint8Array => packProject(p, { texts: true });

  it('merge to the same bytes in either order, with and without an ancestor', async () => {
    await fc.assert(fc.property(project, project, fc.option(project, { nil: undefined }), (a, b, base) => {
      const one = mergeProjects(a, b, base);
      const two = mergeProjects(b, a, base);
      expect(bytes(two.project)).toEqual(bytes(one.project));
      expect(two.conflicts.map((c) => c.kind)).toEqual(one.conflicts.map((c) => c.kind));
    }), { numRuns: 1500 });
  });

  it('stay the same when merged with themselves or with their own ancestor', async () => {
    await fc.assert(fc.property(project, project, (a, base) => {
      const same = bytes(a);
      for (const result of [mergeProjects(a, a), mergeProjects(a, a, base), mergeProjects(a, base, base)]) {
        expect(bytes(result.project)).toEqual(same);
        expect(result.conflicts).toEqual([]);
      }
    }), { numRuns: 500 });
  });

  it('never accept a word that one of the two refused', async () => {
    await fc.assert(fc.property(project, project, (a, b) => {
      const merged = mergeProjects(a, b).project;
      for (const [word, decision] of merged.decisions) {
        if (decision.verdict === 'yes') expect([a.decisions.get(word)?.verdict, b.decisions.get(word)?.verdict]).not.toContain('no');
      }
    }), { numRuns: 500 });
  });

  it('are not changed by merging', async () => {
    await fc.assert(fc.property(project, project, (a, b) => {
      const before = structuredClone([a, b]);
      mergeProjects(a, b);
      expect([a, b]).toEqual(before);
    }), { numRuns: 200 });
  });
});

describe('patterns', () => {
  const withPattern = (changes: Partial<Pattern>): Project => ({ ...empty(), patterns: [{ ...plural, ...changes }] });
  const suffix = (add: string): Pattern['ops'][number] => ({ pre: { strip: '', add: '' }, suf: { strip: '', add } });

  it('never lets a word gain a form nobody confirmed for it', () => {
    // One person taught evler and evde, the other only evler. "yol" was never asked about -de.
    const { project } = merge(
      withPattern({ ops: [suffix('ler'), suffix('de')], members: [{ word: 'ev', verdict: 'yes', except: [] }] }),
      withPattern({ ops: [suffix('ler')], members: [{ word: 'ev', verdict: 'yes', except: [] }, { word: 'yel', verdict: 'yes', except: [] }] }),
    );
    expect(project.patterns[0]!.ops.map((op) => op.suf.add)).toEqual(['ler', 'de']);
    expect(project.patterns[0]!.members).toEqual([
      { word: 'ev', verdict: 'yes', except: [] },
      { word: 'yel', verdict: 'yes', except: [1] },
    ]);
  });

  it('keeps exceptions with their form when the forms get a new order', () => {
    const base = withPattern({ ops: [suffix('ler'), suffix('de')], members: [{ word: 'göl', verdict: 'yes', except: [1] }] });
    const reordered = withPattern({ ops: [suffix('de'), suffix('ler')], members: [{ word: 'göl', verdict: 'yes', except: [0] }] });
    const more = withPattern({ ops: [suffix('ler'), suffix('de')], members: [{ word: 'göl', verdict: 'yes', except: [1] }, { word: 'el', verdict: 'yes', except: [0] }] });
    const { ops, members } = merge(reordered, more, base).project.patterns[0]!;
    expect(ops.map((op) => op.suf.add)).toEqual(['de', 'ler']);
    expect(members).toEqual([{ word: 'el', verdict: 'yes', except: [1] }, { word: 'göl', verdict: 'yes', except: [0] }]);
  });

  it('keeps further columns that somebody added to the words', () => {
    const with_ = (more: object, member: Partial<Pattern['members'][number]> = {}): Project => ({
      ...sample(), patterns: [{ ...sample().patterns[0]!, members: [{ word: 'ev', verdict: 'yes', except: [], ...member, ...more }] }],
    });
    const first = (a: Project, b: Project, base?: Project) => mergeProjects(a, b, base).project.patterns[0]!.members[0];
    const [coast, hills] = [with_({ dialect: 'coast' }), with_({ dialect: 'hills', page: '3' })];
    expect(first(coast, with_({}))).toMatchObject({ dialect: 'coast' });
    expect(first(with_({}, { via: 'bulk' }), coast)).toMatchObject({ dialect: 'coast' });
    expect(first(coast, hills)).toMatchObject({ dialect: 'hills', page: '3' });
    expect(first(hills, coast)).toEqual(first(coast, hills));
    expect(first(coast, hills, hills)).toEqual(first(coast, coast));
  });

  it('takes a disputed member out, so that it is asked about again', () => {
    const { project, conflicts } = merge(
      withPattern({ members: [{ word: 'göl', verdict: 'yes', except: [] }] }),
      withPattern({ members: [{ word: 'göl', verdict: 'no', except: [] }] }),
    );
    expect(project.patterns[0]!.members).toEqual([]);
    expect(conflicts).toMatchObject([{ kind: 'member', pattern: 'plural', word: 'göl' }]);
  });

  it('keeps two different patterns that were given the same id', () => {
    const other: Partial<Pattern> = { example: { base: 'yol', forms: ['yollar'] }, ops: [suffix('lar')], members: [] };
    const { project } = merge(withPattern({}), withPattern(other));
    expect(project.patterns.map((p) => p.example.base).sort()).toEqual(['ev', 'yol']);
    // Merging the same two copies once more must not add a third.
    expect(merge(project, withPattern(other)).project.patterns).toEqual(project.patterns);
  });

  it('deletes what one side deleted, unless the other worked on it', () => {
    const base = withPattern({});
    expect(merge(empty(), base, base).project.patterns).toEqual([]);
    expect(merge(empty(), withPattern({ name: 'better' }), base).project.patterns[0]!.name).toBe('better');
  });
});

describe('texts', () => {
  const withSources = (...sources: Project['sources']): Project => ({ ...empty(), sources });

  it('keeps two different texts with one id and moves the excluded lines along', () => {
    const a = { ...withSources(source('story', 'bir')), clean: { ...empty().clean, excludedLines: ['story:1'] } };
    const b = { ...withSources(source('story', 'iki')), clean: { ...empty().clean, excludedLines: ['story:2'] } };
    const { project, conflicts } = merge(a, b);
    expect(project.sources.map((s) => s.text).sort()).toEqual(['bir', 'iki']);
    const idOf = (text: string): string => project.sources.find((s) => s.text === text)!.id;
    expect([...project.clean.excludedLines].sort()).toEqual([`${idOf('bir')}:1`, `${idOf('iki')}:2`].sort());
    expect(conflicts).toEqual([{ kind: 'source', id: 'story', renamed: project.sources.map((s) => s.id).find((id) => id !== 'story') }]);
  });

  it('counts a text once when both imported it under different names', () => {
    const { project } = merge(withSources(source('x', 'bir ev')), withSources(source('y', 'bir ev')));
    expect(project.sources.map((s) => s.id)).toEqual(['x']);
  });

  it('gets a text back from whoever has it, and keeps it private when one side says so', () => {
    const { text: _, ...without } = source('s', 'bir');
    const { project } = merge(withSources(without), withSources(source('s', 'bir', { shareText: false })));
    expect(project.sources[0]).toMatchObject({ text: 'bir', shareText: false });
  });

  it('adds texts of both sides after the ones they share', () => {
    const [s, t, u] = [source('s', 'a'), source('t', 'b'), source('u', 'c')];
    expect(merge(withSources(s, u), withSources(s, t), withSources(s)).project.sources.map((x) => x.id)).toEqual(['s', 't', 'u']);
  });

  it('keeps the order that one side chose', () => {
    const [s, t, u] = [source('s', 'a'), source('t', 'b'), source('u', 'c')];
    expect(merge(withSources(u, s, t), withSources(s, t, u), withSources(s, t, u)).project.sources.map((x) => x.id)).toEqual(['u', 's', 't']);
  });

  it('adds up counts from both sides when it knows what they had in common', () => {
    const { text: _, ...gone } = source('s', 'bir');
    const counted = (counts: Record<string, number>): Project => ({ ...withSources(gone), sharedCounts: new Map(Object.entries(counts)) });
    const [a, b, base] = [counted({ ev: 7, göl: 2 }), counted({ ev: 6, yol: 1 }), counted({ ev: 5 })];
    expect(Object.fromEntries(merge(a, b, base).project.sharedCounts!)).toEqual({ ev: 8, göl: 2, yol: 1 });
    expect(Object.fromEntries(merge(a, b).project.sharedCounts!)).toEqual({ ev: 7, göl: 2, yol: 1 });
  });
});

describe('details', () => {
  it('merges settings one by one and reports real clashes', () => {
    const base = sample();
    const a = { ...base, info: { ...base.info, title: 'Sözlük', version: '1.9.0', authors: ['Ayşe', 'İbrahim', 'Can'] } };
    const b = { ...base, info: { ...base.info, title: 'Kelimeler', version: '1.10.0', homepage: 'https://example.org' }, review: { ...base.review, autoMinCount: 5 } };
    const { project, conflicts } = merge(a, b, base);
    expect(project.info).toMatchObject({ title: 'Sözlük', version: '1.10.0', homepage: 'https://example.org', authors: ['Ayşe', 'İbrahim', 'Can'] });
    expect(project.review.autoMinCount).toBe(5);
    expect(conflicts).toEqual([{ kind: 'setting', path: 'info.title', a: 'Sözlük', b: 'Kelimeler', kept: 'Sözlük' }]);
  });

  it('keeps the letters that either of the two confirmed', () => {
    const confirmed = (...knownLetters: string[]) => ({ ...sample(), language: { ...turkish, knownLetters } });
    const { project, conflicts } = merge(confirmed('q', 'w'), confirmed('x', 'w'));
    expect(conflicts).toEqual([]);
    expect([...project.language.knownLetters!].sort()).toEqual(['q', 'w', 'x']);
    expect(merge(confirmed('q'), sample()).project.language.knownLetters).toEqual(['q']);
  });

  it('drops a report that measured only one of the copies', () => {
    const other = { ...sample(), report: { ...report, textWords: 9 } };
    expect(merge(sample(), sample()).project.report).toEqual(report);
    expect(merge(sample(), other).project.report).toBeUndefined();
  });

  it('refuses two languages', () => {
    expect(() => mergeProjects(empty(), createProject({ ...turkish, tag: 'az' }))).toThrow(/different languages \(tr and az\)/);
  });

  it('merges 100,000 words in a moment', () => {
    const many = (verdict: Verdict, step: number): Project => decide(empty(), ...Array.from({ length: 100_000 }, (_, i): Decision => ({ word: `w${i * step}`, verdict })));
    const [a, b] = [many('yes', 1), many('yes', 2)];
    const start = performance.now();
    expect(Object.keys(words(mergeProjects(a, b).project))).toHaveLength(150_000);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
