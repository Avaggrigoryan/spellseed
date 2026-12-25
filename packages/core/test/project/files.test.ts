import { createChecker } from '@spellseed/checker';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { createProject } from '../../src/project/create.ts';
import { ProjectError, type ProjectErrorCode } from '../../src/project/errors.ts';
import { isProjectPath, packProject, projectFromFiles, projectToFiles, unpackProject } from '../../src/project/files.ts';
import { readZip, writeZip } from '../../src/project/zip.ts';
import { suspicion, wordStates } from '../../src/review/index.ts';
import { buildLexicon } from '../../src/text/lexicon.ts';
import type { Decision, LanguageSettings, Pattern, Project } from '../../src/types.ts';
import { compareWords } from '../../src/util.ts';
import { decide, plural, sample, source, turkish } from './fixtures.ts';

function problem(run: () => unknown): Pick<ProjectError, 'code' | 'path' | 'line'> | 'no error' {
  try {
    run();
    return 'no error';
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error;
    const { code, path, line } = error;
    return { code, ...(path === undefined ? {} : { path }), ...(line === undefined ? {} : { line }) };
  }
}

const changed = (path: string, text: string): Map<string, string> => projectToFiles(sample()).set(path, text);

describe('projectToFiles', () => {
  it('writes the files the specification describes, sorted', () => {
    const files = projectToFiles(sample());
    expect([...files.keys()]).toEqual([
      'patterns/plural.json', 'patterns/plural.tsv', 'report.json', 'spellseed.json', 'texts/masal.txt', 'words.tsv',
    ]);
    expect(files.get('words.tsv')).toBe([
      'word\tverdict\tnosuggest\tfix\tby\tat\tnote',
      '\\-ki\tyes\t1',
      'acaba\tlater\t\t\t\t\task\\tgrandmother\\nabout "this" \\\\ that',
      'evlre\tno\t\tevler',
      'ışık\tyes\t\t\tAyşe\t2026-02-01',
      '',
    ].join('\n'));
    expect(files.get('patterns/plural.tsv')).toBe('word\tverdict\texcept\tvia\nev\tyes\ngöl\tyes\t1\tbulk\nkitap\tno\n');
    expect(files.get('texts/masal.txt')).toBe('Ev göl ışık.\nEvler acaba.\n');
    expect(files.get('patterns/plural.json')).toBe(`{
  "name": "plural -ler",
  "example": {
    "base": "ev",
    "forms": [
      "evler",
      "evde"
    ]
  },
  "ops": [
    {
      "suf": {
        "strip": "",
        "add": "ler"
      },
      "label": "more than one"
    },
    {
      "suf": {
        "strip": "",
        "add": "de"
      }
    }
  ],
  "enabled": true
}
`);
  });

  it('keeps confirmed letters, sorted and each once', () => {
    const project = { ...sample(), language: { ...sample().language, knownLetters: ['x', 'ẹ\u0301', 'q', 'x'] } };
    expect(unpackProject(packProject(project)).language.knownLetters).toEqual(['q', 'x', 'ẹ\u0301']);
    expect(unpackProject(packProject(sample())).language).not.toHaveProperty('knownLetters');
  });

  it('gives the same bytes whatever order things were added in', () => {
    const project = sample();
    const other: Project = {
      ...project,
      info: { version: '0.1.0', licence: 'CC-BY-4.0', authors: ['Ayşe', 'İbrahim'], description: '', title: 'Deneme sözlüğü' },
      decisions: new Map([...project.decisions].reverse()),
      patterns: [{ ...plural, members: [...plural.members].reverse() }],
    };
    expect(packProject(other)).toEqual(packProject(project));
  });

  it('never writes a private text, but shares its words so that the dictionary can still be built', () => {
    const project = createProject(turkish);
    project.sources = [source('acik', 'ev ev göl'), source('gizli', 'Sır sır ev, ışık.', { shareText: false })];
    const files = projectToFiles(project);
    expect(files.has('texts/gizli.txt')).toBe(false);
    expect([...files.values()].join('\n')).not.toContain('Sır sır');
    expect(files.get('counts.tsv')).toBe('word\tcount\nev\t3\ngöl\t1\nsır\t2\nışık\t1\n');

    const opened = projectFromFiles(files);
    expect(opened.sources.map((s) => s.text)).toEqual(['ev ev göl', undefined]);
    const count = (p: Project): object => Object.fromEntries(buildLexicon(p).entries.map((e) => [e.word, e.count]));
    expect(count(opened)).toEqual(count(project));
    // Saving what was opened must not lose or double anything.
    expect(projectToFiles(opened)).toEqual(files);
  });

  it('can leave out all texts, and uses the word list it is given', () => {
    const project = sample();
    const files = projectToFiles(project, { texts: false, lexicon: buildLexicon(project) });
    expect([...files.keys()].filter((path) => path.startsWith('texts/'))).toEqual([]);
    expect(files.get('counts.tsv')).toBe('word\tcount\nacaba\t1\nev\t1\nevler\t1\ngöl\t1\nışık\t1\n');
  });

  it('shares a word in the capitals that somebody said yes to, for the counts say nothing else about them', () => {
    const project = decide(createProject(turkish), { word: 'Lagos', verdict: 'yes' }, { word: 'ev', verdict: 'no' });
    project.sources = [source('gizli', 'Lagos büyük. Lagos güzel. Lagos uzak. Ev ev.', { shareText: false })];
    const files = projectToFiles(project);
    expect(files.get('counts.tsv')).toBe('word\tcount\nLagos\t3\nbüyük\t1\nev\t2\ngüzel\t1\nuzak\t1\n');
    const opened = projectFromFiles(files);
    const passing = (from: Project) => {
      const lexicon = buildLexicon(from);
      const { aff, dic } = compileDictionary(from, lexicon, wordStates(from, lexicon, suspicion(lexicon, from.language)));
      const checker = createChecker(aff, dic);
      return ['Lagos', 'lagos', 'LAGOS', 'ev'].filter((word) => checker.check(word));
    };
    expect(passing(project)).toEqual(['Lagos', 'LAGOS']);
    expect(passing(opened)).toEqual(passing(project));
  });

  it('writes no counts when every text is there', () => {
    expect(projectToFiles(sample()).has('counts.tsv')).toBe(false);
  });

  it('defuses everything a spreadsheet would take for a formula, and reads it back unchanged', () => {
    const notes = ['=HYPERLINK("http://x")', '+1', '-1', '@SUM(A1)', '"quoted', '\\=x', '\ttab'];
    const project = decide(createProject(turkish), ...notes.map((note, i): Decision => ({ word: `w${i}`, verdict: 'yes', note })));
    const files = projectToFiles(project);
    for (const line of files.get('words.tsv')!.split('\n').slice(1, -1)) expect(line.split('\t').at(-1)).toMatch(/^\\/);
    expect(projectFromFiles(files).decisions).toEqual(project.decisions);
  });

  it('refuses two things with one id', () => {
    const project = createProject(turkish);
    project.sources = [source('a', 'x'), source('a', 'y')];
    expect(problem(() => projectToFiles(project))).toEqual({ code: 'bad-id' });
  });
});

describe('a project that is saved and opened again', () => {
  const word = fc.string({ unit: 'grapheme', minLength: 1, maxLength: 12 }).map((w) => w.normalize('NFC'));
  const text = fc.string({ unit: 'binary', maxLength: 30 });
  const id = fc.string({ unit: 'grapheme-composite', minLength: 1, maxLength: 6 });
  const decision = fc.record({
    word,
    verdict: fc.constantFrom('yes' as const, 'no' as const, 'later' as const),
    noSuggest: fc.constant(true as const),
    fix: word,
    by: text.filter((s) => s !== ''),
    note: text.filter((s) => s !== ''),
  }, { requiredKeys: ['word', 'verdict'], noNullPrototype: true });
  const edge = fc.record({ strip: fc.oneof(fc.constant(''), word), add: fc.oneof(fc.constant(''), word) }, { noNullPrototype: true });
  const pattern: fc.Arbitrary<Pattern> = fc.record({
    id,
    name: text,
    example: fc.record({ base: word, forms: fc.array(word, { maxLength: 3 }) }, { noNullPrototype: true }),
    ops: fc.array(fc.record({ pre: edge, suf: edge }, { noNullPrototype: true }), { maxLength: 4 }),
    members: fc.uniqueArray(fc.record({
      word, verdict: fc.constantFrom('yes' as const, 'no' as const), except: fc.uniqueArray(fc.nat(3), { maxLength: 3 }).map((x) => x.sort()),
    }, { noNullPrototype: true }), { selector: (m) => m.word, maxLength: 5 }),
    enabled: fc.boolean(),
  }, { noNullPrototype: true });

  it('is the same project', async () => {
    await fc.assert(fc.property(
      fc.array(decision, { maxLength: 8 }),
      fc.uniqueArray(pattern, { selector: (p) => p.id, maxLength: 3 }),
      fc.uniqueArray(fc.tuple(id, text), { selector: ([i]) => i, maxLength: 3 }),
      fc.dictionary(word, fc.integer({ min: 1, max: 1e9 }), { maxKeys: 5 }),
      (decisions, patterns, texts, counts) => {
        const project = decide(createProject(turkish), ...decisions);
        project.patterns = [...patterns]
          .sort((a, b) => compareWords(a.id, b.id))
          .map((p) => ({ ...p, members: [...p.members].sort((a, b) => compareWords(a.word, b.word)) }));
        // A byte-order mark is not part of a text, so it is not expected to survive.
        project.sources = texts.map(([i, t]) => source(i, t.replace(/^\uFEFF+/, '')));
        if (texts.length === 0 && Object.keys(counts).length > 0) project.sharedCounts = new Map(Object.entries(counts));
        expect(unpackProject(packProject(project))).toEqual(project);
      },
    ), { numRuns: 300 });
  });

  it.each<[string, LanguageSettings, string[]]>([
    ['Hawaiian ʻokina as a letter', { ...turkish, tag: 'haw', casing: 'default', wordChars: 'ʻ', edgeChars: 'ʻ', apostrophe: 'ʻ' }, ['ʻōlelo', 'Hawaiʻi']],
    ['Armenian', { ...turkish, tag: 'hy', casing: 'default', ignoreChars: '՛՜՞', apostrophe: null }, ['և', 'Հայաստան', 'մեծ']],
    ['Arabic script', { ...turkish, tag: 'az-Arab', casing: 'none', direction: 'rtl', ignoreChars: 'ًٌٍ' }, ['آذربایجان', 'می‌خواهم']],
    ['Adlam, outside the BMP', { ...turkish, tag: 'ff-Adlm', direction: 'rtl', casing: 'default' }, ['𞤆𞤵𞤤𞤢𞤪', '𞤀𞤣𞤤𞤢𞤥']],
    ['no apostrophe rule at all', { ...turkish, apostrophe: null }, ["n'est"]],
  ])('keeps %s', (_, language, words) => {
    const project = decide(createProject(language), ...words.map((w): Decision => ({ word: w, verdict: 'yes' })));
    const opened = unpackProject(packProject(project));
    expect(opened.language).toEqual(language);
    expect([...opened.decisions.keys()]).toEqual([...words].sort(compareWords));
  });

  it('carries along everything a newer 1.x version may have added', () => {
    const files = projectToFiles(sample());
    const main = JSON.parse(files.get('spellseed.json')!);
    main.version = '1.7';
    main.zeta = { b: 1, a: [2] };
    main.alpha = 'new';
    main.language.dialect = 'x';
    main.sources[0].year = 1931;
    main.info.keywords = ['a'];
    files.set('spellseed.json', JSON.stringify(main));
    files.set('patterns/plural.json', files.get('patterns/plural.json')!.replace('{', '{ "colour": "blue",'));
    files.set('words.tsv', 'word\tregion\tverdict\nev\tcoast\tyes\n');

    files.set('patterns/plural.tsv', 'word\tdialect\tverdict\nev\tcoast\tyes\ngül\t\tno\n');

    const again = projectToFiles(structuredClone(projectFromFiles(files)));
    expect(again.get('patterns/plural.tsv')).toBe('word\tverdict\texcept\tvia\tdialect\nev\tyes\t\t\tcoast\ngül\tno\n');
    const saved = JSON.parse(again.get('spellseed.json')!);
    expect(saved).toEqual(main);
    expect(Object.keys(saved)).toEqual(['format', 'version', 'language', 'info', 'clean', 'review', 'sources', 'alpha', 'zeta']);
    expect(JSON.parse(again.get('patterns/plural.json')!).colour).toBe('blue');
    expect(again.get('words.tsv')).toBe('word\tverdict\tnosuggest\tfix\tby\tat\tnote\tregion\nev\tyes\t\t\t\t\t\tcoast\n');
  });
});

describe('projectFromFiles', () => {
  it('needs little more than a language', () => {
    const project = projectFromFiles(new Map([
      ['spellseed.json', '{"format":"spellseed-project","version":"1.0","language":{"tag":"cy","name":"Cymraeg"}}'],
    ]));
    expect(project).toEqual({ ...createProject({ ...turkish, tag: 'cy', name: 'Cymraeg', casing: 'default', englishName: undefined }), info: {
      title: '', description: '', authors: [], licence: '', version: '0.1.0',
    } });
  });

  it('copes with Windows line ends, byte-order marks and decomposed accents', () => {
    const files = new Map([...projectToFiles(sample())].map(([path, text]) =>
      [path, path.startsWith('texts/') ? text : `\uFEFF${text.replaceAll('\n', '\r\n').normalize('NFD')}`] as const));
    const { decisions, patterns } = projectFromFiles(files);
    // Words have one form; what people write about them stays as it is.
    const expected = decide(sample(), { ...sample().decisions.get('ışık')!, by: 'Ayşe'.normalize('NFD') });
    expect(decisions).toEqual(expected.decisions);
    expect(patterns).toEqual([plural]);
  });

  it('settles words that a line-by-line git merge left twice', () => {
    const project = projectFromFiles(changed('words.tsv', [
      'word\tverdict\tnosuggest\tfix\tby\tat\tnote',
      'ev\tlater', 'ev\tyes\t\t\tAyşe',
      'göl\tyes\t\t\tAyşe\t2026-01-02', 'göl\tno\t\tgül\tİbrahim', '',
    ].join('\n')));
    expect(project.decisions.get('ev')).toEqual({ word: 'ev', verdict: 'yes', by: 'Ayşe' });
    expect(project.decisions.get('göl')).toEqual({
      word: 'göl', verdict: 'later', note: 'Two copies disagree: yes [Ayşe, 2026-01-02] / no (gül) [İbrahim]',
    });
  });

  it.each<[string, () => unknown, object]>([
    ['an empty folder', () => projectFromFiles(new Map()), { code: 'not-a-project' }],
    ['another JSON file', () => projectFromFiles(changed('spellseed.json', '{"name":"x"}')), { code: 'not-a-project', path: 'spellseed.json' }],
    ['a future major version', () => projectFromFiles(changed('spellseed.json', '{"format":"spellseed-project","version":"2.0"}')), { code: 'newer-version', path: 'spellseed.json' }],
    ['a version that is no version', () => projectFromFiles(changed('spellseed.json', '{"format":"spellseed-project","version":1}')), { code: 'bad-value', path: 'spellseed.json' }],
    ['broken JSON', () => projectFromFiles(changed('spellseed.json', '{')), { code: 'bad-json', path: 'spellseed.json' }],
    ['a list instead of an object', () => projectFromFiles(changed('patterns/plural.json', '[]')), { code: 'bad-json', path: 'patterns/plural.json' }],
    ['no language', () => projectFromFiles(changed('spellseed.json', '{"format":"spellseed-project","version":"1.0"}')), { code: 'bad-value', path: 'spellseed.json' }],
    ['an unknown verdict', () => projectFromFiles(changed('words.tsv', 'word\tverdict\nev\tyes\ngöl\tmaybe\n')), { code: 'bad-table', path: 'words.tsv', line: 3 }],
    ['a table without header', () => projectFromFiles(changed('words.tsv', 'ev\tyes\n')), { code: 'bad-table', path: 'words.tsv', line: 1 }],
    ['too many cells', () => projectFromFiles(changed('words.tsv', 'word\tverdict\nev\tyes\tx\n')), { code: 'bad-table', path: 'words.tsv', line: 2 }],
    ['a count that is no number', () => projectFromFiles(changed('counts.tsv', 'word\tcount\nev\t1e3\n')), { code: 'bad-table', path: 'counts.tsv', line: 2 }],
    ['git markers in a table', () => projectFromFiles(changed('words.tsv', 'word\tverdict\n<<<<<<< HEAD\nev\tyes\n=======\nev\tno\n>>>>>>> b\n')), { code: 'git-conflict', path: 'words.tsv', line: 2 }],
    ['git markers in JSON', () => projectFromFiles(changed('spellseed.json', '{\n<<<<<<< HEAD\n}')), { code: 'git-conflict', path: 'spellseed.json', line: 2 }],
    ['a pattern file with a strange name', () => projectFromFiles(changed('patterns/A b.json', '{}')), { code: 'bad-id', path: 'patterns/A b.json' }],
  ])('explains %s', (_, run, expected) => {
    expect(problem(run)).toEqual(expected);
  });

  it('is not confused by keys that mean something to JavaScript', () => {
    const project = projectFromFiles(new Map([
      ['spellseed.json', '{"format":"spellseed-project","version":"1.0","language":{"tag":"cy","name":"x","__proto__":{"casing":"turkic"}},"__proto__":{"polluted":true}}'],
      ['words.tsv', 'word\tverdict\t__proto__\tnoSuggest\n__proto__\tyes\tx\tx\nconstructor\tno\n'],
    ]));
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(project.language.casing).toBe('default');
    expect([...project.decisions.values()]).toEqual([{ word: '__proto__', verdict: 'yes' }, { word: 'constructor', verdict: 'no' }]);
  });

  it('never fails with anything but a ProjectError, whatever the JSON holds', async () => {
    await fc.assert(fc.property(fc.json(), fc.constantFrom('language', 'info', 'clean', 'review', 'sources'), (json, key) => {
      const main = JSON.parse(projectToFiles(sample()).get('spellseed.json')!);
      main[key] = JSON.parse(json);
      problem(() => projectToFiles(projectFromFiles(changed('spellseed.json', JSON.stringify(main)))));
    }), { numRuns: 500 });
  });
});

describe('unpackProject', () => {
  it('finds a project that was zipped together with its folder, and ignores the rest', () => {
    const files = [...projectToFiles(sample())].map(([path, text]) => [`my-words-main/${path}`, text] as const);
    const zip = writeZip([...files, ['my-words-main/README.md', '# hi'], ['my-words-main/photo.jpg', new Uint8Array([0xff, 0xd8])]]);
    expect(projectToFiles(unpackProject(zip))).toEqual(projectToFiles(sample()));
  });

  it('says so when there is no project inside', () => {
    expect(() => unpackProject(writeZip([['notes.txt', 'x']]))).toThrow('This zip file holds no Spellseed project.');
  });

  it('packs exactly the files of the folder', () => {
    const unpacked = readZip(packProject(sample()));
    expect(new Map([...unpacked].map(([k, v]) => [k, new TextDecoder().decode(v)]))).toEqual(projectToFiles(sample()));
  });
});

it('isProjectPath knows our files from others in the same folder', () => {
  const ours = ['spellseed.json', 'words.tsv', 'counts.tsv', 'report.json', 'patterns/plural.json', 'patterns/plural.tsv', 'texts/a%2Eb.txt'];
  const others = ['README.md', '.git/config', 'texts/notes.md', 'texts/Notes.txt', 'patterns/a/b.json', 'sub/words.tsv', 'patterns/plural.txt'];
  expect([...ours, ...others].filter(isProjectPath)).toEqual(ours);
});
