import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandWildcards, filesBelow, locate, type Place } from '../src/files/paths.ts';
import { put, scratch } from './helpers.ts';

/** Paths the way this system writes them. */
const here = (...files: string[]): string[] => files.map((file) => file.replaceAll('/', path.sep));

describe('expandWildcards', () => {
  const folder = scratch();
  const place: Place = { folder, platform: 'linux' };
  mkdirSync(path.join(folder, 'news/2025'), { recursive: true });
  mkdirSync(path.join(folder, 'news/2026'));
  for (const name of ['news/2025/b.txt', 'news/2025/a.txt', 'news/2026/a.txt', 'news/2026/A.TXT', 'news/2026/.hidden.txt', 'news/2026/ẹ̀kọ́.txt', 'whats.txt']) {
    writeFileSync(path.join(folder, name), '');
  }
  // On Windows no name can have a "?", and there as on most Macs "a.txt" and "A.TXT" are one file.
  const takesQuestionMarks = process.platform !== 'win32';
  if (takesQuestionMarks) writeFileSync(path.join(folder, 'what?.txt'), '');
  const tellsCapitalsApart = readdirSync(path.join(folder, 'news/2026')).includes('A.TXT');

  it('finds files in several folders, in a fixed order', () => {
    expect(expandWildcards(['news/*/a.txt', 'whats.txt'], place)).toEqual(here('news/2025/a.txt', 'news/2026/a.txt', 'whats.txt'));
    expect(expandWildcards(['news/2025/*.txt'], place)).toEqual(here('news/2025/a.txt', 'news/2025/b.txt'));
    expect(expandWildcards(['news/2026/ẹ*.txt'], place)).toEqual(here('news/2026/ẹ̀kọ́.txt'));
  });

  it.skipIf(!tellsCapitalsApart)('looks at capitals only where the file system does', () => {
    expect(expandWildcards(['news/2026/a.t*'], place)).toEqual(here('news/2026/a.txt'));
    expect(expandWildcards(['news/2026/a.t*'], { ...place, platform: 'win32' })).toEqual(here('news/2026/A.TXT', 'news/2026/a.txt'));
  });

  it('understands both kinds of slashes on Windows', () => {
    expect(expandWildcards(['news\\2025/*.txt'], { ...place, platform: 'win32' })).toEqual(here('news/2025/a.txt', 'news/2025/b.txt'));
  });

  it.skipIf(!takesQuestionMarks)('prefers a file that really has such a name', () => {
    expect(expandWildcards(['what?.txt'], place)).toEqual(['what?.txt']);
  });

  it('says so when nothing fits', () => {
    expect(() => expandWildcards(['*.docx'], place)).toThrow('No file fits "*.docx".');
  });

  it('treats everything else in a pattern as letters', () => {
    put(folder, 'a+b(1).txt', '');
    expect(expandWildcards(['a+b(*).txt'], place)).toEqual(['a+b(1).txt']);
    expect(() => expandWildcards(['a.b*'], place)).toThrow();
  });

  it('lists what is in a folder and below, without hidden files', () => {
    expect(filesBelow('news/2026', place)).toEqual(here(...(tellsCapitalsApart ? ['news/2026/A.TXT'] : []), 'news/2026/a.txt', 'news/2026/ẹ̀kọ́.txt'));
  });
});

describe('locate', () => {
  it('starts from the folder of the person', () => {
    expect(locate('a/../b', { folder: '/home/x', platform: 'linux' })).toBe(path.resolve('/home/x/b'));
    expect(locate('/a', { folder: '/home/x', platform: 'linux' })).toBe(path.resolve('/a'));
  });
});
