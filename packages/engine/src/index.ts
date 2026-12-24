import { codecFor, declaredEncoding, type Codec } from './encoding.ts';
import { sharedRuntime, type EngineOptions, type Runtime } from './runtime.ts';

export { engineLicenceNotice } from './licence.ts';
export type { EngineOptions } from './runtime.ts';

/** Real Hunspell with one dictionary loaded. */
export interface Engine {
  check(word: string): boolean;
  suggest(word: string, max?: number): string[];
  /** Frees the dictionary's memory. WebAssembly memory is not garbage collected, so call it. */
  dispose(): void;
}

/**
 * Opens a dictionary in real Hunspell. Any number can be open at once; they share one WebAssembly instance,
 * so `options` only matter until the first one has loaded.
 */
export async function createEngine(
  aff: string | Uint8Array,
  dic: string | Uint8Array,
  options: EngineOptions = {},
): Promise<Engine> {
  // Text that is already decoded has to go back to the bytes the affix file promises.
  const encoding = declaredEncoding(typeof aff === 'string' ? aff : latin1(aff));
  const affBytes = typeof aff === 'string' ? encodeFile(aff, encoding, '.aff') : aff;
  const dicBytes = typeof dic === 'string' ? encodeFile(dic, encoding, '.dic') : dic;
  const runtime = await sharedRuntime(options);
  const handle = runtime.open(affBytes, dicBytes);
  return new OpenDictionary(runtime, handle, codecFor(runtime.encoding(handle)));
}

class OpenDictionary implements Engine {
  readonly #runtime: Runtime;
  readonly #codec: Codec;
  #handle: number | null;

  constructor(runtime: Runtime, handle: number, codec: Codec) {
    this.#runtime = runtime;
    this.#handle = handle;
    this.#codec = codec;
  }

  check(word: string): boolean {
    const handle = this.#open();
    const bytes = this.#codec.encode(word);
    return bytes !== null && this.#runtime.spell(handle, bytes);
  }

  suggest(word: string, max = 8): string[] {
    const handle = this.#open();
    const bytes = this.#codec.encode(word);
    if (bytes === null) return [];
    return this.#runtime.suggest(handle, bytes).slice(0, max).map((found) => this.#codec.decode(found));
  }

  dispose(): void {
    if (this.#handle === null) return;
    this.#runtime.close(this.#handle);
    this.#handle = null;
  }

  #open(): number {
    if (this.#handle === null) throw new Error('This dictionary has been closed.');
    return this.#handle;
  }
}

function encodeFile(text: string, encoding: string, file: string): Uint8Array {
  const bytes = codecFor(encoding).encode(text);
  if (bytes === null) {
    throw new Error(`The ${file} text has letters that ${encoding} cannot write. Add the line "SET UTF-8" to the .aff file.`);
  }
  return bytes;
}

function latin1(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}
