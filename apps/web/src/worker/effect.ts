import {
  buildLexicon, compareWords, coverageOf, indexRecognition, tokenize, wordKey, type CleanSettings, type LanguageSettings, type Lexicon, type Project,
} from '@spellseed/core';
import type { ProjectChange } from '../state/change.ts';
import { movedDecisions, outdatedPatterns } from './respell.ts';
import type { View } from './view.ts';

/** Settings somebody thinks about changing. */
export interface CleaningDraft {
  language?: Partial<LanguageSettings>;
  clean?: Partial<CleanSettings>;
}

export interface Effect {
  /** How often a word in the texts would be read differently. */
  places: number;
  /** Different words, before and after. */
  distinct: [number, number];
  /** The words of a passage as they are read now, and as they would be. */
  examples: { before: string[]; after: string[] }[];
  /** The step that makes it so: the settings, and the answers under their new spelling. */
  change: ProjectChange;
  /** Answers that move to another spelling. */
  answers: number;
  /** Taught endings that would still have the old spelling. */
  outdatedEndings: number;
}

const EXAMPLES = 5;
/** How many of the words that change most are looked up in the text to find those examples. */
const TRIES = 40;
/** Longer lines take too long to compare word by word. */
const LONGEST_LINE = 600;

/** Counts all words again under other settings and says what is different. The project stays as it is. */
export function effectOf(project: Project, { lexicon: before }: View, draft: CleaningDraft): Effect {
  const changed = { ...project, language: { ...project.language, ...draft.language }, clean: { ...project.clean, ...draft.clean } };
  const after = buildLexicon(changed);

  const fewer = differences(before, after);
  const more = differences(after, before);
  const decisions = movedDecisions(project, changed);
  const sum = (list: Difference[]) => list.reduce((total, { by }) => total + by, 0);
  const [lost, gained] = [sum(fewer), sum(more)];
  return {
    // A word cut in two is one word less and two more, and still only one place.
    places: Math.min(lost, gained) || Math.max(lost, gained),
    distinct: [before.entries.length, after.entries.length],
    examples: examplesOf({ project, lexicon: before }, { project: changed, lexicon: after }, fewer, more),
    change: { set: { language: changed.language, clean: changed.clean }, decisions },
    answers: decisions.filter(([, decision]) => decision !== null).length,
    outdatedEndings: outdatedPatterns(project, changed),
  };
}

interface Difference {
  id: number;
  /** How much less often it occurs in the other list. */
  by: number;
}

function differences(from: Lexicon, to: Lexicon): Difference[] {
  return from.entries
    .map(({ id, key, count }) => ({ id, by: count - (to.entries[to.byKey.get(key) ?? -1]?.count ?? 0) }))
    .filter(({ by }) => by > 0)
    .sort((a, b) => b.by - a.by || compareWords(from.entries[a.id]!.key, from.entries[b.id]!.key));
}

interface Side {
  project: Project;
  lexicon: Lexicon;
}

function examplesOf(before: Side, after: Side, fewer: Difference[], more: Difference[]): Effect['examples'] {
  const found = new Map<string, Effect['examples'][number]>();
  // Usually a word that is gone shows it best. Where only new ones appear, they do.
  const [side, list] = fewer.length > 0 ? [before, fewer] : [after, more];
  for (const { id } of list.slice(0, TRIES)) {
    if (found.size >= EXAMPLES) break;
    const { word, samples } = side.lexicon.entries[id]!;
    for (const { source, start } of samples) {
      const line = lineAt(side.lexicon.sources[source]!.text, start);
      const [old, now] = [before, after].map((each) => wordsOfLine(each, source, line)) as [string[], string[]];
      const change = changesBetween(old, now).find((each) => (side === before ? each.before : each.after).includes(word));
      if (!change) continue;
      found.set(JSON.stringify(change), change);
      break;
    }
  }
  return [...found.values()];
}

/** Counted from 0. Cleaning never changes the number of lines, so it is the same line on both sides. */
function lineAt(text: string, offset: number): number {
  let line = 0;
  for (let at = text.indexOf('\n'); at >= 0 && at < offset; at = text.indexOf('\n', at + 1)) line++;
  return line;
}

const lines = new WeakMap<Lexicon, Map<number, string[]>>();

/** The words of one line, in the spelling of the word list. */
function wordsOfLine({ project, lexicon }: Side, source: number, line: number): string[] {
  let bySource = lines.get(lexicon);
  if (!bySource) lines.set(lexicon, (bySource = new Map()));
  if (!bySource.has(source)) bySource.set(source, lexicon.sources[source]!.text.split('\n'));
  const text = bySource.get(source)![line] ?? '';
  return Array.from(tokenize(text, project.language, project.clean), ({ word }) => {
    const id = lexicon.byKey.get(wordKey(word, project.language.casing));
    return id === undefined ? word : lexicon.entries[id]!.word;
  });
}

/** The places where two versions of a line differ: the longest common row of words stays, the rest are changes. */
export function changesBetween(before: string[], after: string[]): Effect['examples'] {
  if (before.length > LONGEST_LINE || after.length > LONGEST_LINE) return [];
  const width = after.length + 1;
  /** Length of the longest common row of before[i…] and after[j…]. */
  const common = new Uint16Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      common[i * width + j] =
        before[i] === after[j] ? common[(i + 1) * width + j + 1]! + 1 : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
    }
  }
  const changes: Effect['examples'] = [];
  let open: Effect['examples'][number] = { before: [], after: [] };
  const close = () => {
    if (open.before.length > 0 || open.after.length > 0) changes.push(open);
    open = { before: [], after: [] };
  };
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      close();
      i++;
      j++;
    } else if (j === after.length || (i < before.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)) open.before.push(before[i++]!);
    else open.after.push(after[j++]!);
  }
  close();
  return changes;
}

export interface HyphenEffect {
  /** Words with a hyphen that are known only because their parts are. */
  words: number;
  examples: string[];
}

/** What it brings to accept "foo-bar" when "foo" and "bar" are known. */
export function hyphenEffect(project: Project, { lexicon, states }: View): HyphenEffect {
  const knownWith = (splitAtHyphen: boolean) => {
    const other = { ...project, language: { ...project.language, splitAtHyphen } };
    return coverageOf(indexRecognition(other, lexicon), states, project.review.includeOpen).known;
  };
  const [split, whole] = [knownWith(true), knownWith(false)];
  const gained = lexicon.entries.filter(({ id }) => split[id] === 1 && whole[id] === 0).sort((a, b) => b.count - a.count);
  return { words: gained.length, examples: gained.slice(0, 3).map(({ word }) => word) };
}
