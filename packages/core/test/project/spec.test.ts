import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildLexicon, compileDictionary, measure, projectFromFiles, projectToFiles, validateProject, wordStates } from '../../src/index.ts';
import { sample } from './fixtures.ts';

/** The published specification in spec/ and the code have to say the same. */

const SPEC = join(import.meta.dirname, '../../../../spec');
const readJson = (path: string): any => JSON.parse(readFileSync(join(SPEC, path), 'utf8'));

function readFolder(name: string): Map<string, string> {
  const root = join(SPEC, 'examples', name);
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return new Map(files.map((file) => {
    const path = join(file.parentPath, file.name);
    return [relative(root, path).split(sep).join('/'), readFileSync(path, 'utf8')];
  }));
}

const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
const schemas = {
  main: ajv.compile(readJson('spellseed.schema.json')),
  pattern: ajv.compile(readJson('pattern.schema.json')),
  report: ajv.compile(readJson('report.schema.json')),
  differences: ajv.compile(readJson('differences.schema.json')),
};
const schemaOf = (path: string): ValidateFunction =>
  path === 'spellseed.json' ? schemas.main : path === 'report.json' ? schemas.report : path === 'differences.json' ? schemas.differences : schemas.pattern;
const problems = (validate: ValidateFunction, value: unknown): string[] =>
  validate(value) ? [] : validate.errors!.map(({ instancePath, message }) => `${instancePath} ${message}`);

function schemaProblems(files: ReadonlyMap<string, string>): string[] {
  return [...files].filter(([path]) => path.endsWith('.json')).flatMap(([path, text]) =>
    problems(schemaOf(path), JSON.parse(text)).map((problem) => `${path}: ${problem}`));
}

describe.each(['talori-mini', 'talori-mini-private'])('the example %s', (name) => {
  const files = readFolder(name);

  it('follows the schemas', () => {
    expect([...files.keys()].filter((path) => path.endsWith('.json'))).toHaveLength(5);
    expect(schemaProblems(files)).toEqual([]);
  });

  it('has nothing to complain about, and is written again byte for byte', () => {
    const project = projectFromFiles(files);
    expect(validateProject(project)).toEqual([]);
    const again = projectToFiles(project);
    expect([...again.keys()].sort()).toEqual([...files.keys()].sort());
    for (const [path, text] of again) expect(text, path).toBe(files.get(path));
  });
});

describe('the example talori-mini', () => {
  it('gets the report card that is beside it, as spec/report-card.md promises', () => {
    const project = projectFromFiles(readFolder('talori-mini'));
    const lexicon = buildLexicon(project);
    expect(measure(project, lexicon, wordStates(project, lexicon, []))).toEqual(project.report);
  });

  it('makes the same dictionary without the private text', () => {
    const [open, hidden] = ['talori-mini', 'talori-mini-private'].map((name) => {
      const project = projectFromFiles(readFolder(name));
      const lexicon = buildLexicon(project);
      const { aff, dic } = compileDictionary(project, lexicon, wordStates(project, lexicon, []));
      return { dic, words: lexicon.entries.map(({ word, count }) => `${word} ${count}`).sort(), aff: aff.length > 0 };
    });
    expect(hidden).toEqual(open);
    expect(readFolder('talori-mini-private').has('texts/market.txt')).toBe(false);
  });
});

describe('the schemas', () => {
  it('accept every project the program writes', async () => {
    const line = fc.string({ unit: 'grapheme', maxLength: 12 });
    await fc.assert(fc.property(
      fc.record(
        { title: line, description: line, licence: line, version: line, authors: fc.array(line), homepage: line, addonId: line },
        { noNullPrototype: true, requiredKeys: ['title', 'description', 'licence', 'version', 'authors'] },
      ),
      fc.record({ strip: line, add: line }, { noNullPrototype: true }),
      fc.array(fc.nat(99)), fc.option(line, { nil: undefined }), fc.option(line),
      (info, edit, lines, permission, apostrophe) => {
        const project = sample();
        project.info = info;
        project.language = { ...project.language, apostrophe };
        project.clean = { ...project.clean, replacements: [{ from: 'a', to: info.title }], excludedLines: lines.map((n) => `${info.title}:${n + 1}`) };
        project.sources = project.sources.map((source) => ({ ...source, ...(permission === undefined ? {} : { permission }) }));
        project.patterns = project.patterns.map((pattern) => ({ ...pattern, ops: [{ pre: edit, suf: { strip: '', add: '' } }] }));
        // A line key needs an id before the colon.
        if (info.title === '') project.clean.excludedLines = [];
        expect(schemaProblems(projectToFiles(project))).toEqual([]);
      },
    ));
  });

  const main = readJson('examples/talori-mini/spellseed.json');
  const report = readJson('examples/talori-mini/report.json');
  const pattern = readJson('examples/talori-mini/patterns/plural-lar.json');

  it.each<[string, ValidateFunction, unknown, string]>([
    ['another format', schemas.main, { ...main, format: 'x' }, '/format must be equal to constant'],
    ['a newer major version', schemas.main, { ...main, version: '2.0' }, '/version must match pattern "^1\\.[0-9]+$"'],
    ['no name', schemas.main, { ...main, language: { tag: 'cy' } }, "/language must have required property 'name'"],
    ['a text inside the main file', schemas.main, { ...main, sources: [{ id: 'a', text: 'x' }] }, '/sources/0/text boolean schema is false'],
    ['a hash that is none', schemas.main, { ...main, sources: [{ id: 'a', sha256: 'XYZ' }] }, '/sources/0/sha256 must match pattern "^([0-9a-f]{64})?$"'],
    ['line numbers from 0', schemas.main, { ...main, clean: { excludedLines: ['river:0'] } }, '/clean/excludedLines/0 must match pattern "^[\\s\\S]+:[1-9][0-9]*$"'],
    ['a pattern without example', schemas.pattern, { ...pattern, example: undefined }, " must have required property 'example'"],
    ['an edit that is not text', schemas.pattern, { ...pattern, ops: [{ suf: { add: 1 } }] }, '/ops/0/suf/add must be string'],
    ['a share above 1', schemas.report, { ...report, typosCaught: 1.5 }, '/typosCaught must be <= 1'],
    ['differences that are no list', schemas.differences, { differences: {} }, '/differences must be array'],
    ['an unknown grade', schemas.report, { ...report, grade: 'good' }, '/grade must be equal to one of the allowed values'],
  ])('refuse %s', (_, validate, value, problem) => {
    expect(problems(validate, JSON.parse(JSON.stringify(value)))).toEqual([problem]);
  });

  it('let unknown keys through, because readers have to keep them', () => {
    expect(problems(schemas.main, { ...main, colour: 'blue', language: { ...main.language, dialect: 'river' } })).toEqual([]);
  });
});

describe('spec/project-format.md', () => {
  const text = readFileSync(join(SPEC, 'project-format.md'), 'utf8');

  it('shows the file names the program uses', async () => {
    const { fileNameForId } = await import('../../src/project/ids.ts');
    const rows = [...text.matchAll(/^\| `([^`]+)` \| `([^`]+)\.txt` \|$/gm)].map(([, id, file]) => [id!, file!]);
    expect(rows).toHaveLength(4);
    expect(rows.map(([id]) => fileNameForId(id!))).toEqual(rows.map(([, file]) => file));
  });

  it('gives the default of every setting as the schema does', () => {
    const { properties } = readJson('spellseed.schema.json') as { properties: Record<string, any> };
    for (const part of ['language', 'info', 'clean', 'review'] as const) {
      const start = text.indexOf(`### \`${part}\``);
      const table = text.slice(start, text.indexOf('\n##', start));
      for (const [key, schema] of Object.entries(properties[part].properties as Record<string, any>)) {
        const cells = new RegExp(`^\\| \`${key}\` \\|([^|]*)\\|([^|]*)\\|`, 'm').exec(table);
        expect(cells, `${part}.${key}`).not.toBeNull();
        if ('default' in schema) expect(cells![2]!.trim(), `${part}.${key}`).toBe(`\`${JSON.stringify(schema.default)}\``);
      }
    }
  });
});

describe('the defaults in the schema', () => {
  it('are the ones a project gets when it says nothing', () => {
    const bare = projectFromFiles(new Map([['spellseed.json', JSON.stringify({ format: 'spellseed-project', version: '1.0', language: { tag: 'cy', name: 'Cymraeg' } })]])) as any;
    const { properties } = readJson('spellseed.schema.json') as { properties: Record<string, any> };
    for (const part of ['language', 'info', 'clean', 'review']) {
      for (const [key, schema] of Object.entries(properties[part].properties as Record<string, any>)) {
        expect(bare[part][key], `${part}.${key}`).toEqual(schema.default ?? (part === 'language' && key === 'name' ? 'Cymraeg' : key === 'tag' ? 'cy' : undefined));
      }
    }
  });
});
