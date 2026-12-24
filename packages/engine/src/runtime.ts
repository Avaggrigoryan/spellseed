import createModule from 'hunspell-wasm/wasm/hunspell.js';

/** Where the WebAssembly bytes come from. Without either, the package's own file is used. */
export interface EngineOptions {
  wasmBinary?: Uint8Array | ArrayBuffer;
  wasmUrl?: string;
}

/** The part of the emscripten module we use: Hunspell's C API and the in-memory file system. */
interface HunspellModule {
  /** Replaced whenever the memory grows, so never keep a reference across calls. */
  HEAPU8: Uint8Array;
  HEAPU32: Uint32Array;
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    unlink(path: string): void;
  };
  _malloc(bytes: number): number;
  _free(pointer: number): void;
  _Hunspell_create(affPath: number, dicPath: number): number;
  _Hunspell_destroy(handle: number): void;
  _Hunspell_spell(handle: number, word: number): number;
  _Hunspell_suggest(handle: number, listOut: number, word: number): number;
  _Hunspell_free_list(handle: number, list: number, count: number): void;
  _Hunspell_get_dic_encoding(handle: number): number;
}

interface ModuleSettings {
  wasmBinary?: Uint8Array | ArrayBuffer;
  print(text: string): void;
  printErr(text: string): void;
}

// The published types declare a function without parameters; emscripten factories take settings.
const instantiate = createModule as (settings: ModuleSettings) => Promise<HunspellModule>;

const AFF_PATH = '/current.aff';
const DIC_PATH = '/current.dic';

/** Hunspell itself refuses words of 300 bytes and more; anything near this size is not a word. */
const INPUT_BYTES = 1024;

/** One WebAssembly instance, shared by all open dictionaries. Every call runs to completion, so they cannot interfere. */
export class Runtime {
  /** Set after a crash inside WebAssembly, when the memory can no longer be trusted. */
  broken = false;
  readonly #module: HunspellModule;
  /** Reused for every word: allocating per call would double the cost of a check. */
  readonly #input: number;
  readonly #listOut: number;

  constructor(module: HunspellModule) {
    this.#module = module;
    this.#input = module._malloc(INPUT_BYTES);
    this.#listOut = module._malloc(4);
  }

  open(aff: Uint8Array, dic: Uint8Array): number {
    return this.#guard((module) => {
      module.FS.writeFile(AFF_PATH, aff);
      module.FS.writeFile(DIC_PATH, dic);
      const paths = module._malloc(64);
      const half = paths + 32;
      this.#writeString(ascii(AFF_PATH), paths);
      this.#writeString(ascii(DIC_PATH), half);
      const handle = module._Hunspell_create(paths, half);
      module._free(paths);
      module.FS.unlink(AFF_PATH);
      module.FS.unlink(DIC_PATH);
      if (handle === 0) throw new Error('Hunspell could not open this dictionary.');
      return handle;
    });
  }

  close(handle: number): void {
    if (!this.broken) this.#guard((module) => module._Hunspell_destroy(handle));
  }

  encoding(handle: number): string {
    return this.#guard((module) => String.fromCharCode(...this.#readString(module._Hunspell_get_dic_encoding(handle))));
  }

  spell(handle: number, word: Uint8Array): boolean {
    if (!fits(word)) return false;
    return this.#guard((module) => {
      this.#writeString(word, this.#input);
      return module._Hunspell_spell(handle, this.#input) !== 0;
    });
  }

  suggest(handle: number, word: Uint8Array): Uint8Array[] {
    if (!fits(word)) return [];
    return this.#guard((module) => {
      this.#writeString(word, this.#input);
      const count = module._Hunspell_suggest(handle, this.#listOut, this.#input);
      if (count <= 0) return [];
      const list = module.HEAPU32[this.#listOut >> 2]!;
      const words: Uint8Array[] = [];
      for (let i = 0; i < count; i++) words.push(this.#readString(module.HEAPU32[(list >> 2) + i]!));
      module._Hunspell_free_list(handle, this.#listOut, count);
      return words;
    });
  }

  /** Runs one operation; a crash inside WebAssembly retires this instance instead of leaving it half-working. */
  #guard<T>(operation: (module: HunspellModule) => T): T {
    if (this.broken) throw new Error('The Hunspell engine crashed earlier. Open the dictionary again.');
    try {
      return operation(this.#module);
    } catch (error) {
      if (error instanceof Error && !(error instanceof WebAssembly.RuntimeError)) throw error;
      this.broken = true;
      // C++ exceptions surface as bare numbers, which would tell the caller nothing.
      throw new Error('The Hunspell engine crashed on this dictionary.', { cause: error });
    }
  }

  #writeString(bytes: Uint8Array, pointer: number): void {
    this.#module.HEAPU8.set(bytes, pointer);
    this.#module.HEAPU8[pointer + bytes.length] = 0;
  }

  #readString(pointer: number): Uint8Array {
    const heap = this.#module.HEAPU8;
    return heap.slice(pointer, heap.indexOf(0, pointer));
  }
}

/** Strings end at the first zero byte in C, so a word containing one would be checked only in part. */
function fits(word: Uint8Array): boolean {
  return word.length < INPUT_BYTES && !word.includes(0);
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

let shared: Promise<Runtime> | undefined;

/** The one instance of this process or worker. A failed start or a crash is forgotten, so the next call starts afresh. */
export async function sharedRuntime(options: EngineOptions): Promise<Runtime> {
  // Assigned before anything is awaited: two dictionaries opened at the same time must not start two instances.
  const starting = (shared ??= start(options));
  const runtime = await starting.catch((error: unknown) => {
    if (shared === starting) shared = undefined;
    throw error;
  });
  if (!runtime.broken) return runtime;
  if (shared === starting) shared = undefined;
  return sharedRuntime(options);
}

async function start({ wasmBinary, wasmUrl }: EngineOptions): Promise<Runtime> {
  const messages: string[] = [];
  const settings: ModuleSettings = {
    print: () => {},
    printErr: (text) => void messages.push(text),
  };
  // Fetching here rather than inside emscripten gives one clear error for a missing file.
  const binary = wasmBinary ?? (wasmUrl === undefined ? undefined : await download(wasmUrl));
  if (binary) settings.wasmBinary = binary;
  try {
    return new Runtime(await instantiate(settings));
  } catch (error) {
    throw new Error(`The Hunspell engine could not start. ${messages[0] ?? String(error)}`, { cause: error });
  }
}

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`The Hunspell engine could not be loaded from ${url} (${response.status}).`);
  return response.arrayBuffer();
}
