import { COMMON_OPTIONS, type Command, type OptionSpec } from './command.ts';
import type { Terminal } from './terminal.ts';

export interface CommandGroup {
  title: string;
  commands: Command[];
}

/** What people see first. The app is at the top, because most of them never need more. */
export function printOverview(terminal: Terminal, version: string, groups: readonly CommandGroup[]): void {
  terminal.line(`${terminal.bold('Spellseed')} ${version}`);
  terminal.text('Grow a spell checker for your language from texts you already have. Nothing leaves this computer.');
  const width = Math.max(...groups.flatMap(({ commands }) => commands.map(({ name }) => name.length)));
  for (const { title, commands } of groups) {
    terminal.line();
    terminal.heading(title);
    terminal.table(commands.map(({ name, summary }) => [`spellseed ${name.padEnd(width)}`, summary]));
  }
  terminal.line();
  terminal.text('spellseed <command> --help says more about a command, with examples.');
  terminal.text('A project is a folder, or one file with a name that ends in .spellseed.');
}

function optionRow({ name, value }: OptionSpec): string {
  return `--${name}${value === undefined ? '' : ` ${value}`}`;
}

export function printHelp(terminal: Terminal, command: Command): void {
  terminal.text(command.summary);
  terminal.line();
  terminal.text(`spellseed ${command.name} ${command.usage}`, 2, 6);
  for (const paragraph of command.about) {
    terminal.line();
    terminal.text(paragraph);
  }
  terminal.line();
  terminal.heading('Options');
  terminal.table([...command.options, ...COMMON_OPTIONS].map((option) => [optionRow(option), option.about]));
  terminal.line();
  terminal.heading('Examples');
  command.examples.forEach(({ line, about }, i) => {
    if (i > 0) terminal.line();
    terminal.text(about, 2);
    terminal.line(`    ${line}`);
  });
}
