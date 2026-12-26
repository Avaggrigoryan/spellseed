import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { assetsInFolders } from '../src/assets.ts';
import { run } from '../src/program.ts';
import type { Surroundings } from '../src/surroundings.ts';

const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));
const SOURCE = path.join(REPOSITORY, 'apps/cli/src/entries/source.ts');

/** A folder that is gone when the tests of the file are over. */
export function scratch(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'spellseed-test-'));
  afterAll(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export function put(folder: string, name: string, content: string | Uint8Array): string {
  writeFileSync(path.join(folder, name), content);
  return name;
}

export interface Result {
  code: number;
  out: string;
  err: string;
}

/** Runs a command inside of this process, in a folder, with no terminal attached. */
export async function cli(folder: string, args: string[], more: Partial<Surroundings> & { stdin?: string } = {}): Promise<Result> {
  const { stdin = '', ...rest } = more;
  const result = { out: '', err: '' };
  const code = await run(args, {
    out: { write: (text) => (result.out += text) },
    err: { write: (text) => (result.err += text) },
    input: () => new TextEncoder().encode(stdin),
    env: { SOURCE_DATE_EPOCH: '1772323200' },
    platform: process.platform,
    folder,
    assets: assetsInFolders(path.join(REPOSITORY, 'apps/web/dist'), path.join(REPOSITORY, 'node_modules/hunspell-wasm/wasm/hunspell.wasm')),
    ...rest,
  });
  return { code, ...result };
}

/** The same with --json, for a command that has to work. */
export async function data(folder: string, args: string[], more?: Parameters<typeof cli>[2]): Promise<Record<string, any>> {
  const { out } = await cli(folder, [...args, '--json'], more);
  return JSON.parse(out) as Record<string, any>;
}

/** Runs the program the way a shell does. */
export function program(folder: string, args: string[], env: Record<string, string> = {}, input = ''): Result {
  // Where FORCE_COLOR is set, as on GitHub, Node.js itself warns on the error output that NO_COLOR is ignored.
  const { FORCE_COLOR: _, ...surroundings } = process.env;
  const { status, stdout, stderr } = spawnSync(process.execPath, [SOURCE, ...args], {
    cwd: folder, input, encoding: 'utf8', env: { ...surroundings, NO_COLOR: '', SPELLSEED_DEBUG: '', ...env },
  });
  return { code: status ?? -1, out: stdout, err: stderr };
}

/** One text of its own for some languages, with enough repetition for a few words to be accepted. */
export const SAMPLES = {
  yo: 'Ẹ̀tọ́ ni ẹ̀kọ́ jẹ́. Gbogbo ènìyàn ló ní ẹ̀tọ́ sí ẹ̀kọ́. Ẹ̀kọ́ dára, ẹ̀kọ́ ṣe pàtàkì. Ẹ̀tọ́ wa ni.\n',
  hy: 'Լեզուն մերն է։ Մեր լեզուն գեղեցիկ է։ Մենք սիրում ենք մեր լեզուն, և լեզուն ապրում է։\n',
  'az-Arab': 'بیزیم دیلیمیز گؤزلدیر. دیلیمیز بیزیمدیر، بیزیم دیلیمیز یاشاییر. دیلیمیز وار.\n',
  'crh-Latn': 'Bizim tilimiz güzeldir. Tilimiz bizimdir, İlk kitap tilimiz içündir. Isıq tilimiz.\n',
} as const;
