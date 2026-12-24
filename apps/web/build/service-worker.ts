import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { transformWithOxc, type Plugin, type ResolvedConfig } from 'vite';

export type PrecacheEntry = [path: string, hash: string];

const hashOf = (content: string | Uint8Array) => createHash('sha256').update(content).digest('hex').slice(0, 16);

/** Turns the worker's source into the file that ships, with the list of everything it has to keep. */
export async function renderServiceWorker(source: string, files: PrecacheEntry[]): Promise<string> {
  const sorted = [...files].sort(([a], [b]) => (a < b ? -1 : 1));
  const version = hashOf(JSON.stringify(sorted));
  const { code } = await transformWithOxc(source, 'service-worker.ts');
  return code
    .replace('__VERSION__', () => JSON.stringify(version))
    .replace('__PRECACHE__', () => JSON.stringify(sorted, null, 1));
}

async function filesBelow(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

/** Writes sw.js next to index.html, knowing every file of the finished build and its content hash. */
export function serviceWorker(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'spellseed-service-worker',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    generateBundle: {
      // After Vite has added index.html to the bundle.
      order: 'post',
      async handler(_options, bundle) {
        const files: PrecacheEntry[] = Object.values(bundle)
          .filter((file) => !file.fileName.endsWith('.map'))
          .map((file) => [file.fileName, hashOf(file.type === 'chunk' ? file.code : file.source)]);
        for (const path of await filesBelow(config.publicDir)) {
          files.push([relative(config.publicDir, path).split(sep).join('/'), hashOf(await readFile(path))]);
        }
        const source = await readFile(join(config.root, 'src/service-worker.ts'), 'utf8');
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: await renderServiceWorker(source, files) });
      },
    },
  };
}
