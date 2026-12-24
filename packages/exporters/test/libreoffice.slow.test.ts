import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { toOxt } from '../src/libreoffice.ts';
import { compiledInput, fixtures } from './fixtures.ts';

const PYTHON = '/usr/bin/python3';
const runs = (command: string, args: string[]): boolean => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const hasOffice = runs('soffice', ['--version']) && runs(PYTHON, ['-c', 'import uno']);
const hasDisplay = hasOffice && spawnSync('xvfb-run', ['--help'], { stdio: 'ignore' }).error === undefined;

interface Answers {
  installed: { id: string; version: string; name: string; publisher: string; description: string; registered: boolean }[];
  answers: { locale: string; supported: boolean; words: Record<string, { known: boolean; suggestions: string[] }> }[];
  menus?: { western: string[]; complex: string[] };
}

// locale of the text, words that are in the dictionary, a word that is not, what should be suggested for it
const QUESTIONS: [string, string[], string, string][] = [
  ['cy-GB', ['llyfr', 'llyfrau', 'Llyfr', 'LLYFRAU', 'tŷ'], 'llyfrr', 'llyfr'],
  ['cy', ['colegau'], 'colegua', 'colegau'],
  ['se-NO', ['giella', 'čáhci', 'Sátni'], 'giela', 'giella'],
  ['se-FI', ['beaivi'], 'beaiv', 'beaivi'],
  ['se', ['sátni'], 'sátne', 'sátni'],
  ['lad', ['kaza', 'kazas', 'djudyos'], 'kasa', 'kaza'],
  ['lad-IL', ['muncho'], 'munch', 'muncho'],
  ['ig-NG', ['ụlọ', 'akwụkwọ', 'ọ̀kụ'], 'ụlo', 'ụlọ'],
  ['qaa-x-talori', ['sevan', 'sevanler', 'tolu'], 'sevam', 'sevan'],
  ['az-Arab-IR', ['کیتاب', 'کیتابلار', 'سۆزلر'], 'کیتابب', 'کیتاب'],
  ['az-Arab', ['دیل'], 'دیلل', 'دیل'],
  ['ff-Adlm-GN', ['𞤨𞤵𞤤𞤢𞤪', '𞤷𞤫𞤯𞤢'], '𞤨𞤵𞤤𞤢', '𞤨𞤵𞤤𞤢𞤪'],
];

describe.skipIf(!hasOffice)('.oxt in a real LibreOffice', () => {
  let result: Answers;

  beforeAll(() => {
    const folder = mkdtempSync(join(tmpdir(), 'spellseed-oxt-'));
    try {
      const extensions = Object.values(fixtures).map((fixture) => {
        const file = toOxt(compiledInput(fixture));
        const path = join(folder, file.name);
        writeFileSync(path, file.bytes);
        return path;
      });
      const job = {
        profile: join(folder, 'profile'), extensions, menus: hasDisplay,
        questions: QUESTIONS.map(([locale, known, unknown]) => ({ locale, words: [...known, unknown] })),
      };
      const command = [PYTHON, join(import.meta.dirname, 'libreoffice.py')];
      const run = spawnSync(hasDisplay ? 'xvfb-run' : command[0]!, hasDisplay ? ['-a', ...command] : command.slice(1), {
        input: JSON.stringify(job), encoding: 'utf8', timeout: 150_000,
        // The plain X11 look: it has every control, and it needs no desktop.
        env: { ...process.env, ...(hasDisplay ? { SAL_USE_VCLPLUGIN: 'gen' } : {}) },
      });
      expect(run.stderr).not.toContain('Traceback');
      result = JSON.parse(run.stdout) as Answers;
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 180_000);

  it('installs every package with its name, version and description', () => {
    expect(result.installed.map(({ id, version, registered }) => ({ id, version, registered }))).toEqual(
      ['cy', 'sme', 'lad', 'ig', 'qaa-x-talori', 'az-arab', 'ff-adlm'].map((tag) => ({ id: `spellseed.dictionary.${tag}`, version: '1.2.0', registered: true })),
    );
    expect(result.installed[0]).toMatchObject({ name: 'Welsh words', publisher: 'Test Author' });
    expect(result.installed[0]!.description).toContain('it knows about 94 of 100 words');
  });

  it.each(QUESTIONS)('checks text marked %s', (locale, known, unknown, suggestion) => {
    const answer = result.answers.find((a) => a.locale === locale)!;
    // Without a dictionary LibreOffice calls every word correct, so this comes first.
    expect(answer.supported).toBe(true);
    expect(known.filter((word) => !answer.words[word]!.known)).toEqual([]);
    expect(answer.words[unknown]!.known).toBe(false);
    expect(answer.words[unknown]!.suggestions).toContain(suggestion);
  });

  it.skipIf(!hasDisplay)('offers every language in the menu for its script, and no language twice', () => {
    const { western, complex } = result.menus!;
    const count = (list: string[], part: string): number => list.filter((name) => name.includes(part)).length;
    expect([count(western, 'Djudeo-espanyol (Ladino)'), count(western, 'Igbo'), count(western, 'Talori'), count(western, 'Welsh'), count(western, 'Sami, Northern')]).toEqual([1, 1, 1, 1, 3]);
    expect([count(complex, 'تۆرکجه (South Azerbaijani)'), count(complex, 'Pular (𞤆𞤵𞤤𞤢𞤪)')]).toEqual([1, 1]);
    expect([count(western, 'South Azerbaijani'), count(western, 'Pular')]).toEqual([0, 0]);
  });
});
