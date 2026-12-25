import { parseArgs } from 'node:util';
import { UsageError, type ExitCode } from './errors.ts';
import type { Surroundings } from './surroundings.ts';
import type { Terminal } from './terminal.ts';

export interface OptionSpec {
  name: string;
  /** What to write after it, for the help text. An option without it is a switch. */
  value?: string;
  /** May be given several times. */
  many?: boolean;
  about: string;
}

/** What a command found or did, for people and for programs. */
export interface Outcome {
  /** Printed as it is with --json. */
  data: object;
  print(terminal: Terminal): void;
  exitCode?: ExitCode;
}

export interface Command {
  name: string;
  /** What follows the name, as shown in the help text. */
  usage: string;
  /** One line for the list of commands. */
  summary: string;
  /** Paragraphs. */
  about: string[];
  options: OptionSpec[];
  examples: { line: string; about: string }[];
  /** How many words may follow the command besides options. `atMost` is unlimited when missing. */
  takes: { atLeast: number; atMost?: number };
  run(args: Arguments, around: Surroundings): Outcome | Promise<Outcome>;
}

/** Every command has these. */
export const COMMON_OPTIONS: readonly OptionSpec[] = [
  { name: 'json', about: 'Print the result as JSON, for other programs.' },
  { name: 'help', about: 'Explain this command.' },
];

type Value = string | string[] | true;

/** What was written after the name of a command. */
export class Arguments {
  /** Everything that is not an option, in order. */
  readonly rest: readonly string[];
  readonly #values: ReadonlyMap<string, Value>;

  constructor(rest: readonly string[], values: ReadonlyMap<string, Value>) {
    this.rest = rest;
    this.#values = values;
  }

  has(name: string): boolean {
    return this.#values.has(name);
  }

  text(name: string): string | undefined {
    const value = this.#values.get(name);
    return typeof value === 'string' ? value : undefined;
  }

  texts(name: string): string[] {
    const value = this.#values.get(name);
    return Array.isArray(value) ? value : [];
  }

  whole(name: string, least: number, most = Number.MAX_SAFE_INTEGER): number | undefined {
    const text = this.text(name);
    if (text === undefined) return undefined;
    const value = /^\d+$/.test(text) ? Number(text) : NaN;
    if (value >= least && value <= most) return value;
    const range = most === Number.MAX_SAFE_INTEGER ? `${least} or more` : `from ${least} to ${most}`;
    throw new UsageError(`--${name} has to be a whole number, ${range}, not "${text}".`);
  }

  oneOf<T extends string>(name: string, allowed: readonly T[]): T | undefined {
    const text = this.text(name);
    if (text === undefined || (allowed as readonly string[]).includes(text)) return text as T | undefined;
    throw new UsageError(`--${name} cannot be "${text}".`, `Possible: ${allowed.join(', ')}.`);
  }
}

/** Letters that have to be changed, or swapped with their neighbour, to get from one word to the other. */
function distance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const above = rows[i - 1]!;
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const isSwap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row.push(Math.min(
        above[j]! + 1, row[j - 1]! + 1, above[j - 1]! + Number(a[i - 1] !== b[j - 1]), isSwap ? rows[i - 2]![j - 2]! + 1 : Infinity,
      ));
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** The known word that was probably meant, if any comes close. */
export function closest(typed: string, known: readonly string[]): string | undefined {
  const near = known
    .map((name) => ({ name, far: distance(typed.toLowerCase(), name) }))
    .sort((a, b) => a.far - b.far)[0];
  return near !== undefined && near.far <= Math.max(1, Math.floor(typed.length / 3)) ? near.name : undefined;
}

/** Sorts what was typed into options and the rest, and complains in plain words. */
export function readArguments(command: Command, argv: readonly string[]): Arguments {
  const specs = [...command.options, ...COMMON_OPTIONS];
  const { tokens } = parseArgs({
    args: [...argv],
    // Checked here instead, because the messages of parseArgs are written for programmers.
    strict: false,
    tokens: true,
    allowPositionals: true,
    options: {
      ...Object.fromEntries(specs.map(({ name, value }) => [name, { type: value === undefined ? 'boolean' : 'string' } as const])),
      help: { type: 'boolean', short: 'h' },
    },
  });
  const more = `See: spellseed ${command.name} --help`;
  const values = new Map<string, Value>();
  const rest: string[] = [];
  for (const token of tokens) {
    if (token.kind === 'positional') rest.push(token.value);
    if (token.kind !== 'option') continue;
    const spec = specs.find(({ name }) => name === token.name);
    if (spec === undefined) {
      const meant = closest(token.name, specs.map(({ name }) => name));
      throw new UsageError(`"${command.name}" has no option ${token.rawName}.`, meant === undefined ? more : `Did you mean --${meant}? ${more}`);
    }
    if (spec.value === undefined) {
      if (token.value !== undefined) throw new UsageError(`--${spec.name} takes no value.`, more);
      values.set(spec.name, true);
      continue;
    }
    // "--title --private" is a forgotten title and not a text called "--private".
    if (token.value === undefined || (!token.inlineValue && token.value.startsWith('--'))) {
      throw new UsageError(`--${spec.name} needs a value: --${spec.name} ${spec.value}`, more);
    }
    if (spec.many) values.set(spec.name, [...((values.get(spec.name) as string[] | undefined) ?? []), token.value]);
    else if (values.has(spec.name)) throw new UsageError(`--${spec.name} is given twice.`, more);
    else values.set(spec.name, token.value);
  }
  return new Arguments(rest, values);
}

/** Separate from reading, because "spellseed add --help" is not a mistake. */
export function checkCount(command: Command, { rest }: Arguments): void {
  const { atLeast, atMost = Infinity } = command.takes;
  const usage = `Write it like this: spellseed ${command.name} ${command.usage}`;
  if (rest.length < atLeast) throw new UsageError('Something is missing in this command.', usage);
  if (rest.length > atMost) {
    throw new UsageError(`There is too much in this command: "${rest[atMost]!}".`, `${usage}\nA name with spaces in it needs quotation marks around it.`);
  }
}
