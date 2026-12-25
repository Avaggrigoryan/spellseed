/**
 * Reads the two things we need from a treebank in CoNLL-U format: the sentences as they were
 * written, and the words that the linguists marked as misspelled. The grammar is left alone.
 */

export interface Sentence {
  text: string;
  /** Counts up from 0. Always 0 in a treebank that does not say where a document begins. */
  document: number;
}

export interface TreebankText {
  sentences: Sentence[];
  /** How many documents the treebank marks; 0 when it does not. */
  documents: number;
  /** Words marked "Typo=Yes", as written, once for every time they occur. */
  misspelled: string[];
}

interface TokenLine {
  lemma: string;
  kind: string;
  features: string;
}

/** Calls `each` for every written word with the grammatical words it consists of: usually one, but two in "don't". */
function eachWord(conllu: string, each: (written: string, parts: TokenLine[]) => void, comment?: (line: string) => void): void {
  let joined: { written: string; last: number; parts: TokenLine[] } | null = null;
  for (const line of lines(conllu)) {
    if (line === '') continue;
    if (line.startsWith('#')) {
      comment?.(line);
      continue;
    }
    const [id = '', form = '', lemma = '', kind = '', , features = ''] = line.split('\t', 6);
    // 5.1 is a word that was left out by the writer.
    if (id.includes('.')) continue;
    if (id.includes('-')) {
      joined = { written: form, last: Number(id.split('-')[1]), parts: [] };
      continue;
    }
    const token = { lemma, kind, features };
    if (!joined) {
      each(form, [token]);
      continue;
    }
    joined.parts.push(token);
    if (Number(id) === joined.last) {
      each(joined.written, joined.parts);
      joined = null;
    }
  }
}

function* lines(text: string): Generator<string> {
  for (let start = 0; start < text.length; ) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    yield text.slice(start, text[end - 1] === '\r' ? end - 1 : end);
    start = end + 1;
  }
}

export function readTreebank(conllu: string): TreebankText {
  const sentences: Sentence[] = [];
  const misspelled: string[] = [];
  let documents = 0;
  eachWord(
    conllu,
    (written, parts) => {
      if (parts.some((part) => part.features.split('|').includes('Typo=Yes'))) misspelled.push(written);
    },
    (comment) => {
      if (/^# *newdoc\b/.test(comment)) documents++;
      const text = /^# *text *= *(.*)$/.exec(comment)?.[1];
      if (text !== undefined) sentences.push({ text: text.trim(), document: Math.max(0, documents - 1) });
    },
  );
  return { sentences, documents, misspelled };
}

/** Under each dictionary form of one kind of word, "NOUN" or "VERB", the written words that belong to it, with their counts. */
export function wordFamilies(conllu: string, wanted: string): Map<string, Map<string, number>> {
  const families = new Map<string, Map<string, number>>();
  eachWord(conllu, (written, parts) => {
    for (const { lemma, kind } of parts) {
      if (kind !== wanted) continue;
      let family = families.get(lemma);
      if (!family) families.set(lemma, (family = new Map()));
      family.set(written, (family.get(written) ?? 0) + 1);
    }
  });
  return families;
}
