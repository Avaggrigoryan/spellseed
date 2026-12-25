import { DictionaryError, ImportError, ProjectError, ZipError } from '@spellseed/core';
import { checkCount, closest, readArguments, type Command, type Outcome } from './command.ts';
import { addCommand } from './commands/add.ts';
import { appCommand } from './commands/app.ts';
import { auditCommand } from './commands/audit.ts';
import { buildCommand } from './commands/build.ts';
import { copyCommand } from './commands/copy.ts';
import { exampleCommand } from './commands/example.ts';
import { lintCommand } from './commands/lint.ts';
import { measureCommand } from './commands/measure.ts';
import { mergeCommand } from './commands/merge.ts';
import { newCommand } from './commands/new.ts';
import { settleCommand } from './commands/settle.ts';
import { statusCommand } from './commands/status.ts';
import { teachCommand } from './commands/teach.ts';
import { wordsCommand } from './commands/words.ts';
import { CliError, FINE, UsageError, type ExitCode } from './errors.ts';
import { explainFileError } from './files/errors.ts';
import { printHelp, printOverview, type CommandGroup } from './help.ts';
import type { Surroundings } from './surroundings.ts';
import { Terminal } from './terminal.ts';
import { VERSION } from './version.ts';

export const GROUPS: readonly CommandGroup[] = [
  { title: 'Begin here', commands: [appCommand, exampleCommand] },
  { title: 'Make a dictionary', commands: [newCommand, addCommand, statusCommand, wordsCommand, teachCommand, measureCommand, buildCommand] },
  { title: 'Work together', commands: [copyCommand, mergeCommand, settleCommand] },
  { title: 'Look at a dictionary you already have', commands: [auditCommand, lintCommand] },
];

const COMMANDS = GROUPS.flatMap(({ commands }) => commands);

function commandNamed(name: string): Command {
  const command = COMMANDS.find((one) => one.name === name);
  if (command !== undefined) return command;
  const meant = closest(name, COMMANDS.map((one) => one.name));
  throw new UsageError(
    name.startsWith('-') ? `The command comes first, before options such as ${name}.` : `There is no command "${name}".`,
    `${meant === undefined ? '' : `Did you mean "${meant}"? `}All commands: spellseed --help`,
  );
}

/** Errors of the packages explain themselves. Anything else is a mistake in this program. */
function explained(error: unknown, platform: NodeJS.Platform): CliError {
  if (error instanceof CliError) return error;
  if (error instanceof DictionaryError || error instanceof ImportError || error instanceof ProjectError || error instanceof ZipError) {
    return new CliError(error.message);
  }
  // Files can vanish or get locked at any moment, also where nobody expected it.
  const { path } = error as { path?: unknown };
  const asFile = typeof path === 'string' ? explainFileError(error, path, 'read', platform) : null;
  if (asFile instanceof CliError) return asFile;
  return new CliError(
    `Something went wrong inside of Spellseed: ${error instanceof Error ? error.message : String(error)}`,
    'This is a mistake in the program and not yours. Your files were not left half written. For the details, set SPELLSEED_DEBUG=1 and run the command again.',
  );
}

function writeJson(data: object, { out, platform }: Surroundings): void {
  const json = JSON.stringify(data, null, 2);
  // Windows PowerShell takes piped text for an old code page. Letters written as numbers survive that. Characters that
  // could make a terminal do something are always written so.
  const unsafe = platform === 'win32' && !out.isTTY ? /[\u007f-\uffff]/g : /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g;
  out.write(`${json.replace(unsafe, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`);
}

function report(error: unknown, asJson: boolean, around: Surroundings): ExitCode {
  const { message, hint, exitCode } = explained(error, around.platform);
  const terminal = new Terminal(around.err, around.env);
  if (around.env['SPELLSEED_DEBUG'] === '1' && error instanceof Error) terminal.line(`${error.stack}\n`);
  if (asJson) writeJson({ error: { message, ...(hint === undefined ? {} : { hint }) } }, around);
  terminal.text(terminal.bold(message));
  for (const line of hint?.split('\n') ?? []) terminal.text(line, 0, 4);
  return exitCode;
}

function deliver({ data, print, exitCode = FINE }: Outcome, asJson: boolean, around: Surroundings): ExitCode {
  if (asJson) writeJson(data, around);
  else print(new Terminal(around.out, around.env));
  return exitCode;
}

/** Runs one command line. Everything that goes wrong becomes a message and an exit code. */
export async function run(argv: readonly string[], around: Surroundings): Promise<ExitCode> {
  const [name, ...rest] = argv;
  const asJson = rest.includes('--json');
  try {
    if (name === '--version' || name === '-v' || name === '-V' || name === 'version') {
      around.out.write(`${VERSION}\n`);
      return FINE;
    }
    const asksForHelp = name === undefined || name === '--help' || name === '-h' || name === 'help';
    if (asksForHelp && rest.length === 0) {
      printOverview(new Terminal(around.out, around.env), VERSION, GROUPS);
      return FINE;
    }
    const command = commandNamed(asksForHelp ? rest[0]! : name);
    const args = readArguments(command, asksForHelp ? ['--help'] : rest);
    if (args.has('help')) {
      printHelp(new Terminal(around.out, around.env), command);
      return FINE;
    }
    checkCount(command, args);
    return deliver(await command.run(args, around), asJson, around);
  } catch (error) {
    return report(error, asJson, around);
  }
}
