import type { Pattern, Project } from '../types.ts';
import { sha256 } from '../text/sha256.ts';
import { compareWords } from '../util.ts';
import { idProblem } from './ids.ts';

/**
 * Checks that go beyond "can this file be read". An error means that some part of the project
 * cannot do what it says; a warning is something the owner probably wants to know.
 */
export interface ProjectProblem {
  severity: 'error' | 'warning';
  code:
    | 'bad-language-tag' | 'no-language-name' | 'no-title' | 'no-licence' | 'bad-version'
    | 'bad-setting' | 'bad-id' | 'duplicate-id'
    | 'no-permission' | 'text-changed' | 'unknown-source'
    | 'bad-word' | 'word-mismatch' | 'fix-same-as-word' | 'fix-without-no' | 'bad-date'
    | 'empty-form' | 'unknown-form' | 'duplicate-member';
  /** Where it is: "info.licence", "sources/<id>", "decisions/<word>", "patterns/<id>". */
  path: string;
  /** Plain English. */
  message: string;
}

const MAX_WORD = 200;

function wordProblem(word: string): string | null {
  if (word === '') return 'is empty';
  if (word.length > MAX_WORD) return `is longer than ${MAX_WORD} characters`;
  if (/[\s\p{Cc}\p{Surrogate}]/u.test(word)) return 'contains a space or a control character';
  if (word !== word.normalize('NFC')) return 'has accents in decomposed form (it has to be NFC)';
  return null;
}

function isLanguageTag(tag: string): boolean {
  try {
    return Intl.getCanonicalLocales(tag).length === 1;
  } catch {
    // Only-private tags such as "x-talori" are BCP 47 but not a Unicode locale, and no program we export to takes them.
    return false;
  }
}

/** Whether LibreOffice and Firefox can tell from it which dictionary is the newer one. */
export const isVersion = (version: string): boolean => /^\d+(?:\.\d+){0,3}$/.test(version);

/** git and mail programs change line ends. That is not an edit. */
function matchesHash(text: string, expected: string): boolean {
  if (sha256(text) === expected) return true;
  const unix = text.replace(/\r\n?/g, '\n');
  return (unix !== text && sha256(unix) === expected) || sha256(unix.replaceAll('\n', '\r\n')) === expected;
}

/** Sorted by path. An empty list means the project is in order. */
export function validateProject(project: Project): ProjectProblem[] {
  const problems: ProjectProblem[] = [];
  const add = (severity: ProjectProblem['severity'], code: ProjectProblem['code'], path: string, message: string): void => {
    problems.push({ severity, code, path, message });
  };

  const { language, info, clean, review } = project;
  if (!isLanguageTag(language.tag)) {
    add('error', 'bad-language-tag', 'language.tag', `"${language.tag}" is not a language tag. Examples: "cy", "sme", "az-Arab", "qaa-x-talori".`);
  }
  if (language.name.trim() === '') add('error', 'no-language-name', 'language.name', 'The language has no name.');
  if (info.title.trim() === '') add('warning', 'no-title', 'info.title', 'The dictionary has no title.');
  if (info.licence.trim() === '') {
    add('warning', 'no-licence', 'info.licence', 'No licence is chosen, so nobody else may pass the dictionary on.');
  }
  if (!isVersion(info.version)) {
    add('warning', 'bad-version', 'info.version', `"${info.version}" is not a version number such as 1.0.0. LibreOffice and Firefox only understand numbers.`);
  }
  for (const char of language.edgeChars) {
    if (!language.wordChars.includes(char)) {
      add('warning', 'bad-setting', 'language.edgeChars', `"${char}" may stand at the edge of a word but not inside one.`);
    }
  }
  if (!Number.isInteger(review.autoMinCount) || review.autoMinCount < 1) {
    add('error', 'bad-setting', 'review.autoMinCount', 'This has to be a whole number of at least 1.');
  }
  if (!(review.autoMaxSuspicion >= 0 && review.autoMaxSuspicion <= 1)) {
    add('error', 'bad-setting', 'review.autoMaxSuspicion', 'This has to be between 0 and 1.');
  }
  if (clean.replacements.some((r) => r.from === '')) {
    add('error', 'bad-setting', 'clean.replacements', 'A replacement does not say what to replace.');
  }

  const sourceIds = new Set<string>();
  for (const source of project.sources) {
    const path = `sources/${source.id}`;
    const badId = idProblem(source.id);
    if (badId !== null) add('error', 'bad-id', path, `The id ${badId}.`);
    if (sourceIds.has(source.id)) add('error', 'duplicate-id', path, 'Two sources have this id.');
    sourceIds.add(source.id);
    if (source.shareText && !source.licence?.trim() && !source.permission?.trim()) {
      add('warning', 'no-permission', path, `"${source.title}" is shared in full, but it does not say who allowed that.`);
    }
    if (source.text !== undefined && !matchesHash(source.text, source.sha256)) {
      add('warning', 'text-changed', path, `The text of "${source.title}" is not the one that was imported.`);
    }
  }
  const lost = clean.excludedLines.filter((key) => !sourceIds.has(key.slice(0, key.lastIndexOf(':'))));
  if (lost.length > 0) {
    add('warning', 'unknown-source', 'clean.excludedLines', `${lost.length} excluded lines belong to texts that are not in the project (${lost[0]!}).`);
  }

  for (const [key, decision] of project.decisions) {
    const path = `decisions/${key}`;
    if (key !== decision.word) add('error', 'word-mismatch', path, `This is filed under another word than "${decision.word}".`);
    const bad = wordProblem(decision.word);
    if (bad !== null) add('error', 'bad-word', path, `The word ${bad}.`);
    if (decision.fix !== undefined) {
      const badFix = decision.fix === decision.word ? null : wordProblem(decision.fix);
      if (decision.fix === decision.word) add('warning', 'fix-same-as-word', path, 'The correction is the word itself.');
      if (badFix !== null) add('warning', 'bad-word', path, `The correction ${badFix}.`);
      if (decision.verdict !== 'no') add('warning', 'fix-without-no', path, 'There is a correction, but the word is not refused.');
    }
    if (decision.at !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(decision.at)) {
      add('warning', 'bad-date', path, `"${decision.at}" is not a date such as 2026-03-01.`);
    }
  }

  const patternIds = new Set<string>();
  for (const pattern of project.patterns) {
    const badId = idProblem(pattern.id);
    if (badId !== null) add('error', 'bad-id', `patterns/${pattern.id}`, `The id ${badId}.`);
    if (patternIds.has(pattern.id)) add('error', 'duplicate-id', `patterns/${pattern.id}`, 'Two patterns have this id.');
    patternIds.add(pattern.id);
    checkPattern(pattern, add);
  }
  return problems.sort((a, b) => compareWords(a.path, b.path) || compareWords(a.code, b.code));
}

function checkPattern(
  pattern: Pattern,
  add: (severity: 'error' | 'warning', code: ProjectProblem['code'], path: string, message: string) => void,
): void {
  const path = `patterns/${pattern.id}`;
  pattern.ops.forEach((op, i) => {
    if ([op.pre.strip, op.pre.add, op.suf.strip, op.suf.add].every((part) => part === '')) {
      add('warning', 'empty-form', path, `Form ${i} does not change the word.`);
    }
  });
  const seen = new Set<string>();
  for (const member of pattern.members) {
    const bad = wordProblem(member.word);
    if (bad !== null) add('error', 'bad-word', path, `The member "${member.word}" ${bad}.`);
    if (seen.has(member.word)) add('error', 'duplicate-member', path, `"${member.word}" is listed twice.`);
    seen.add(member.word);
    const outside = member.except.find((i) => !Number.isInteger(i) || i < 0 || i >= pattern.ops.length);
    if (outside !== undefined) {
      add('error', 'unknown-form', path, `"${member.word}" makes an exception for form ${outside}, but there are only ${pattern.ops.length} forms.`);
    }
  }
}
