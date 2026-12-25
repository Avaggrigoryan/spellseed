import { createHash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CACHE, fetchPinned, isKept } from '../src/download.ts';
import { languages, references } from '../src/languages.ts';

const content = 'a small file';
const file = { path: 'some/file.txt', bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') };
const from = { repository: 'test-owner/test-repository', commit: '0123456789abcdef0123456789abcdef01234567', licence: '' };
const place = join(CACHE, 'test-owner', 'test-repository', '0123456789ab', 'some', 'file.txt');

const answer = (...responses: (() => Response)[]) => {
  const fetched = vi.fn(async () => (responses.length > 1 ? responses.shift()! : responses[0]!)());
  vi.stubGlobal('fetch', fetched);
  return fetched;
};

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(join(CACHE, 'test-owner'), { recursive: true, force: true });
});

describe('fetchPinned', () => {
  test('fetches once, at the pinned commit, and keeps the file', async () => {
    const fetched = answer(() => new Response(content));
    expect(await isKept(from, file)).toBe(false);
    expect(Buffer.from(await fetchPinned(from, file)).toString()).toBe(content);
    expect(Buffer.from(await fetchPinned(from, file)).toString()).toBe(content);
    expect(fetched.mock.calls).toEqual([[`https://raw.githubusercontent.com/${from.repository}/${from.commit}/some/file.txt`]]);
    expect(await isKept(from, file)).toBe(true);
  });

  test('refuses a file that is not the expected one, and does not keep it', async () => {
    answer(() => new Response('another file'));
    await expect(fetchPinned(from, file)).rejects.toThrow(/is not the file this benchmark was made with/);
    await expect(readFile(place)).rejects.toThrow();
  });

  test('fetches again when the kept file was damaged', async () => {
    const fetched = answer(() => new Response(content));
    await fetchPinned(from, file);
    await writeFile(place, 'a small fime');
    expect(Buffer.from(await fetchPinned(from, file)).toString()).toBe(content);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  test('tries again after a hiccup of the server, but not when the file is not there', async () => {
    const hiccup = answer(() => new Response('', { status: 503 }), () => new Response(content));
    await fetchPinned(from, file);
    expect(hiccup).toHaveBeenCalledTimes(2);
    await rm(place);
    const missing = answer(() => new Response('', { status: 404 }));
    await expect(fetchPinned(from, file)).rejects.toThrow(/404/);
    expect(missing).toHaveBeenCalledTimes(1);
  });
});

test('every download is pinned to a commit and has a checksum and a licence', () => {
  for (const { treebank, judge } of [...languages, ...references]) {
    for (const { commit, licence } of [treebank, ...(judge ? [judge] : [])]) {
      expect(commit).toMatch(/^[0-9a-f]{40}$/);
      expect(licence).not.toBe('');
    }
    for (const pinned of [treebank.train, treebank.dev, treebank.test, judge?.aff, judge?.dic]) if (pinned) expect(pinned.sha256).toMatch(/^[0-9a-f]{64}$/);
  }
});
