import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildLexicon, compileDictionary, exampleProject, exampleTeaching, projectFromFiles, readZip, suspicion, unpackProject, wordStates,
} from '@spellseed/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { cli, data, put, SAMPLES, scratch } from './helpers.ts';

const folder = scratch();
const file = (...parts: string[]): string => path.join(folder, ...parts);
const read = (...parts: string[]): string => readFileSync(file(...parts), 'utf8');

describe('new', () => {
  it('fills in what is known about a language', async () => {
    expect((await data(folder, ['new', 'cy', '--language', 'cy', '--author', 'A', '--author', 'B', '--licence', 'CC0-1.0', '--title', 'Geiriadur'])).language)
      .toMatchObject({ tag: 'cy', name: 'Cymraeg', englishName: 'Welsh', direction: 'ltr' });
    expect(JSON.parse(read('cy/spellseed.json')).info).toMatchObject({ title: 'Geiriadur', authors: ['A', 'B'], licence: 'CC0-1.0' });
  });

  it('takes the name people give their language', async () => {
    expect((await data(folder, ['new', 'x.spellseed', '--language', 'mis-x-talori', '--name', 'Talori'])).language.name).toBe('Talori');
    expect(unpackProject(readFileSync(file('x.spellseed'))).language.name).toBe('Talori');
  });

  it('says when a language does not suit the program', async () => {
    const { code, out } = await cli(folder, ['new', 'km', '--language', 'km']);
    expect(code).toBe(0);
    expect(out.replace(/\s+/g, ' ')).toContain('usually written without spaces between words');
    expect((await cli(folder, ['new', 'yy', '--language', 'yo'])).out).not.toContain('without spaces');
  });

  it('needs a language it can understand', async () => {
    expect(await cli(folder, ['new', 'z'])).toMatchObject({ code: 2, err: expect.stringContaining('Which language') as string });
    expect(await cli(folder, ['new', 'z', '--language', 'not a tag'])).toMatchObject({ code: 2, err: expect.stringContaining('not a language tag') as string });
    expect(existsSync(file('z'))).toBe(false);
  });
});

describe('add', () => {
  beforeAll(async () => {
    mkdirSync(file('in/more'), { recursive: true });
    put(folder, 'in/one.txt', SAMPLES.yo);
    put(folder, 'in/more/two.txt', 'Ìwé tuntun ni èyí. Ìwé yìí dára púpọ̀.\r\n');
    put(folder, 'in/photo.jpg', 'x');
    put(folder, 'latin.txt', Buffer.from('Caf\xe9 a th\xe9.', 'latin1'));
  });

  it.each(['folder', 'file.spellseed'])('takes files, folders and wildcards into a project that is a %s', async (project) => {
    await cli(folder, ['new', project, '--language', 'yo']);
    const { added, skipped, words } = await data(folder, ['add', project, 'in', '--author', 'Adé', '--licence', 'CC-BY-4.0']);
    expect(added.map(({ title }: { title: string }) => title)).toEqual(['two', 'one']);
    expect(skipped).toEqual([path.join('in', 'photo.jpg')]);
    expect(words).toBe(27);
    const again = await data(folder, ['add', project, 'in/*.txt']);
    expect([again.added, again.alreadyThere]).toEqual([[], [path.join('in', 'one.txt')]]);
    const { texts } = await data(folder, ['status', project]);
    expect(texts).toMatchObject([{ title: 'two', stored: true }, { title: 'one', stored: true }]);
  });

  it('keeps private texts out of the project, but not their words', async () => {
    await cli(folder, ['new', 'private', '--language', 'yo']);
    const { code, out } = await cli(folder, ['add', 'private', 'in/one.txt', '--private', '--permission', 'Ask first']);
    expect(code).toBe(0);
    expect(out.replace(/\s+/g, ' ')).toContain('The text itself is not in the project. The words in it are, in counts.tsv.');
    expect(existsSync(file('private/texts'))).toBe(false);
    expect(read('private/counts.tsv')).toContain('ẹ̀tọ́');
    expect(JSON.parse(read('private/spellseed.json')).sources[0]).toMatchObject({ shareText: false, permission: 'Ask first' });
    // The words of another text are added to those of the private one, not mixed up with them.
    const alone = await data(folder, ['status', 'private']);
    await cli(folder, ['add', 'private', 'in/more/two.txt']);
    expect((await data(folder, ['status', 'private'])).words).toBe(alone.words + 8);
  });

  it('writes no sentence of a private text into a table, unless somebody asks for it', async () => {
    await cli(folder, ['new', 'mixed', '--language', 'yo']);
    put(folder, 'secret.txt', 'Mo fẹ́ràn aṣọ pupa yìí.\n');
    put(folder, 'open.txt', 'Aṣọ dára.\n');
    await cli(folder, ['add', 'mixed', 'secret.txt', '--private']);
    await cli(folder, ['add', 'mixed', 'open.txt']);
    const said = async (...more: string[]) => {
      const { out } = await cli(folder, ['words', 'mixed', '--text', 'secret.txt', '--export', 'mixed.tsv', '--force', ...more]);
      const rows = read('mixed.tsv').trim().split('\n').slice(1).map((line) => line.split('\t'));
      return { out: out.replace(/\s+/g, ' '), sentences: Object.fromEntries(rows.map(([word, , , sentence]) => [word, sentence])) };
    };
    const { out, sentences } = await said();
    expect(sentences).toMatchObject({ pupa: '', aṣọ: 'Aṣọ dára.', dára: 'Aṣọ dára.' });
    expect(out).toContain('4 words have no example, because they stand only in private texts.');
    const all = await said('--private-sentences');
    expect(all.sentences['pupa']).toBe('Mo fẹ́ràn aṣọ pupa yìí.');
    expect(all.out).not.toContain('private');
    const piped = await cli(folder, ['words', 'mixed', '--text', 'secret.txt', '--export', '-']);
    expect(piped.out).not.toContain('Mo fẹ́ràn');
    expect(piped.err).toContain('4 words have no example');
  });

  it('shows no control characters from a hostile project, in no kind of output', async () => {
    const evil = '\u001b]0;gotcha\u0007\u009b2J\u202e';
    mkdirSync(file('evil'));
    put(folder, 'evil/spellseed.json', JSON.stringify({ format: 'spellseed-project', version: '1.0', language: { tag: 'yo', name: `Yo${evil}` }, info: { title: evil } }));
    put(folder, 'evil/words.tsv', `word\tverdict\nile\tmaybe${evil}\n`);
    for (const more of [[], ['--json']]) {
      const { code, out, err } = await cli(folder, ['status', 'evil', ...more], { env: { SPELLSEED_DEBUG: '1' } });
      expect(code).toBe(3);
      expect(out + err).toContain('maybe');
      expect(out + err).not.toMatch(/(?!\n)[\p{Cc}\u202a-\u202e]/u);
    }
    put(folder, 'evil/words.tsv', `word\tverdict\tnote\nile\tyes\t${evil}\n`);
    for (const command of [['status', 'evil'], ['words', 'evil', '--yes'], ['words', 'evil', '--yes', '--json'], ['build', 'evil', '--out', 'evil-out']]) {
      const { out, err } = await cli(folder, command);
      expect(out + err, command.join(' ')).not.toMatch(/(?!\n)[\p{Cc}\u202a-\u202e]/u);
    }
  });

  it('asks how old files store their letters', async () => {
    await cli(folder, ['new', 'fr', '--language', 'fr']);
    const { code, err } = await cli(folder, ['add', 'fr', 'latin.txt']);
    expect(code).toBe(2);
    expect(err).toMatch(/windows-1252: Café a thé\./);
    expect((await data(folder, ['add', 'fr', 'latin.txt', '--encoding', 'windows-1252'])).added[0].words).toBe(3);
  });

  it('notices when the language tag stands for other letters', async () => {
    put(folder, 'crh.txt', SAMPLES['crh-Latn']);
    await cli(folder, ['new', 'crh', '--language', 'crh']);
    const { out } = await cli(folder, ['add', 'crh', 'crh.txt']);
    expect(out.replace(/\s+/g, ' ')).toContain('"crh" stands for Cyrillic letters, and most letters here are Latin.');
    expect(out).toContain('--language crh-Latn');
    expect((await data(folder, ['add', 'yy', 'in/one.txt'])).added[0].warnings).toEqual([]);
  });

  it.each([
    [['in/nothing.txt'], 'There is no in/nothing.txt.'],
    [['*.docx'], 'No file fits "*.docx".'],
    [['in/one.txt', 'in/more/two.txt', '--title', 'T'], '--title is for one text'],
    [['in/photo.jpg'], 'photo.jpg'],
  ])('changes nothing when %j cannot be read', async (args, message) => {
    const before = read('cy/spellseed.json');
    const { code, err } = await cli(folder, ['add', 'cy', ...args]);
    expect(code).toBeGreaterThan(1);
    expect(err.replace(/\s+/g, ' ')).toContain(message);
    expect(read('cy/spellseed.json')).toBe(before);
  });
});

describe('words', () => {
  beforeAll(async () => void (await cli(folder, ['example', 'talori'])));

  it('shows the most useful ones first, with why and where', async () => {
    const { code, out } = await cli(folder, ['words', 'talori', '--limit', '3']);
    expect(code).toBe(0);
    expect(out).toMatch(/^539 words waiting for an answer\n\n {2}bibalo {2}2 times\n {4}Manelu .* bibalo aivu\.\n/);
    expect(out).toContain('These are 3 of 539. To see more, add --limit 30');
    const suspicious = await data(folder, ['words', 'talori', '--order', 'suspicious', '--limit', '1']);
    expect(suspicious.words[0].reasons.length).toBeGreaterThan(0);
  });

  it('goes to a spreadsheet and back', async () => {
    expect((await cli(folder, ['words', 'talori', '--export', 'w.csv', '--limit', '4'])).code).toBe(0);
    expect((await cli(folder, ['words', 'talori', '--export', 'w.csv'])).code).toBe(2);
    const lines = read('w.csv').split('\r\n');
    expect(lines).toHaveLength(6);
    const filled = lines.map((line, i) => (i === 1 ? line.replace(/,,,$/, ',yes,,') : i === 2 ? line.replace(/,,,$/, ',,buruŋ,') : line));
    put(folder, 'w.csv', filled.join('\r\n'));
    const result = await data(folder, ['words', 'talori', '--import', 'w.csv', '--by', 'Mair']);
    // The correction accepts the right word too.
    expect(result).toMatchObject({ yes: 2, no: 1, empty: 2, problems: [] });
    expect(result.known.after).toBeGreaterThan(result.known.before);
    expect(read('talori/words.tsv')).toContain('\tMair\t2026-03-01');
    const [accepted, refused] = [await data(folder, ['words', 'talori', '--yes']), await data(folder, ['words', 'talori', '--no'])];
    expect(accepted.words.map(({ word }: { word: string }) => word)).toContain(lines[1]!.split(',')[0]);
    expect(refused.words).toMatchObject([{ word: lines[2]!.split(',')[0], correction: 'buruŋ' }]);
  });

  describe('with answers about one word in several capitals, and corrections of corrections', () => {
    const LISTS = ['yes', 'no', 'open'] as const;
    let before = '';
    const isAsBefore = async (args: string[], more?: Parameters<typeof cli>[2]) => {
      expect(await data(folder, ['words', 'many', ...args], more)).toMatchObject({ yes: 0, no: 0, later: 0, open: 0, problems: [] });
      expect(read('many/words.tsv')).toBe(before);
    };
    beforeAll(async () => {
      put(folder, 'many.txt', 'Eko kan. Mo rí Eko. Ó wà ní eko. Mo rí lagos. Mo rí lagos. Mo rí Lagos. A teh, a teh, a tteh, a the. Mo rí WhatsApp.');
      await cli(folder, ['new', 'many', '--language', 'yo']);
      await cli(folder, ['add', 'many', 'many.txt']);
      const rows = [
        'word verdict nosuggest fix by at note', 'Eko yes   Adé 2026-02-01 town', 'Lagos yes     name', 'WhatsApp later', 'bàtà yes 1',
        'kó later   Mair', 'lagos no  Lagos Adé', 'teh no  the Mair 2026-02-01 often', 'the no  thee', 'thee later', 'tteh no  teh',
      ];
      before = rows.map((row) => `${row.replaceAll(' ', '\t')}\n`).join('');
      put(folder, 'many/words.tsv', before);
      // Saved once by the program itself, the file is still just this.
      await cli(folder, ['add', 'many', put(folder, 'more.txt', 'Ìwé tuntun ni èyí.')]);
      expect(read('many/words.tsv')).toBe(before);
    });

    it.each(['tsv', 'csv'])('changes nothing when the tables come back as they were (.%s)', async (format) => {
      for (const list of LISTS) {
        await cli(folder, ['words', 'many', `--${list}`, '--export', `many-${list}.${format}`]);
        await isAsBefore(['--import', `many-${list}.${format}`]);
      }
      expect(read(`many-no.${format}`).split(/\r?\n/)).toHaveLength(6);
    });

    it('takes no correction, note or name away with a table or a list that has only words and answers', async () => {
      for (const list of LISTS) {
        const table = (await cli(folder, ['words', 'many', `--${list}`, '--export', '-'])).out;
        const rows = table.trimEnd().split('\n').map((line) => line.split('\t')).filter((cells) => cells[4] !== '');
        put(folder, 'two.tsv', rows.map((cells) => `${cells[0]}\t${cells[4]}\n`).join(''));
        await isAsBefore(['--import', 'two.tsv']);
        if (list !== 'open') await isAsBefore([list === 'yes' ? '--accept' : '--reject', '-'], { stdin: rows.slice(1).map(([word]) => word).join('\n') });
      }
    });
  });

  it('uses the good rows of a table and reports the others with exit code 1', async () => {
    put(folder, 'bad.tsv', 'word\tanswer\nhundi\tyes\nvordi\tdunno\n');
    const { code, out } = await cli(folder, ['words', 'talori', '--import', 'bad.tsv']);
    expect(code).toBe(1);
    expect(out).toContain('Line 3: The answer for vordi is "dunno".');
    expect(read('talori/words.tsv')).toMatch(/^hundi\tyes/m);
  });

  it('takes whole lists, also piped in', async () => {
    expect(await data(folder, ['words', 'talori', '--accept', '-'], { stdin: 'mirat\nserkat\t12\n' })).toMatchObject({ yes: 2 });
    put(folder, 'list.dic', '2\nkosha/12\nmirat\n');
    expect(await data(folder, ['words', 'talori', '--reject', 'list.dic'])).toMatchObject({ no: 2, changedTheirMind: ['mirat'] });
  });

  it('lists accepted words that are in no text', async () => {
    await cli(folder, ['words', 'talori', '--accept', '-'], { stdin: 'zuzuzu' });
    expect((await data(folder, ['words', 'talori', '--yes'])).words).toContainEqual(expect.objectContaining({ word: 'zuzuzu', count: 0, state: 'yes' }));
  });

  it('does not mix up what does not go together', async () => {
    for (const args of [['--yes', '--no'], ['--export', 'q.tsv', '--json'], ['--accept', 'list.dic', '--yes'], ['--order', 'random']]) {
      expect((await cli(folder, ['words', 'talori', ...args])).code).toBe(2);
    }
  });
});

describe('teach', () => {
  const [first] = exampleTeaching;

  it('shows similar words, and accepts them only when told to', async () => {
    await cli(folder, ['example', 'endings']);
    const args = ['teach', 'endings', first!.base, ...first!.forms];
    const shown = await data(folder, args);
    expect(shown).toMatchObject({ base: 'tala', isNew: true, accepted: [] });
    const words = shown.similar.map(({ word }: { word: string }) => word) as string[];
    expect(words.length).toBeGreaterThan(5);
    const before = (await data(folder, ['build', 'endings', '--format', 'hunspell'])).dictionary.accepts as number;
    const accepted = await data(folder, ['teach', 'endings', 'tala', '--accept-similar', '--except', words[0]!]);
    expect(accepted.accepted).toEqual(words.slice(1));
    expect((await data(folder, ['build', 'endings', '--format', 'hunspell'])).dictionary.accepts).toBeGreaterThan(before);
    expect(read('endings/patterns/tala.tsv')).toMatch(new RegExp(`^${words[0]}\tno`, 'm'));
    // Words that nobody looked at are no evidence that still others are similar.
    expect(accepted.next).toEqual([]);
    expect((await data(folder, args)).similar).toEqual(accepted.next);
  });

  it('takes answers about the words it is not sure about, and learns from them', async () => {
    await cli(folder, ['example', 'unsure']);
    const [, hevi] = exampleTeaching;
    const { out } = await cli(folder, ['teach', 'unsure', hevi!.base, ...hevi!.forms]);
    expect(out).toMatch(/words the program is not sure about, here are 12\n {2}kuperi /);
    const result = await data(folder, ['teach', 'unsure', 'hevi', '--also', 'nuri,poti', '--also', 'kuperi', '--except', 'tala,manomi']);
    expect(result.accepted).toEqual(['nuri', 'poti', 'kuperi']);
    expect(read('unsure/patterns/hevi.tsv').split('\n').filter((line) => !line.startsWith('hevi')).map((line) => line.split('\t').slice(0, 2).join(' ')))
      .toEqual(['word verdict', 'kuperi yes', 'manomi no', 'nuri yes', 'poti yes', 'tala no', '']);
    const offered = [...result.next, ...result.unsure].map(({ word }: { word: string }) => word);
    for (const word of ['nuri', 'poti', 'kuperi', 'tala', 'manomi']) expect(offered).not.toContain(word);
    expect((await cli(folder, ['teach', 'unsure', 'hevi', '--also', 'nuri', '--except', 'nuri'])).code).toBe(2);
  });

  it('suggests endings without a word, and forgets on request', async () => {
    const { suggestions } = await data(folder, ['teach', 'talori']);
    expect(suggestions.length).toBeGreaterThan(5);
    expect(suggestions[0].examples.length).toBeGreaterThan(0);
    expect((await cli(folder, ['teach', 'endings', 'tala', '--forget'])).code).toBe(0);
    expect(existsSync(file('endings/patterns/tala.json'))).toBe(false);
    expect((await cli(folder, ['teach', 'endings', 'tala', '--forget'])).code).toBe(2);
  });

  it('asks back when forms are missing or something is not a word', async () => {
    expect((await cli(folder, ['teach', 'endings', 'hevi'])).err).toContain('Which forms does hevi take?');
    expect((await cli(folder, ['teach', 'endings', 'hevi', 'two words'])).err).toContain('"two words" is not one word');
  });
});

describe('measure', () => {
  it('writes the report card into the project, and says whether the grade is reached', async () => {
    await cli(folder, ['example', 'graded']);
    const { code, out } = await cli(folder, ['measure', 'graded', '--min-grade', 'usable']);
    expect(code).toBe(1);
    expect(out).toContain('It is still a draft.');
    expect(out).toContain('This is below the grade that was asked for: usable.');
    expect(out.match(/~~/g)).toHaveLength(Number(/with (\d+) correct words underlined/.exec(out)![1]));
    expect((await cli(folder, ['measure', 'graded', '--min-grade', 'draft'])).code).toBe(0);
    const { report } = await data(folder, ['measure', 'graded']);
    expect(JSON.parse(read('graded/report.json'))).toEqual(report);
  });

  it('gives no grade for a little text, and nothing for none', async () => {
    const { report } = await data(folder, ['measure', 'folder', '--no-save']);
    expect(report.grade).toBe('not-enough-text');
    expect(existsSync(file('folder/report.json'))).toBe(false);
    expect((await cli(folder, ['measure', 'folder', '--min-grade', 'draft'])).code).toBe(1);
    await cli(folder, ['new', 'empty', '--language', 'cy']);
    expect(await cli(folder, ['measure', 'empty'])).toMatchObject({ code: 2, err: expect.stringContaining('There is no text to measure with.') as string });
  });

  it('counts a private text only when it is there, and says so', async () => {
    const alone = await cli(folder, ['measure', 'private', '--no-save']);
    expect(alone.out.replace(/\s+/g, ' ')).toContain('Measured without these private texts, which would change the numbers: one.');
    const { report, missingTexts } = await data(folder, ['measure', 'private', '--text', 'in/one.txt']);
    expect([report.textWords, missingTexts]).toEqual([27, []]);
    // The one who has the text measured it, so everybody else can go by that.
    expect(await data(folder, ['measure', 'private'])).toMatchObject({ fromProject: true, report });
    expect(existsSync(file('private/texts/one.txt'))).toBe(false);
    expect((await cli(folder, ['measure', 'private', '--text', 'latin.txt'])).code).toBe(2);
  });
});

describe('build', () => {
  const compile = (project: ReturnType<typeof exampleProject>) => {
    const lexicon = buildLexicon(project);
    return compileDictionary(project, lexicon, wordStates(project, lexicon, suspicion(lexicon, project.language)));
  };

  it('writes the very dictionary that the app makes', async () => {
    await cli(folder, ['example', 'same']);
    await cli(folder, ['teach', 'same', exampleTeaching[0]!.base, ...exampleTeaching[0]!.forms, '--accept-similar']);
    await cli(folder, ['words', 'same', '--accept', '-'], { stdin: 'hundi' });
    await cli(folder, ['build', 'same']);
    const names = ['spellseed.json', 'words.tsv', 'patterns/tala.json', 'patterns/tala.tsv'];
    const texts = (JSON.parse(read('same/spellseed.json')).sources as { id: string }[]).map(({ id }) => `texts/${id}.txt`);
    const { aff, dic } = compile(projectFromFiles(new Map([...names, ...texts].map((name) => [name, read('same', name)]))));
    expect(read('same/dist/mis-x-talori.aff')).toBe(aff);
    expect(read('same/dist/mis-x-talori.dic')).toBe(dic);
    const packed = readZip(readFileSync(file('same/dist/mis-x-talori-spelling-0.1.0-draft.oxt')));
    expect(new TextDecoder().decode(packed.get('dictionaries/mis-x-talori.dic'))).toBe(dic);
  });

  it('makes the same from a folder and from one file, and twice the same', async () => {
    await cli(folder, ['copy', 'same', 'same.spellseed']);
    const { files, folder: out } = await data(folder, ['build', 'same.spellseed']);
    expect(out).toBe('same-dictionary');
    expect(files).toHaveLength(9);
    for (const { file: name } of files as { file: string }[]) {
      expect([name, readFileSync(file(name)).equals(readFileSync(file('same/dist', path.basename(name))))]).toEqual([name, true]);
    }
    expect((await cli(folder, ['build', 'same.spellseed'])).code).toBe(0);
  });

  it('makes only the formats asked for', async () => {
    const { files } = await data(folder, ['build', 'same', '--format', 'oxt,txt', '--format', 'html', '--out', 'some/where']);
    expect(files.map(({ format }: { format: string }) => format)).toEqual(['oxt', 'html', 'txt']);
    expect((await cli(folder, ['build', 'same', '--format', 'exe'])).err).toContain('There is no format "exe"');
  });

  it('does not replace files of others without being told to', async () => {
    mkdirSync(file('shared'));
    put(folder, 'shared/mis-x-talori.dic', 'mine');
    const { code, err } = await cli(folder, ['build', 'same', '--out', 'shared']);
    expect(code).toBe(2);
    expect(err).toContain('mis-x-talori.dic');
    expect(existsSync(file('shared/mis-x-talori.aff'))).toBe(false);
    expect((await cli(folder, ['build', 'same', '--out', 'shared', '--force'])).code).toBe(0);
    expect(read('shared/mis-x-talori.dic')).not.toBe('mine');
  });

  it('points at files of an earlier version', async () => {
    const settings = JSON.parse(read('same/spellseed.json'));
    writeFileSync(file('same/spellseed.json'), JSON.stringify({ ...settings, info: { ...settings.info, version: '2.0' } }));
    const { earlierFiles } = await data(folder, ['build', 'same']);
    expect(earlierFiles).toContain('mis-x-talori-spelling-0.1.0-draft.oxt');
    expect(earlierFiles).toHaveLength(7);
  });

  it('explains why there is nothing to build', async () => {
    expect(await cli(folder, ['build', 'empty'])).toMatchObject({ code: 2, err: expect.stringContaining('not one word in this dictionary yet') as string });
  });

  it.each(Object.entries(SAMPLES))('works for %s', async (tag, text) => {
    put(folder, `${tag}.txt`, text);
    await cli(folder, ['new', `lang-${tag}`, '--language', tag]);
    await cli(folder, ['add', `lang-${tag}`, `${tag}.txt`]);
    const { words } = await data(folder, ['words', `lang-${tag}`, '--yes']);
    expect(words.length).toBeGreaterThan(0);
    const { code } = await cli(folder, ['build', `lang-${tag}`]);
    expect(code).toBe(0);
    for (const { word } of words as { word: string }[]) expect(read(`lang-${tag}/dist/${tag}.dic`)).toContain(word);
    // Every word that is not in the list is reported by real Hunspell, and no other.
    const { report } = await data(folder, ['audit', `lang-${tag}/dist/${tag}.aff`, `lang-${tag}/dist/${tag}.dic`, `${tag}.txt`]);
    const open = (await data(folder, ['words', `lang-${tag}`])).words as { word: string }[];
    // The audit counts "Մեր" and "մեր" apart.
    const small = ({ word }: { word: string }): string => word.toLocaleLowerCase(tag === 'crh-Latn' ? 'tr' : 'en');
    expect([...new Set((report.unknown as { word: string }[]).map(small))].sort()).toEqual(open.map(small).sort());
  });
});

describe('audit and lint', () => {
  it('know the language from the name of the files, or ask', async () => {
    const [aff, dic] = [read('same/dist/mis-x-talori.aff'), read('same/dist/mis-x-talori.dic')];
    put(folder, 'dict.aff', aff);
    put(folder, 'dict.dic', dic);
    const text = 'talori/texts';
    expect((await cli(folder, ['audit', 'same/dist/mis-x-talori.aff', 'same/dist/mis-x-talori.dic', text])).code).toBe(0);
    expect(await cli(folder, ['audit', 'dict.aff', 'dict.dic', text])).toMatchObject({ code: 2, err: expect.stringContaining('Which language') as string });
    // In whichever order the two are named.
    const { report } = await data(folder, ['audit', 'dict.dic', 'dict.aff', text, '--language', 'mis-x-talori']);
    expect(report.running.value).toBeGreaterThan(0.8);
    expect((await cli(folder, ['audit', 'dict.aff', 'dict.dic', text, '--language', 'cy', '--min-grade', 'strong'])).code).toBe(1);
  });

  it('report mistakes with file and line', async () => {
    put(folder, 'bad.aff', 'SET UTF-8\nSFX A Y 2\nSFX A 0 s .\n');
    put(folder, 'bad.dic', '5\nllyfr/A\nllyfr/A\n');
    const { code, out } = await cli(folder, ['lint', 'bad.aff', 'bad.dic']);
    expect(code).toBe(1);
    expect(out).toMatch(/^ {2}bad\.aff:2 {2}/m);
    const { errors, warnings, issues } = await data(folder, ['lint', 'bad.aff', 'bad.dic']);
    expect(errors).toBeGreaterThan(0);
    expect(issues.length).toBeGreaterThanOrEqual(errors + warnings);
    expect((await cli(folder, ['lint', 'same/dist/mis-x-talori.aff', 'same/dist/mis-x-talori.dic', '--strict'])).code).toBe(0);
  });
});

describe('merge and copy', () => {
  it('brings the work of two people together', async () => {
    await cli(folder, ['copy', 'talori', 'start.spellseed']);
    for (const name of ['mair', 'sian']) await cli(folder, ['copy', 'start.spellseed', name]);
    await cli(folder, ['words', 'mair', '--accept', '-'], { stdin: 'vordi\ngoshi' });
    await cli(folder, ['words', 'sian', '--reject', '-'], { stdin: 'goshi' });
    await cli(folder, ['teach', 'sian', 'hevi', 'hevimi']);
    const { code, out } = await cli(folder, ['merge', 'start.spellseed', 'mair', 'sian', '--out', 'both.spellseed']);
    expect(code).toBe(1);
    expect(out.replace(/\s+/g, ' ')).toContain('goshi: one copy says "yes", the other "no". It is left open until somebody settles it.');
    const both = unpackProject(readFileSync(file('both.spellseed')));
    expect([both.decisions.get('vordi')?.verdict, both.decisions.get('goshi')?.verdict, both.patterns.map(({ id }) => id)]).toEqual(['yes', 'later', ['hevi']]);
    expect(read('mair/words.tsv')).toMatch(/^goshi\tyes/m);
    // Two copies without a common version, and the result goes into the first.
    expect((await cli(folder, ['merge', 'mair', 'start.spellseed'])).code).toBe(0);
    expect(read('mair/words.tsv')).toMatch(/^goshi\tyes/m);
  });

  it('keeps what people disagree about until somebody settles it', async () => {
    const open = async (project: string) => (await data(folder, ['settle', project])).open as { a: string; b: string }[];
    expect(await data(folder, ['status', 'both.spellseed'])).toMatchObject({ toSettle: 1 });
    expect((await cli(folder, ['status', 'both.spellseed'])).out).toMatch(/spellseed settle both\.spellseed +1 question/);
    // The copy that was merged into comes first, and the other one is called by its name.
    expect(await open('both.spellseed')).toMatchObject([{ number: 1, a: 'yes (2026-03-01)', b: 'no (2026-03-01), from sian' }]);
    await cli(folder, ['copy', 'both.spellseed', 'kept']);
    expect(await data(folder, ['settle', 'kept', '1keep'])).toMatchObject({ settled: 1, left: 0 });
    expect(unpackProject(readFileSync(file('both.spellseed'))).decisions.get('goshi')?.verdict).toBe('later');

    expect((await cli(folder, ['settle', 'both.spellseed', '1b', '--by', 'Ana'])).out).toContain('Nothing is left to settle.');
    expect(unpackProject(readFileSync(file('both.spellseed'))).decisions.get('goshi')).toMatchObject({ verdict: 'no', by: 'Ana' });
    // The same copy once more does not ask again.
    expect((await cli(folder, ['merge', 'both.spellseed', 'mair'])).code).toBe(0);
    expect(await open('both.spellseed')).toEqual([]);
  });

  it('settles everything at once, and understands only answers to questions there are', async () => {
    await cli(folder, ['copy', 'mair', 'a']);
    for (const [project, title, words] of [['a', 'One', '--accept'], ['b', 'Two', '--reject']] as const) {
      if (project === 'b') await cli(folder, ['copy', 'a', 'b']);
      await cli(folder, ['words', project, words, '-'], { stdin: 'kosha\nrestat' });
      put(folder, `${project}/spellseed.json`, read(project, 'spellseed.json').replace(/"title": "(Talori \(example\)|One)"/, `"title": "${title}"`));
    }
    await cli(folder, ['merge', 'a', 'b']);
    expect((await data(folder, ['settle', 'a'])).open.map(({ a, b }: { a: string; b: string }) => [a, b])).toEqual([
      ['yes (2026-03-01)', 'no (2026-03-01), from b'], ['yes (2026-03-01)', 'no (2026-03-01), from b'], ['"One"', '"Two", from b'],
    ]);
    for (const answers of [['4a'], ['0a'], ['1c'], ['1a', '1b'], ['--all', 'c']]) expect((await cli(folder, ['settle', 'a', ...answers])).code).toBe(2);
    expect(await data(folder, ['settle', 'a', '2b', '--all', 'a'])).toMatchObject({ settled: 3, left: 0 });
    expect(JSON.parse(read('a/spellseed.json')).info.title).toBe('One');
    expect(read('a/words.tsv')).toMatch(/^kosha\tyes[^]*^restat\tno/m);
  });

  it('refuses copies of different languages', async () => {
    const { code, err } = await cli(folder, ['merge', 'cy', 'talori']);
    expect(code).toBe(3);
    expect(err).toContain('cannot be merged');
  });

  it('leaves texts out when asked', async () => {
    const { textsLeftOut } = await data(folder, ['copy', 'talori', 'light.spellseed', '--without-texts']);
    expect(textsLeftOut).toBe(6);
    const light = unpackProject(readFileSync(file('light.spellseed')));
    expect(light.sources.every(({ text }) => text === undefined)).toBe(true);
    expect((await data(folder, ['status', 'light.spellseed'])).words).toBe((await data(folder, ['status', 'talori'])).words);
  });
});

describe('status', () => {
  it('leads from one step to the next', async () => {
    expect((await cli(folder, ['status', 'empty'])).out).toContain('spellseed add empty <files>');
    const { out } = await cli(folder, ['status', 'graded']);
    expect(out).toContain('6 texts, 8,822 words, 1,217 different ones');
    expect(out).toContain('Last report card: It is still a draft.');
    await cli(folder, ['words', 'graded', '--accept', '-'], { stdin: 'hundi' });
    expect((await cli(folder, ['status', 'graded'])).out).toContain('It has not been measured since the last change.');
  });

  it('works as a check: a damaged project ends with exit code 1 or more, and says what is damaged', async () => {
    put(folder, 'graded/words.tsv', 'word\tverdict\ntwo words\tyes\n');
    const { code, out } = await cli(folder, ['status', 'graded']);
    expect(code).toBe(1);
    expect(out).toContain('To put right');
    put(folder, 'graded/words.tsv', 'word\tverdict\nhundi\tmaybe\n');
    const { code: worse, err } = await cli(folder, ['status', 'graded']);
    expect(worse).toBe(3);
    expect(err.replace(/\s+/g, ' ')).toContain('words.tsv');
  });

  it('reads projects that Windows programs have been at', async () => {
    await cli(folder, ['copy', 'talori', 'crlf']);
    copyFileSync(file('crlf/spellseed.json'), file('crlf.json'));
    for (const name of ['spellseed.json', 'words.tsv']) put(folder, `crlf/${name}`, `\ufeff${read('crlf', name).replaceAll('\n', '\r\n')}`);
    expect((await data(folder, ['status', 'crlf'])).states).toEqual((await data(folder, ['status', 'talori'])).states);
  });
});

describe('on Windows', () => {
  it('prints letters of all scripts as plain numbers to other programs, which read them right', async () => {
    const { out } = await cli(folder, ['status', 'lang-hy', '--json'], { platform: 'win32' });
    expect(out).toMatch(/^[\n -~]*$/);
    expect(JSON.parse(out).language.name).toBe('հայերեն');
    expect((await cli(folder, ['status', 'lang-hy', '--json'], { platform: 'linux' })).out).toContain('հայերեն');
  });
});
