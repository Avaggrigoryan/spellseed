import { describe, expect, test } from 'vitest';
import { addSources, createProject, projectFromFiles, projectToFiles } from '../../src/project/index.ts';
import { buildLexicon, defaultLanguage, newSource } from '../../src/text/index.ts';
import type { Project } from '../../src/types.ts';

const welsh = defaultLanguage('cy');
const text = (title: string, content: string, shareText = true) => newSource({ title, text: content, shareText }, welsh);
const reopened = (project: Project): Project => projectFromFiles(projectToFiles(project));
const counts = (project: Project) => Object.fromEntries(buildLexicon(project).entries.map(({ word, count }) => [word, count]).sort());

const letters = text('letters', 'Mae Paris yn bell. Mae y ty yn fawr.', false);
const story = text('story', 'yn y ty. Mae paris yn y llyfr.');

describe('addSources', () => {
  test('counts new words on top of those of a text that is not at hand', () => {
    const complete = addSources(createProject(welsh), [letters, story]);
    const onlyCounts = reopened(addSources(createProject(welsh), [letters]));
    expect(onlyCounts.sources[0]!.text).toBeUndefined();

    const later = addSources(onlyCounts, [story]);
    expect(counts(later)).toEqual(counts(complete));
    expect(counts(later)['yn']).toBe(4);
    expect(counts(reopened(later))).toEqual(counts(complete));
  });

  test('leaves counts alone that nothing depends on', () => {
    const project = { ...addSources(createProject(welsh), [story]), sharedCounts: new Map([['hen', 9]]) };
    expect(addSources(project, [letters]).sharedCounts).toBe(project.sharedCounts);
  });

  test('does not change the project it is given', () => {
    const before = reopened(addSources(createProject(welsh), [letters]));
    const copy = structuredClone(before);
    addSources(before, [story]);
    expect(before).toEqual(copy);
  });
});
