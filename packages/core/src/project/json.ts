import { compareWords } from '../util.ts';
import { ProjectError } from './errors.ts';
import { refuseConflictMarkers } from './tsv.ts';

/** Reading and writing the JSON files of a project: checked on the way in, always in one key order on the way out. */

export type JsonObject = Record<string, unknown>;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseJson(text: string, path: string): JsonObject {
  refuseConflictMarkers(text, path);
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new ProjectError('bad-json', `this is not valid JSON (${(error as Error).message}).`, path);
  }
  if (!isObject(value)) throw new ProjectError('bad-json', 'this has to be a JSON object.', path);
  return value;
}

export function writeJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

/**
 * The known keys in the documented order, then whatever a newer version of the program
 * put there, sorted. undefined values are left out.
 */
export function inOrder(value: object, known: readonly string[]): JsonObject {
  const source = value as JsonObject;
  const extra = Object.keys(source).filter((key) => !known.includes(key)).sort(compareWords);
  const out: JsonObject = {};
  for (const key of [...known, ...extra]) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

/** Typed access to one JSON object. Every complaint names the file and the value. */
export class Fields {
  readonly raw: JsonObject;
  readonly #path: string;
  readonly #at: string;

  constructor(raw: JsonObject, path: string, at = '') {
    this.raw = raw;
    this.#path = path;
    this.#at = at;
  }

  fail(key: string, wanted: string): never {
    throw new ProjectError('bad-value', `"${this.#at}${key}" has to be ${wanted}.`, this.#path);
  }

  /** Everything that is not in `known`, to be carried along. */
  unknown(known: readonly string[]): JsonObject {
    const out: JsonObject = {};
    for (const [key, value] of Object.entries(this.raw)) {
      // Assigning to "__proto__" would change the object instead of adding a key.
      if (!known.includes(key) && key !== '__proto__') out[key] = value;
    }
    return out;
  }

  text(key: string, fallback?: string): string {
    const value = this.raw[key] ?? fallback;
    return typeof value === 'string' ? value : this.fail(key, 'a piece of text');
  }

  optionalText<K extends string>(key: K): { [P in K]?: string } {
    if (this.raw[key] === undefined || this.raw[key] === null) return {};
    return { [key]: this.text(key) } as { [P in K]?: string };
  }

  bool(key: string, fallback: boolean): boolean {
    const value = this.raw[key] ?? fallback;
    return typeof value === 'boolean' ? value : this.fail(key, 'true or false');
  }

  number(key: string, fallback: number): number {
    const value = this.raw[key] ?? fallback;
    return typeof value === 'number' ? value : this.fail(key, 'a number');
  }

  oneOf<T extends string>(key: string, allowed: readonly T[], fallback?: T): T {
    const value = this.raw[key] ?? fallback;
    const found = allowed.find((option) => option === value);
    return found ?? this.fail(key, `one of ${allowed.map((option) => `"${option}"`).join(', ')}`);
  }

  texts(key: string): string[] {
    return this.#list(key).map((value, i) => (typeof value === 'string' ? value : this.fail(`${key}[${i}]`, 'a piece of text')));
  }

  object(key: string): Fields {
    const value = this.raw[key] ?? {};
    return isObject(value) ? new Fields(value, this.#path, `${this.#at}${key}.`) : this.fail(key, 'an object');
  }

  objects(key: string): Fields[] {
    return this.#list(key).map((value, i) =>
      isObject(value)
        ? new Fields(value, this.#path, `${this.#at}${key}[${i}].`)
        : this.fail(`${key}[${i}]`, 'an object'),
    );
  }

  #list(key: string): unknown[] {
    const value = this.raw[key] ?? [];
    return Array.isArray(value) ? value : this.fail(key, 'a list');
  }
}
