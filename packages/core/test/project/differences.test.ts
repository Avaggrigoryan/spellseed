import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { mergeProjects, openDifferences, packProject, projectFromFiles, projectToFiles, settleDifference, settleDifferences, unpackProject } from '../../src/project/index.ts';
import type { Decision, Difference, Pattern, Project } from '../../src/types.ts';
import { decide, plural, sample, source } from './fixtures.ts';

const yes: Decision = { word: 'gül', verdict: 'yes', by: 'Ayşe', at: '2026-01-02' };
const no: Decision = { word: 'gül', verdict: 'no', fix: 'göl', by: 'İbrahim', at: '2026-01-05' };
const today = { by: 'Deniz', at: '2026-02-01' };

const verdict = (project: Project, word = 'gül') => project.decisions.get(word)?.verdict;
const places = (project: Project) => openDifferences(project).map((d) => (d.kind === 'word' || d.kind === 'member' ? d.word : d.kind === 'setting' ? d.path : d.id));
const only = (project: Project): Difference => {
  expect(openDifferences(project)).toHaveLength(1);
  return openDifferences(project)[0]!;
};
/** 0 or 1: the side whose answer is this one. */
function sideWith(difference: Difference, isMeant: (answer: any) => boolean): 0 | 1 {
  if (!('sides' in difference)) throw new Error('no sides');
  return isMeant(difference.sides[0].answer) ? 0 : 1;
}
/** The accepting answer, and the first of what cannot be accepted. */
const accepting = (difference: Difference) => ('sides' in difference ? sideWith(difference, (answer) => answer?.verdict === 'yes') : 0);
const mine = () => decide(sample(), yes);
const hers = () => decide(sample(), no);
const merged = () => mergeProjects(mine(), hers(), undefined, { b: 'ibrahim.spellseed' }).project;

describe('a word that two people see differently', () => {
  it('keeps both answers, who gave them and where they came from', () => {
    expect(merged().differences).toEqual([
      { kind: 'word', word: 'gül', sides: [{ answer: yes }, { from: 'ibrahim.spellseed', answer: no }] },
    ]);
    expect(verdict(merged())).toBe('later');
  });

  it('survives saving and opening, always in the same bytes', () => {
    const project = merged();
    const again = unpackProject(packProject(project));
    expect(again.differences).toEqual(project.differences);
    expect(packProject(again)).toEqual(packProject(project));
    expect(projectToFiles(sample()).has('differences.json')).toBe(false);
  });

  it('is settled with one of the answers, signed by whoever settles it', () => {
    const project = merged();
    const difference = only(project);
    const accepted = settleDifference(project, difference, sideWith(difference, (d) => d.verdict === 'yes'), today);
    expect(accepted.decisions.get('gül')).toEqual({ word: 'gül', verdict: 'yes', ...today });
    expect(openDifferences(accepted)).toEqual([]);
    const refused = settleDifference(project, difference, sideWith(difference, (d) => d.verdict === 'no'));
    expect(refused.decisions.get('gül')).toEqual(no);
    // The project it came from is as it was.
    expect(openDifferences(project)).toHaveLength(1);
  });

  it('is settled as well when somebody decides about the word elsewhere', () => {
    expect(openDifferences(decide(merged(), { word: 'gül', verdict: 'yes' }))).toEqual([]);
    expect(openDifferences(decide(merged(), { word: 'gül', verdict: 'later', note: 'ask grandmother' }))).toHaveLength(1);
  });

  it('is not asked again when the same copy comes back', () => {
    const project = merged();
    const difference = only(project);
    for (const answer of ['yes', 'no'] as const) {
      const settled = settleDifference(project, difference, sideWith(difference, (d) => d.verdict === answer), today);
      for (const copy of [mine(), hers(), project]) {
        const back = mergeProjects(settled, copy);
        expect(back.conflicts).toEqual([]);
        expect(verdict(back.project)).toBe(answer);
        expect(openDifferences(back.project)).toEqual([]);
        // The colleague who merges the settled project gets the settled answer too.
        expect(packProject(mergeProjects(copy, settled).project)).toEqual(packProject(back.project));
      }
    }
  });

  it('is as good as new when the settled answer was taken away', () => {
    const settled = settleDifference(merged(), only(merged()), 0, today);
    const withdrawn = { ...settled, decisions: new Map([...settled.decisions].filter(([word]) => word !== 'gül')) };
    expect(mergeProjects(withdrawn, hers()).project.decisions.get('gül')).toEqual(no);
  });

  it('stays open when the same copy comes back before it is settled', () => {
    for (const copy of [mine(), hers()]) {
      const back = mergeProjects(merged(), copy);
      expect(back.conflicts).toEqual([]);
      expect(verdict(back.project)).toBe('later');
      expect(places(back.project)).toEqual(['gül']);
    }
  });

  it('is asked again when two people settled it differently, or somebody brings a new answer', () => {
    const project = merged();
    const difference = only(project);
    const [a, b] = ([0, 1] as const).map((side) => settleDifference(project, difference, side, today)) as [Project, Project];
    const again = mergeProjects(a, b);
    expect(again.conflicts).toHaveLength(1);
    expect(places(again.project)).toEqual(['gül']);

    const accepted = settleDifference(project, difference, sideWith(difference, (d) => d.verdict === 'yes'), today);
    const newcomer = decide(sample(), { word: 'gül', verdict: 'no', fix: 'kül' });
    const third = mergeProjects(accepted, newcomer);
    expect(third.conflicts).toHaveLength(1);
    expect(third.project.differences).toHaveLength(1);
    expect(packProject(mergeProjects(newcomer, accepted).project)).toEqual(packProject(third.project));
  });

  it('stays open when a third person only repeats one side, with a correction', () => {
    const said = (decision: Omit<Decision, 'word'>) => decide(sample(), { word: 'gül', ...decision });
    const [a, b, c] = [said({ verdict: 'yes', by: 'A' }), said({ verdict: 'no', by: 'B' }), said({ verdict: 'no', fix: 'göl', by: 'C' })];
    const two = mergeProjects(a, b, undefined, { a: 'a', b: 'b' }).project;
    const { project, conflicts } = mergeProjects(two, c, undefined, { b: 'c' });
    expect(conflicts).toEqual([]);
    expect(verdict(project)).toBe('later');
    const difference = only(project);
    if (difference.kind !== 'word') throw new Error('another question');
    // The correction is not lost: whoever settles it sees it on the side of the "no".
    expect(difference.sides.find(({ answer }) => answer!.verdict === 'no')).toMatchObject({ from: 'b, c', answer: { fix: 'göl' } });
    const settled = settleDifference(project, difference, sideWith(difference, (answer) => answer.verdict === 'no'), today);
    expect(settled.decisions.get('gül')).toMatchObject({ verdict: 'no', fix: 'göl', ...today });
    expect(unpackProject(packProject(project)).differences).toEqual(project.differences);
  });

  it('comes out the same in whatever order three people are merged', () => {
    const answers: (Omit<Decision, 'word'> | undefined)[] = [
      undefined, { verdict: 'yes' }, { verdict: 'no' }, { verdict: 'no', fix: 'göl' }, { verdict: 'no', fix: 'kül' }, { verdict: 'later' },
    ];
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const;
    const wrong: string[] = [];
    for (const x of answers) for (const y of answers) for (const z of answers) {
      const people = [x, y, z].map((answer, i) => (answer ? decide(sample(), { word: 'gül', ...answer, by: 'ABC'[i]! }) : sample()));
      const outcomes = orders.flatMap(([i, j, k]) => {
        const two = mergeProjects(people[i]!, people[j]!).project;
        return [mergeProjects(two, people[k]!).project, mergeProjects(people[k]!, two).project];
      }).map((project) => {
        const { verdict: said, fix } = project.decisions.get('gül') ?? {};
        return JSON.stringify([said, fix, openDifferences(project).length]);
      });
      if (new Set(outcomes).size > 1) wrong.push(`${JSON.stringify([x, y, z])}: ${[...new Set(outcomes)].join(' or ')}`);
    }
    expect(wrong).toEqual([]);
  });

  it('can be about the correction alone', () => {
    const { project } = mergeProjects(decide(sample(), no), decide(sample(), { word: 'gül', verdict: 'no', fix: 'kül' }));
    const difference = only(project);
    const settled = settleDifference(project, difference, sideWith(difference, (d) => d.fix === 'kül'), today);
    expect(settled.decisions.get('gül')).toEqual({ word: 'gül', verdict: 'no', fix: 'kül', ...today });
    expect(openDifferences(settled)).toEqual([]);
  });
});

describe('a word that follows a pattern for one of two people', () => {
  const withMember = (change: Partial<Pattern['members'][number]>, more: Partial<Pattern> = {}): Project => ({
    ...sample(), patterns: [{ ...plural, members: plural.members.map((m) => (m.word === 'göl' ? { ...m, ...change } : m)), ...more }],
  });
  const project = mergeProjects(withMember({}), withMember({ verdict: 'no', except: [] })).project;

  it('keeps the forms spelled out', () => {
    expect(only(project)).toEqual({
      kind: 'member', pattern: 'plural', word: 'göl', sides: [{ answer: { verdict: 'yes', forms: ['göller'] } }, { answer: { verdict: 'no', forms: [] } }],
    });
  });

  it('gets the forms that were accepted, also when the rules have a new order by then', () => {
    const pattern = project.patterns[0]!;
    const [first, second] = pattern.ops as [Pattern['ops'][number], Pattern['ops'][number]];
    const third = { pre: { strip: '', add: '' }, suf: { strip: '', add: 'e' } };
    const forOthers = { pre: { strip: '', add: '' }, suf: { strip: 'k', add: 'ğı' } };
    const later = { ...project, patterns: [{ ...pattern, ops: [third, second, first, forOthers] }] };
    const settled = settleDifference(later, only(later), 0);
    expect(settled.patterns[0]!.members.find(({ word }) => word === 'göl')).toEqual({ word: 'göl', verdict: 'yes', except: [0, 1] });
    expect(openDifferences(settled)).toEqual([]);
    expect(mergeProjects(settled, withMember({ verdict: 'no', except: [] })).conflicts).toEqual([]);
  });

  it('is of no interest any more when the pattern is gone', () => {
    expect(openDifferences({ ...project, patterns: [] })).toEqual([]);
  });
});

describe('settings and texts', () => {
  it.each<[path: string, change: (project: Project) => Project]>([
    ['info.title', (p) => ({ ...p, info: { ...p.info, title: 'Kelimeler' } })],
    ['language.apostrophe', (p) => ({ ...p, language: { ...p.language, apostrophe: null } })],
    ['patterns/plural.name', (p) => ({ ...p, patterns: [{ ...plural, name: 'çokluk' }] })],
    ['sources/masal.title', (p) => ({ ...p, sources: [{ ...p.sources[0]!, title: 'Peri masalı' }] })],
    ['colour', (p) => ({ ...p, colour: 'mavi' })],
  ])('settles %s either way, and only once', (path, change) => {
    const [a, b] = [{ ...sample(), colour: 'yeşil' } as Project, change({ ...sample(), colour: 'yeşil' } as Project)];
    const { project } = mergeProjects(a, b);
    const difference = only(project);
    expect(places(project)).toEqual([path]);
    for (const choice of [0, 1] as const) {
      const settled = settleDifference(project, difference, choice);
      expect(places(settled)).toEqual([]);
      const wanted = 'sides' in difference && difference.sides[choice].answer;
      expect([a, b].map((side) => packProject({ ...side, report: undefined } as never))).toContainEqual(
        packProject({ ...settled, differences: undefined, report: undefined } as never),
      );
      for (const copy of [a, b, project]) {
        const back = mergeProjects(settled, copy);
        expect([back.conflicts, places(back.project)]).toEqual([[], []]);
        expect(packProject(back.project)).toEqual(packProject(settled));
      }
      expect(wanted).toBeDefined();
    }
  });

  it('settles two texts with one name', () => {
    const project = (text: string): Project => ({ ...sample(), sources: [source('masal', text)], clean: { ...sample().clean, excludedLines: ['masal:1'] }, patterns: [] });
    const { project: both } = mergeProjects(project('Ev.\n'), project('Göl.\n'));
    const difference = only(both);
    expect(difference).toMatchObject({ kind: 'source', id: 'masal' });
    const kept = settleDifference(both, difference, 'both');
    expect(kept.sources).toHaveLength(2);
    expect(openDifferences(kept)).toEqual([]);
    for (const text of ['Ev.\n', 'Göl.\n']) expect(mergeProjects(kept, project(text)).conflicts).toEqual([]);
    const first = settleDifference(both, difference, 0);
    expect(first.sources.map(({ id }) => id)).toEqual(['masal']);
    expect(first.clean.excludedLines).toEqual(['masal:1']);
    expect(settleDifference(both, difference, 1).sources.map(({ id }) => id)).toEqual([(difference as { renamed: string }).renamed]);
  });
});

it('settles all kinds at once as it would one after the other, and thousands in a moment', () => {
  const words = Array.from({ length: 3000 }, (_, i) => `k${i}`);
  const project = (verdict: 'yes' | 'no', title: string): Project => ({
    ...sample(), info: { ...sample().info, title },
    decisions: new Map(words.map((word) => [word, { word, verdict }])),
    patterns: [{ ...plural, members: words.map((word) => ({ word, verdict, except: [] })) }],
    sources: [source('masal', `${title}.\n`)],
  });
  const { project: merged, conflicts } = mergeProjects(project('yes', 'Ev'), project('no', 'Göl'));
  const open = openDifferences(merged);
  expect([conflicts.length, open.length]).toEqual([6002, 6002]);
  const start = performance.now();
  const settled = settleDifferences(merged, open.map((difference) => [difference, accepting(difference)]), today);
  expect(performance.now() - start).toBeLessThan(1000);
  expect(openDifferences(settled)).toEqual([]);
  const few = [...open.slice(0, 5), ...open.slice(-5)];
  const oneByOne = few.reduce((now, difference) => settleDifference(now, difference, accepting(difference), today), merged);
  expect(packProject(settleDifferences(merged, few.map((difference) => [difference, accepting(difference)]), today))).toEqual(packProject(oneByOne));
});

describe('differences.json', () => {
  const files = (differences: unknown[]) => new Map([...projectToFiles(sample()), ['differences.json', JSON.stringify({ differences })]]);

  it('is written for every kind as its schema says', () => {
    const other: Project = {
      ...decide(sample(), no), info: { ...sample().info, title: 'Kelimeler', homepage: 'https://example.org' },
      patterns: [{ ...plural, members: [{ word: 'göl', verdict: 'no', except: [] }] }], sources: [source('masal', 'Kitap.\n')],
    };
    const project = mergeProjects(mine(), other, undefined, { a: 'a.spellseed', b: 'b.spellseed' }).project;
    const json = projectToFiles(project).get('differences.json')!;
    const schema = JSON.parse(readFileSync(join(import.meta.dirname, '../../../../spec/differences.schema.json'), 'utf8'));
    const validate = new Ajv2020({ strict: true, allowUnionTypes: true }).compile(schema);
    expect(validate(JSON.parse(json)), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ differences: [{ kind: 'word', word: 'gül', sides: [{ answer: { verdict: 'yes' } }] }] })).toBe(false);
    expect((JSON.parse(json).differences as Difference[]).map(({ kind }) => kind)).toEqual(['member', 'setting', 'source', 'word']);
    expect(unpackProject(packProject(project)).differences).toEqual(project.differences);
  });

  it('carries along what a newer program put there', () => {
    const odd = [{ kind: 'colour', shade: 3 }, { kind: 'setting', path: 'info.title', sides: [{}, { answer: 'x', weight: 2 }], extra: true }];
    const project = projectFromFiles(files(odd));
    expect(JSON.parse(projectToFiles(project).get('differences.json')!).differences).toEqual(expect.arrayContaining(odd));
    expect(openDifferences(project)).toEqual([]);
    expect(mergeProjects(project, sample()).project.differences).toEqual(project.differences);
  });

  it.each([
    [{ kind: 'word', word: 'a', sides: [] }, 'sides'],
    [{ kind: 'word', word: 'a', sides: [{ answer: { verdict: 'yes' } }, {}] }, 'verdict'],
    [{ word: 'a' }, 'kind'],
  ])('names what cannot be read: %j', (difference, place) => {
    expect(() => projectFromFiles(files([difference]))).toThrow(place);
  });

  it('keeps what else a newer program put into the file, when saving and when merging', () => {
    const files = projectToFiles(merged());
    files.set('differences.json', files.get('differences.json')!.replace('{', '{ "asked": { "by": "x" }, "round": 2,'));
    const project = projectFromFiles(files);
    const kept = (one: Project) => JSON.parse(projectToFiles(one).get('differences.json') ?? '{}');
    expect(kept(project)).toMatchObject({ asked: { by: 'x' }, round: 2 });
    expect(Object.keys(kept(project))).toEqual(['differences', 'asked', 'round']);
    for (const both of [mergeProjects(project, sample()), mergeProjects(sample(), project), mergeProjects(project, project)]) {
      expect(kept(both.project)).toEqual(kept(project));
    }
    expect(kept({ ...project, differences: [] })).toEqual({ differences: [], asked: { by: 'x' }, round: 2 });
  });

  it('gets the two answers of a table that git merged by lines', () => {
    const project = projectFromFiles(new Map([
      ...projectToFiles(sample()),
      ['words.tsv', 'word\tverdict\tby\ngül\tyes\tAyşe\ngül\tno\tİbrahim\n'],
      ['patterns/plural.tsv', 'word\tverdict\texcept\ngöl\tyes\t1\ngöl\tno\n'],
    ]));
    expect(project.differences).toEqual([
      { kind: 'member', pattern: 'plural', word: 'göl', sides: [{ answer: { verdict: 'yes', forms: ['göller'] } }, { answer: { verdict: 'no', forms: [] } }] },
      { kind: 'word', word: 'gül', sides: [{ answer: { word: 'gül', verdict: 'yes', by: 'Ayşe' } }, { answer: { word: 'gül', verdict: 'no', by: 'İbrahim' } }] },
    ]);
    expect(places(project)).toEqual(['gül', 'göl']);
  });
});
