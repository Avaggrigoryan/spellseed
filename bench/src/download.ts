import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pinned, PinnedFile } from './languages.ts';

export const CACHE = fileURLToPath(new URL('../.cache/', import.meta.url));

/** Where a file is kept after the first download. The commit is part of the path, so a new pin never meets an old file. */
const placeOf = ({ repository, commit }: Pinned, file: PinnedFile): string =>
  join(CACHE, ...repository.split('/'), commit.slice(0, 12), ...file.path.split('/'));

export async function isKept(from: Pinned, file: PinnedFile): Promise<boolean> {
  return stat(placeOf(from, file)).then(({ size }) => size === file.bytes, () => false);
}

/** Fetches a file once, and checks every time that it is, byte for byte, the one this benchmark was made with. */
export async function fetchPinned(from: Pinned, file: PinnedFile): Promise<Uint8Array> {
  const place = placeOf(from, file);
  const kept = await readFile(place).catch(() => null);
  if (kept && sha256(kept) === file.sha256) return kept;

  const url = `https://raw.githubusercontent.com/${from.repository}/${from.commit}/${file.path}`;
  const bytes = await download(url);
  const found = sha256(bytes);
  if (found !== file.sha256) {
    throw new Error(`${url}\nis not the file this benchmark was made with. Expected SHA-256 ${file.sha256}, got ${found}.`);
  }
  await mkdir(dirname(place), { recursive: true });
  // Under another name first, so that an interrupted run leaves no half file behind.
  const unfinished = `${place}.${process.pid}.part`;
  await writeFile(unfinished, bytes);
  await rename(unfinished, place);
  return bytes;
}

const ATTEMPTS = 3;

async function download(url: string): Promise<Uint8Array> {
  let problem: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
      problem = new Error(`the server answered ${response.status}`);
      if (response.status < 500) break;
    } catch (error) {
      problem = error;
    }
  }
  const hint = process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY ? ' Behind a proxy, set NODE_USE_ENV_PROXY=1.' : '';
  throw new Error(`Could not download ${url}: ${problem instanceof Error ? problem.message : String(problem)}.${hint}`);
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
