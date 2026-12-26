import { describe, expect, test } from 'vitest';
import { addSources, createProject, projectFromFiles, projectToFiles, removeSource } from '../../src/project/index.ts';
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

  test('a spelling with a small first letter wins over the capital from the start of a sentence', () => {
    const project: Project = { ...createProject(welsh), sources: [{ ...text('lost', 'IsiZulu', false), text: undefined }], sharedCounts: new Map([['IsiZulu', 2]]) };
    expect(counts(addSources(project, [text('new', 'Ngifunda isiZulu')]))).toMatchObject({ isiZulu: 3 });
  });

  test('a name stays one where somebody said yes to it, whatever another text has', () => {
    const base = addSources(createProject(welsh), [letters]);
    const project = reopened({ ...base, decisions: new Map([['Paris', { word: 'Paris', verdict: 'yes' }], ['Fawr', { word: 'Fawr', verdict: 'no' }]]) });
    const more = text('more', 'Mae paris yn bell. Mae Paris yn fawr. Mae Paris yn hen.');
    const shared = ({ sharedCounts }: Project) => Object.fromEntries(sharedCounts!);
    expect(shared(addSources(project, [more]))).toMatchObject({ Paris: 4, fawr: 2 });
    expect(shared(addSources({ ...project, decisions: new Map() }, [more]))).toMatchObject({ paris: 4, fawr: 2 });
  });
});

describe('removeSource', () => {
  const secret = text('secret', 'Mae Megan yn y llyfr. Mae Paris yn fawr.', false);
  const other = text('other', 'Mae hen lyfr yn y ty.', false);
  /** All three texts, of which only the first two are at hand. */
  const partly = (): Project => {
    const project = reopened(addSources(createProject(welsh), [letters, secret, other]));
    return { ...project, sources: project.sources.map((source) => ({ ...source, text: [letters, secret].find(({ id }) => id === source.id)?.text })) };
  };

  test('takes the words of the text out of the counts that came with the project', () => {
    const left = removeSource(partly(), secret.id);
    expect(counts(left)).toEqual(counts(addSources(createProject(welsh), [letters, other])));
    expect(counts(left)).not.toHaveProperty('Megan');
    expect(counts(removeSource(left, letters.id))).toEqual(counts(addSources(createProject(welsh), [other])));
    expect(counts(reopened(left))).toEqual(counts(left));
  });

  test('leaves the counts as they are when nobody can say which words were in the text', () => {
    const left = removeSource(partly(), other.id);
    expect(left.sources.map(({ id }) => id)).toEqual([letters.id, secret.id]);
    expect(counts(left)).toEqual(counts(addSources(createProject(welsh), [letters, secret])));

    const project = reopened(addSources(createProject(welsh), [letters, secret]));
    expect(removeSource(project, secret.id).sharedCounts).toEqual(project.sharedCounts);
  });

  test('has no words left when the last text goes', () => {
    const project = { ...addSources(createProject(welsh), [story]), sharedCounts: new Map([['hen', 9]]) };
    expect(counts(removeSource(project, story.id))).toEqual({});
  });
});
