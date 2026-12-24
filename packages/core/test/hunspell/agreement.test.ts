import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChecker } from '@spellseed/checker';
import { createEngine } from '@spellseed/engine';
import { describe, expect, it } from 'vitest';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { NO_TEXT } from './helpers.ts';
import { invent, questions } from './invented.ts';
import { judgeMany } from './judges.ts';

describe('dictionaries of invented languages', () => {
  it('are read the same by Hunspell, by the checker and by the definition', async () => {
    const { problems, asked, accepted, leftOpen } = await judgeMany(1, 180);
    expect(problems).toEqual([]);
    // Guards against a generator that no longer asks anything interesting.
    expect(asked).toBeGreaterThan(100_000);
    expect(accepted / asked).toBeGreaterThan(0.15);
    expect(leftOpen / asked).toBeLessThan(0.15);
  });

  it('keep words with noSuggest out of the suggestions, forms included', async () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const invented = invent(seed);
      const { decisions, patterns } = invented.project;
      const quiet = [...decisions.values()].filter(({ noSuggest, verdict }) => noSuggest && verdict === 'yes').map(({ word }) => word);
      const { aff, dic } = compileDictionary(invented.project, NO_TEXT, []);
      const engine = await createEngine(aff, dic);
      const checker = createChecker(aff, dic);
      for (const word of quiet) {
        // Not when a pattern makes the same word from one that may be suggested.
        if (patterns.some(({ example }) => example.forms.includes(word))) continue;
        for (const typed of [`${word}a`, word.slice(1), `x${word}`]) {
          expect(checker.suggest(typed), `seed ${seed}, ${typed}`).not.toContain(word);
          expect(engine.suggest(typed), `seed ${seed}, ${typed}`).not.toContain(word);
          checked++;
        }
      }
      engine.dispose();
    }
    expect(checked).toBeGreaterThan(50);
  });

  const native = '/usr/bin/hunspell';
  it.skipIf(!existsSync(native))('are read the same by the hunspell program', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'spellseed-'));
    try {
      let asked = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const invented = invent(seed);
        const { aff, dic } = compileDictionary(invented.project, NO_TEXT, []);
        writeFileSync(join(folder, 'test.aff'), aff);
        writeFileSync(join(folder, 'test.dic'), dic);
        // The program looks for words before it checks them, and does not take digits and newer letters for a part of one.
        const words = [...questions(invented)].filter((word) => /\p{L}/u.test(word) && !/[0-9ӏӀʉɄ\u{10000}-\u{10ffff}]/u.test(word));
        if (words.length === 0) continue;
        const run = spawnSync(native, ['-i', 'UTF-8', '-d', join(folder, 'test'), '-w'], {
          input: `${words.join('\n')}\n`,
          encoding: 'utf8',
          env: { LC_ALL: 'C.UTF-8' },
        });
        expect(run.stderr).toBe('');
        const refused = new Set(run.stdout.split('\n'));
        const engine = await createEngine(aff, dic);
        expect(words.filter((word) => engine.check(word) === refused.has(word)), `seed ${seed}`).toEqual([]);
        engine.dispose();
        asked += words.length;
      }
      expect(asked).toBeGreaterThan(20_000);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});
