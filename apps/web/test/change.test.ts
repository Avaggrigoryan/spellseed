import type { Decision, Project, ReportCard } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyChange, changeBetween, type ProjectChange } from '../src/state/change.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const word = fc.constantFrom('ọmọ', 'ìyá', 'ẹ̀tọ́', 'ilé', 'ọjà');
const decision: fc.Arbitrary<Decision> = fc.record(
  { word, verdict: fc.constantFrom('yes', 'no', 'later'), note: fc.string({ maxLength: 5 }) },
  { requiredKeys: ['word', 'verdict'] },
);
const change: fc.Arbitrary<ProjectChange> = fc.record(
  {
    set: fc.record({ sources: fc.array(fc.string().map((text) => source('a', text)), { maxLength: 2 }) }, { requiredKeys: [] }),
    decisions: fc.array(
      fc.oneof(decision.map((entry): [string, Decision] => [entry.word, entry]), word.map((key): [string, null] => [key, null])),
      { maxLength: 6 },
    ),
  },
  { requiredKeys: [] },
);
const asData = (project: Project) => ({ ...project, decisions: Object.fromEntries(project.decisions) });

describe('applyChange', () => {
  it('can take back any change', async () => {
    await fc.assert(
      fc.property(fc.array(change, { maxLength: 8 }), (changes) => {
        const start = projectWith([source('a', 'Gbogbo ènìyàn')], { decisions: new Map([['ọmọ', yes('ọmọ')]]) });
        const before = asData(start);
        let project = start;
        const inverses: ProjectChange[] = [];
        for (const step of changes) {
          const applied = applyChange(project, step);
          project = applied.project;
          inverses.unshift(applied.inverse);
        }
        for (const inverse of inverses) project = applyChange(project, inverse).project;
        expect(asData(project)).toEqual(before);
        expect(asData(start)).toEqual(before);
      }),
    );
  });

  it('takes back a word that one change decides twice', () => {
    const start = projectWith();
    const { project, inverse } = applyChange(start, { decisions: [['ilé', no('ilé')], ['ilé', yes('ilé')]] });
    expect(project.decisions.get('ilé')).toEqual(yes('ilé'));
    expect(applyChange(project, inverse).project.decisions.size).toBe(0);
  });

  it('drops a report that is no longer true, and undo brings it back', () => {
    const report = { grade: 'usable' } as unknown as ReportCard;
    const start = projectWith([], { report });
    const { project, inverse } = applyChange(start, { decisions: [['ilé', yes('ilé')]] });
    expect(project.report).toBeUndefined();
    expect(applyChange(project, inverse).project.report).toBe(report);
    // A new title does not touch what was measured.
    expect(applyChange(start, { set: { info: { ...start.info, title: 'Ìwé Ọ̀rọ̀' } } }).project.report).toBe(report);
  });

  it('keeps the identity of everything that did not change', () => {
    const start = projectWith([source('a', 'x')]);
    const { project } = applyChange(start, { decisions: [['ilé', yes('ilé')]] });
    expect(project.sources).toBe(start.sources);
    expect(project.decisions).not.toBe(start.decisions);
  });
});

describe('changeBetween', () => {
  it('finds a change that leads from one project to any other', async () => {
    await fc.assert(
      fc.property(change, change, (first, second) => {
        const start = applyChange(projectWith(), first).project;
        const end = applyChange(projectWith(), second).project;
        expect(asData(applyChange(start, changeBetween(start, end)).project)).toEqual(asData(end));
      }),
    );
  });

  it('takes away what is gone', () => {
    const start = { ...projectWith(), differences: [], colour: 'blue' };
    const end = applyChange(start, changeBetween(start, projectWith())).project;
    expect(asData(end)).toEqual(asData(projectWith()));
  });

  it('is empty between equals', () => {
    const [a, b] = [projectWith([source('a', 'x')]), projectWith([source('a', 'x')])];
    expect(changeBetween(a, { ...b, info: a.info })).toEqual({ set: {}, decisions: [] });
  });
});
