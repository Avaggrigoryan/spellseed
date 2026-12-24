import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createChecker } from '@spellseed/checker';
import { buildLexicon, compileDictionary, projectFromFiles, readZip, wordStates } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { allPackages, type PackageInput } from '../src/index.ts';

/** From a project folder to the packages, with nothing in between made up. */

const root = join(import.meta.dirname, '../../../spec/examples/talori-mini');
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry): [string, string] => {
  const path = join(entry.parentPath, entry.name);
  return [relative(root, path).split(sep).join('/'), readFileSync(path, 'utf8')];
});
const project = projectFromFiles(new Map(files));
const lexicon = buildLexicon(project);
const input: PackageInput = {
  project, lexicon, compiled: compileDictionary(project, lexicon, wordStates(project, lexicon, [])), report: project.report!, date: '2026-05-04',
};
const packages = new Map(allPackages(input).map((file) => [file.name.split('.').at(-1)!, file]));
const text = (extension: string): string => new TextDecoder().decode(packages.get(extension)!.bytes);

const ACCEPTED = [
  'Talori', 'isul', 'isular', 'kemi', 'kemiler', 'lumi', 'lumiler', 'mira', 'ne', 'ona', 'paz', 'rada', 'radalar',
  'sevan', 'sevankan', 'sevanlar', 'tolu', 'tolukan', 'tolular', 've',
];

describe('the example project', () => {
  it.each(['oxt', 'xpi', 'zip'])('becomes a .%s whose dictionary knows exactly the right words', (extension) => {
    const inside = [...readZip(packages.get(extension)!.bytes)];
    const file = (ending: string): string => new TextDecoder().decode(inside.find(([path]) => path.endsWith(ending))![1]);
    const { check } = createChecker(file('.aff'), file('.dic'));
    expect([...ACCEPTED, 'Tolular', 'KEMI', 'kemi-lumi'].filter((word) => !check(word))).toEqual([]);
    // Refused, left open, excepted, refused for the pattern, never confirmed.
    expect(['sevna', 'isulkan', 'radakan', 'radaler', 'isullar', 'talori', 'kemi-xyz'].filter(check)).toEqual([]);
  });

  it('becomes lists with the same words', () => {
    expect(text('txt').trimEnd().split('\n')).toEqual(ACCEPTED);
    const keyman = new Map(text('tsv').split('\n').filter((line) => line !== '' && !line.startsWith('#')).map((line) => line.split('\t') as [string, string]));
    expect([...keyman.keys()]).toEqual(ACCEPTED);
    expect(['ona', 'tolu', 'tolular', 'Talori', 'sevankan'].map((word) => keyman.get(word))).toEqual(['12', '6', '2', '2', '']);
  });

  it('is called a draft everywhere, because it is far too small', () => {
    expect([...packages.values()].map(({ name }) => name).filter((name) => !name.includes('-draft.'))).toEqual([]);
    expect(text('html')).toContain('<strong>Draft</strong>');
    expect(text('tsv')).toContain('# DRAFT.');
  });
});
