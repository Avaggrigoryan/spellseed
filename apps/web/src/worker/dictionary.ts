import {
  auditText, declareEncoding, editAndCheck, encodingReadings, fixHunspell, FIXES, languageOfDictionary, lintHunspell, parseHunspell, sampleForms,
  type AuditReport, type EditNote, type EncodingReading, type FixCode, type HunspellModel, type LanguageSettings, type LintIssue,
} from '@spellseed/core';
import { askHunspell } from './engine.ts';

/** The bytes of a dictionary that somebody opened to repair it. They never change; what is done to them is in `Changes`. */
export interface OpenedFiles {
  id: number;
  aff: Uint8Array;
  dic: Uint8Array;
}

export interface FreshText {
  id: number;
  text: string;
}

type Files = Pick<OpenedFiles, 'aff' | 'dic'>;

/** Everything somebody did to a dictionary. Applied to the opened files it gives the new ones, always the same. */
export interface Changes {
  /** What the dictionary did not say itself: how its letters are stored. Somebody recognised the words. */
  encoding?: string;
  fixes: FixCode[];
  add: string[];
  remove: string[];
}

export type LintCode = LintIssue['code'];

/** All places with the same kind of mistake. */
export interface IssueGroup {
  code: LintCode;
  severity: LintIssue['severity'];
  count: number;
  places: Pick<LintIssue, 'file' | 'line' | 'values'>[];
  /** In how many places the program can put it right. 0: it takes a person. */
  fixable: number;
}

export interface DictionaryFacts {
  entries: number;
  rules: number;
  encoding: string;
  language: LanguageSettings;
  /** What is still wrong, the gravest first. */
  open: IssueGroup[];
  /** What was put right, with the number of places. */
  done: { code: FixCode; places: number }[];
  /** What became of each added and removed word. */
  notes: EditNote[];
  /** Its words in every encoding it may be in, as long as it does not name one and the bytes do not tell. */
  readings: EncodingReading[];
  isChanged: { aff: boolean; dic: boolean };
}

export interface Audit extends Omit<AuditReport, 'unknown'> {
  /** The most frequent ones. */
  unknown: AuditReport['unknown'];
  unknownCount: number;
  /** Different words that the changed dictionary accepts and the opened one did not, and the other way round. */
  gained: number;
  lost: number;
}

/** More rows than anybody goes through. */
const MOST_UNKNOWN = 5000;

/** Thrown when the worker was replaced and has none of it any more: the page then sends it again. */
class NotKept extends Error {
  readonly code = 'not-kept';
  readonly path: 'dictionary' | 'text';

  constructor(path: 'dictionary' | 'text') {
    super(`The ${path} is not here any more.`);
    this.path = path;
  }
}

/** A dictionary under repair, worked out from the opened files step by step. Each step is done again only when it has to be. */
class Workshop {
  readonly files: Files;
  readonly #opened: OpenedFiles;
  readonly #memory = new Map<string, { about: string; value: unknown }>();

  constructor(opened: OpenedFiles) {
    this.#opened = opened;
    this.files = { aff: opened.aff, dic: opened.dic };
  }

  /** Remembers the last answer of each step. */
  #last<T>(step: string, question: unknown, work: () => T): T {
    const about = JSON.stringify(question);
    const known = this.#memory.get(step);
    if (known?.about === about) return known.value as T;
    const value = work();
    this.#memory.set(step, { about, value });
    return value;
  }

  get model(): HunspellModel {
    return this.#last('model', null, () => parseHunspell(this.#opened.aff, this.#opened.dic));
  }

  /** With its encoding, if it needed somebody to name it. */
  #named({ encoding }: Changes): HunspellModel {
    if (encoding === undefined) return this.model;
    return this.#last('named', encoding, () => parseHunspell(declareEncoding(this.model, encoding), this.#opened.dic));
  }

  fixed(changes: Changes) {
    const { encoding, fixes } = changes;
    return this.#last('fixed', [encoding, fixes], () => {
      const model = this.#named(changes);
      const named: [FixCode, number][] = encoding === undefined ? [] : [['no-encoding', 1]];
      if (fixes.length === 0) return { model, fixed: new Map(named) };
      const { aff, dic, fixed } = fixHunspell(model, fixes);
      return { model: parseHunspell(aff, dic), fixed: new Map([...named, ...fixed]) };
    });
  }

  readings(changes: Changes): EncodingReading[] {
    const isOpen = this.issues(changes).some(({ code, fixable }) => code === 'no-encoding' && fixable === 0);
    return isOpen ? this.#last('readings', null, () => encodingReadings(this.model)) : [];
  }

  edited(changes: Changes): Promise<{ files: Files; notes: EditNote[] }> {
    const { encoding, fixes, add, remove } = changes;
    const question = [encoding, fixes, add, remove];
    const answer = this.#last('edited', question, async () => {
      const { model } = this.fixed(changes);
      if (add.length + remove.length === 0) return { files: model === this.model ? this.files : { aff: model.aff.bytes, dic: model.dic.bytes }, notes: [] };
      const { notes, ...files } = await editAndCheck(model, { add, remove }, (files, words) =>
        askHunspell(files, (hunspell) => words.filter((word) => hunspell.check(word))));
      return { files, notes };
    });
    // A failure is not an answer to keep.
    answer.catch(() => this.#memory.delete('edited'));
    return answer;
  }

  issues(changes: Changes): IssueGroup[] {
    return this.#last('issues', [changes.encoding, changes.fixes], () => {
      const { model } = this.fixed(changes);
      const { fixed: possible } = fixHunspell(model, FIXES);
      const groups = new Map<LintCode, IssueGroup>();
      for (const { code, severity, file, line, values } of lintHunspell(model)) {
        let group = groups.get(code);
        if (!group) groups.set(code, (group = { code, severity, count: 0, places: [], fixable: possible.get(code as FixCode) ?? 0 }));
        group.count += values.more ?? 1;
        if (values.more === undefined) group.places.push({ file, line, values });
      }
      return [...groups.values()];
    });
  }

  language(changes: Changes, tag: string | undefined): LanguageSettings {
    return this.#last('language', [changes.encoding, changes.fixes, tag], () => languageOfDictionary(this.fixed(changes).model, tag));
  }

  async facts(changes: Changes, tag: string | undefined): Promise<DictionaryFacts> {
    const { model, fixed } = this.fixed(changes);
    const { files, notes } = await this.edited(changes);
    return {
      entries: model.entries.length,
      rules: model.affixes.reduce((sum, { rules }) => sum + rules.length, 0),
      encoding: model.encoding,
      language: this.language(changes, tag),
      open: this.issues(changes),
      done: [...fixed].map(([code, places]) => ({ code, places })),
      notes,
      readings: this.readings(changes),
      isChanged: { aff: !same(files.aff, this.files.aff), dic: !same(files.dic, this.files.dic) },
    };
  }
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  return a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));
}

let workshop: { id: number; shop: Workshop } | undefined;
let fresh: FreshText | undefined;
/** What the opened dictionary said about the fresh text. */
let before: { key: string; report: AuditReport | null } | undefined;

export function keepDictionary(files: OpenedFiles): void {
  if (workshop?.id === files.id) return;
  before = undefined;
  workshop = { id: files.id, shop: new Workshop(files) };
}

export function keepText(text: FreshText): void {
  fresh = text;
}

export function shopFor(id: number): Workshop {
  if (workshop?.id !== id) throw new NotKept('dictionary');
  return workshop.shop;
}

/** Asks both dictionaries about words that their own rules describe: how many does Hunspell really accept? */
export async function effectOf(shop: Workshop, changes: Changes): Promise<{ tried: number; before: number; after: number }> {
  const words = sampleForms(shop.fixed(changes).model);
  const count = (files: Files) => askHunspell(files, (hunspell) => words.filter((word) => hunspell.check(word)).length);
  return { tried: words.length, before: await count(shop.files), after: await count((await shop.edited({ ...changes, add: [], remove: [] })).files) };
}

/** null when there are no words in the text. */
export async function auditFresh(
  shop: Workshop, dictionary: number, changes: Changes, tag: string | undefined, id: number, progress: (done: number, total: number) => Promise<void>,
): Promise<Audit | null> {
  if (fresh?.id !== id) throw new NotKept('text');
  const { text } = fresh;
  const language = shop.language(changes, tag);
  const audit = (files: Files) => askHunspell(files, (hunspell) => auditText((word) => hunspell.check(word), text, language));
  const key = JSON.stringify([dictionary, id, language]);
  if (before?.key !== key) {
    await progress(0, 2);
    before = { key, report: await audit(shop.files) };
  }
  await progress(1, 2);
  const { files } = await shop.edited(changes);
  const report = files === shop.files ? before.report : await audit(files);
  if (!report || !before.report) return null;
  const [then, now] = [before.report, report].map(({ unknown }) => new Set(unknown.map(({ word }) => word))) as [Set<string>, Set<string>];
  return {
    ...report,
    unknown: report.unknown.slice(0, MOST_UNKNOWN),
    unknownCount: report.unknown.length,
    gained: [...then].filter((word) => !now.has(word)).length,
    lost: [...now].filter((word) => !then.has(word)).length,
  };
}
