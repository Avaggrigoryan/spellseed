import { createProject, type Decision, type Project, type Source } from '@spellseed/core';

export const YORUBA = {
  tag: 'yo', name: 'Yorùbá', englishName: 'Yoruba', direction: 'ltr' as const, wordChars: "'-", edgeChars: '', ignoreChars: '',
  apostrophe: "'", casing: 'default' as const, splitAtHyphen: true,
};

export function source(id: string, text: string): Source {
  return { id, title: `Text ${id}`, text, shareText: true, sha256: id.padStart(64, '0'), words: text.split(/\s+/).filter(Boolean).length };
}

export function projectWith(sources: Source[] = [], more: Partial<Project> = {}): Project {
  const project = createProject(YORUBA, { title: 'Ìwé' });
  return { ...project, sources, ...more };
}

export const yes = (word: string): Decision => ({ word, verdict: 'yes' });
export const no = (word: string): Decision => ({ word, verdict: 'no' });

/** A promise with its handles outside. */
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** Lets everything that is ready to go on do so. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
