import { createProject, defaultLanguage, isLanguageTag, writingFit, type ProjectInfo } from '@spellseed/core';
import type { Arguments, Command } from '../command.ts';
import { UsageError } from '../errors.ts';
import { createProjectAt, placeForProject } from '../files/project.ts';
import { harmless, quoted } from '../terminal.ts';

const LIST_OF_TAGS = 'https://iso639-3.sil.org/code_tables/639/data';

function infoFrom(args: Arguments): Partial<ProjectInfo> {
  const info: Partial<ProjectInfo> = {};
  for (const key of ['title', 'description', 'licence', 'homepage'] as const) {
    const value = args.text(key);
    if (value !== undefined) info[key] = value;
  }
  if (args.has('author')) info.authors = args.texts('author');
  return info;
}

export const newCommand: Command = {
  name: 'new',
  usage: '<project> --language <tag>',
  summary: 'Make an empty project for your language.',
  about: [
    'Makes a folder of small text files that holds your texts, your answers and your endings. If the name ends in .spellseed, it becomes one single file, which is easier to send around.',
    `The language tag is the code of your language, for example cy, lad or az-Arab. If you do not know yours, look it up at ${LIST_OF_TAGS}`,
    'Everything else can be left out now and written into spellseed.json later.',
  ],
  options: [
    { name: 'language', value: '<tag>', about: 'Code of your language. Needed.' },
    { name: 'name', value: '<name>', about: "The language's name for itself, if the one found for the tag is not right." },
    { name: 'title', value: '<text>', about: 'Name of the dictionary.' },
    { name: 'author', value: '<name>', many: true, about: 'Who makes it. Can be given several times.' },
    { name: 'licence', value: '<licence>', about: 'Licence of the dictionary, for example CC-BY-4.0 or CC0-1.0.' },
    { name: 'description', value: '<text>', about: 'One or two sentences about it.' },
    { name: 'homepage', value: '<address>', about: 'Where people can read more.' },
    { name: 'force', about: 'Replace a .spellseed file that exists already.' },
  ],
  examples: [
    { line: 'spellseed new welsh --language cy', about: 'A folder called welsh.' },
    { line: 'spellseed new aymara.spellseed --language ay --name "Aymar aru"', about: 'One file, with your own spelling of the name.' },
  ],
  takes: { atLeast: 1, atMost: 1 },

  run(args, around) {
    const tag = args.text('language');
    if (tag === undefined) throw new UsageError('Which language is it for?', `Add --language <tag>, for example: --language cy\nCodes of all languages: ${LIST_OF_TAGS}`);
    if (!isLanguageTag(tag)) throw new UsageError(`"${tag}" is not a language tag.`, `Examples: cy, lad, az-Arab. Codes of all languages: ${LIST_OF_TAGS}`);
    const target = placeForProject(args.rest[0]!, around, { force: args.has('force') });

    const language = defaultLanguage(tag);
    const own = args.text('name');
    if (own !== undefined) Object.assign(language, { name: own.normalize('NFC').trim() });
    const project = createProject(language, infoFrom(args));
    createProjectAt(target, project, around);

    const { fit } = writingFit(tag);
    return {
      data: { project: target.name, language, writingFit: fit },
      print(terminal) {
        const called = language.englishName && language.englishName !== language.name ? `${language.name} (${language.englishName})` : language.name;
        terminal.line(`Made a project for ${terminal.bold(harmless(called))} in ${target.name}`);
        if (language.name === language.tag) {
          terminal.text(`No name is known for the tag ${tag}. If it is a typing mistake, delete the project and start again. Otherwise add your language's name with --name, or write it into spellseed.json.`);
        }
        terminal.line();
        if (fit === 'poor') {
          terminal.text('This language is usually written without spaces between words. Spellseed finds words by the spaces around them, so it will work badly here, unless your texts have spaces.');
          terminal.line();
        }
        terminal.line('Next, add texts:');
        terminal.line(`  spellseed add ${quoted(target.name)} <files>`);
      },
    };
  },
};
