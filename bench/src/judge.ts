import { parseHunspell } from '@spellseed/core';
import { createEngine } from '@spellseed/engine';
import { fetchPinned } from './download.ts';
import type { Judge } from './languages.ts';

export type Judgement = (word: string) => boolean;

export interface OpenJudge {
  accepts: Judgement;
  /** The dictionary as it is handed out, when it had to be corrected. Null when it is the same. */
  asShipped: Judgement | null;
  close(): void;
}

/**
 * Opens an existing dictionary in real Hunspell.
 *
 * An affix file says before each group of rules how many follow. Where that number is too small,
 * Hunspell gives up on the file, and most endings stop working without any message. Such numbers,
 * and nothing else, are corrected first: a judge that has lost its endings would refuse right words.
 */
export async function openJudge(judge: Judge): Promise<OpenJudge> {
  const [aff, dic] = await Promise.all([fetchPinned(judge, judge.aff), fetchPinned(judge, judge.dic)]);
  const corrected = withRightCounts(aff, dic);
  const engine = await createEngine(corrected ?? aff, dic);
  const original = corrected ? await createEngine(aff, dic) : null;
  return {
    accepts: remembered((word) => engine.check(word)),
    asShipped: original && remembered((word) => original.check(word)),
    close() {
      engine.dispose();
      original?.dispose();
    },
  };
}

/** The affix file with the right numbers, or null when there is nothing to correct. */
export function withRightCounts(aff: Uint8Array, dic: Uint8Array): Uint8Array | null {
  const { affixes, aff: file } = parseHunspell(aff, dic);
  const wrong = new Map(affixes.filter(({ declared, rules }) => declared !== rules.length).map((group) => [group.line, group.rules.length]));
  if (wrong.size === 0) return null;
  const pieces: Uint8Array[] = [];
  file.lines.forEach((line, i) => {
    const rules = wrong.get(i);
    const bytes = aff.subarray(file.starts[i], file.starts[i + 1]);
    // Such a line is plain ASCII but for the flag, so the number can be replaced without knowing the encoding.
    pieces.push(rules === undefined ? bytes : replaceNumber(bytes, rules));
    if (rules !== undefined && !/\d+\s*$/.test(line)) throw new Error(`Line ${i + 1} of the affix file does not end in a number: ${line}`);
  });
  return Buffer.concat(pieces);
}

function replaceNumber(line: Uint8Array, value: number): Uint8Array {
  const text = Buffer.from(line).toString('latin1');
  return Buffer.from(text.replace(/\d+(\s*)$/, `${value}$1`), 'latin1');
}

/** Keeps every answer, because the same words come again and again. */
function remembered(ask: Judgement): Judgement {
  const answers = new Map<string, boolean>();
  return (word) => {
    let answer = answers.get(word);
    if (answer === undefined) answers.set(word, (answer = ask(word)));
    return answer;
  };
}
