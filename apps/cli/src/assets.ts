import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readZip } from '@spellseed/core';

/** What the program brings along besides its own code. Where it is depends on how the program was packed. */
export interface Assets {
  /** The files of the web app by their address, with / between folders. */
  webApp(): Map<string, Uint8Array>;
  hunspellWasm(): Uint8Array;
}

/** Files lying next to the program. */
export function assetsInFolders(webFolder: string, wasmFile: string): Assets {
  return {
    webApp() {
      const files = readdirSync(webFolder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
      return new Map(files.map(({ parentPath, name }) => {
        const file = path.join(parentPath, name);
        return [path.relative(webFolder, file).split(path.sep).join('/'), readFileSync(file)];
      }));
    },
    hunspellWasm: () => readFileSync(wasmFile),
  };
}

/** The web app in one archive, for the programs that are a single file. */
export function assetsInArchive(webArchive: string, wasmFile: string): Assets {
  return {
    webApp: () => readZip(readFileSync(webArchive)),
    hunspellWasm: () => readFileSync(wasmFile),
  };
}
