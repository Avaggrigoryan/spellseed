import path from 'node:path';
import {
  addSources, importFile, ImportError, IMPORT_EXTENSIONS, newSource, type Project, type Source,
} from '@spellseed/core';
import type { Arguments, Command } from '../command.ts';
import { CliError, UsageError } from '../errors.ts';
import { expandWildcards, filesBelow, locate, look } from '../files/paths.ts';
import { openProject, saveProject } from '../files/project.ts';
import { readBytes } from '../files/read.ts';
import { View } from '../project/view.ts';
import { otherScript } from '../project/words.ts';
import type { Surroundings } from '../surroundings.ts';
import { count, harmless, number, quoted } from '../terminal.ts';

const canBeRead = (file: string): boolean => IMPORT_EXTENSIONS.includes(path.extname(file).toLowerCase());

/** The files somebody means: named ones, those that fit "*.txt", and every readable one in a folder. */
export function textFiles(typed: readonly string[], around: Surroundings): { files: string[]; skipped: string[] } {
  const files: string[] = [];
  const skipped: string[] = [];
  for (const item of expandWildcards(typed, around)) {
    if (!look(locate(item, around))?.isDirectory()) {
      files.push(item);
      continue;
    }
    const inside = filesBelow(item, around);
    const readable = inside.filter(canBeRead);
    if (readable.length === 0) {
      throw new UsageError(`There are no texts in the folder "${item}".`, `These kinds of files can be read: ${IMPORT_EXTENSIONS.join(', ')}`);
    }
    files.push(...readable);
    skipped.push(...inside.filter((file) => !canBeRead(file)));
  }
  return { files, skipped };
}

/** Reads a text out of a file, or says what to do about it. */
export function readText(file: string, encoding: string | undefined, around: Surroundings): { title: string; text: string; warnings: string[] } {
  const bytes = readBytes(file, around);
  try {
    const result = importFile(path.basename(file), bytes, { encoding });
    if (!result.needsEncoding) return result;
    const shown = result.previews.map((preview) => `  ${preview.encoding}: ${harmless(preview.text).slice(0, 60)}`);
    throw new UsageError(
      `${file} is not Unicode text, so somebody has to say how its letters are stored.`,
      `Pick the line that looks right and add it, for example --encoding ${result.previews[0]?.encoding ?? 'windows-1252'}\n${shown.join('\n')}`,
    );
  } catch (error) {
    if (error instanceof ImportError) throw new CliError(`${file}: ${error.message}`);
    throw error;
  }
}

interface AddedText {
  file: string;
  id: string;
  title: string;
  words: number;
  warnings: string[];
}

function detailsFrom(args: Arguments): Pick<Source, 'author' | 'licence' | 'permission'> {
  return Object.fromEntries((['author', 'licence', 'permission'] as const).flatMap((key) => {
    const value = args.text(key);
    return value === undefined ? [] : [[key, value]];
  }));
}

export const addCommand: Command = {
  name: 'add',
  usage: '<project> <files...>',
  summary: 'Add texts: stories, minutes, songs, subtitles, web pages.',
  about: [
    'Reads the files, keeps their text in the project and counts the words. The files themselves are not changed or moved. A folder stands for every text in it.',
    `Kinds of files: ${IMPORT_EXTENSIONS.join(' ')}`,
    'With --private a text is only counted. It is not written into the project, but the list of its words is, so names in it can still be read there. Its title, author and licence are also named in the dictionaries.',
  ],
  options: [
    { name: 'title', value: '<text>', about: 'Title of the text. Only for a single file. Otherwise the name of the file is used, or the title of a web page.' },
    { name: 'author', value: '<name>', about: 'Who wrote it.' },
    { name: 'licence', value: '<licence>', about: 'Licence of the text, for example CC-BY-4.0.' },
    { name: 'permission', value: '<text>', about: 'Who allowed you to use it, or what the community asks of people who do. This stays in the project and is in no dictionary.' },
    { name: 'private', about: 'Do not store the text in the project, only its words.' },
    { name: 'encoding', value: '<name>', about: 'How the letters are stored, for old files that are not Unicode.' },
  ],
  examples: [
    { line: 'spellseed add welsh stories/*.txt --author "Mair Rees" --licence CC-BY-4.0', about: 'All text files in a folder, with their author and licence.' },
    { line: 'spellseed add welsh letters.docx --private --permission "Ask the family first"', about: 'A text that must not be passed on.' },
  ],
  takes: { atLeast: 2 },

  run(args, around) {
    const [name, ...typed] = args.rest as [string, ...string[]];
    const { files, skipped } = textFiles(typed, around);
    const title = args.text('title');
    if (title !== undefined && files.length > 1) {
      throw new UsageError(`--title is for one text, and these are ${files.length}.`, 'Add them one by one, or leave --title out.');
    }
    const open = openProject(name, around);
    const known = new Set(open.project.sources.map(({ id }) => id));
    const isPrivate = args.has('private');

    const added: AddedText[] = [];
    const sources: Source[] = [];
    const already: string[] = [];
    for (const file of files) {
      const { warnings, ...read } = readText(file, args.text('encoding'), around);
      const source = newSource({ title: title ?? read.title, text: read.text, ...detailsFrom(args), shareText: !isPrivate }, open.project.language);
      if (known.has(source.id)) {
        already.push(file);
        continue;
      }
      known.add(source.id);
      sources.push(source);
      const script = otherScript(read.text, open.project.language);
      added.push({ file, id: source.id, title: source.title, words: source.words, warnings: script === null ? warnings : [...warnings, script] });
    }

    let project: Project = open.project;
    if (sources.length > 0) {
      project = addSources(project, sources);
      delete project.report;
    }
    const view = new View(project);
    if (sources.length > 0) saveProject({ ...open, project }, around, view.lexicon);
    const { totalTokens, entries } = view.lexicon;

    return {
      data: { project: name, added, alreadyThere: already, skipped, words: totalTokens, differentWords: entries.length },
      print(terminal) {
        if (added.length > 0) {
          terminal.line(`Added ${count(added.length, 'text')} to ${name}`);
          terminal.table(added.map((text) => [harmless(text.title), `${number(text.words)} words`]), [{}, { right: true }]);
          for (const { file, warnings } of added) for (const warning of warnings) terminal.text(`${file}: ${warning}`);
        }
        if (already.length > 0) terminal.text(`In the project already, left as they are: ${already.join(', ')}`);
        if (skipped.length > 0) terminal.text(`Not read, because they are other kinds of files: ${skipped.join(', ')}`);
        if (isPrivate && added.length > 0) {
          terminal.line();
          terminal.text('The text itself is not in the project. The words in it are, in counts.tsv. Commands that look at sentences, such as measure, need the file again: add --text <file> there.');
        }
        terminal.line();
        terminal.text(`The project now has ${count(totalTokens, 'word')} of text, ${number(entries.length)} different ones.`);
        terminal.line();
        terminal.line('Next, see how far the texts carry:');
        terminal.line(`  spellseed status ${quoted(name)}`);
      },
    };
  },
};
