import { exampleProject, exampleTeaching } from '@spellseed/core';
import type { Command } from '../command.ts';
import { createProjectAt, placeForProject } from '../files/project.ts';
import { View } from '../project/view.ts';
import { count, number, quoted } from '../terminal.ts';

export const exampleCommand: Command = {
  name: 'example',
  usage: '<project>',
  summary: 'Make a project to play with, in an invented language.',
  about: [
    'Talori is an invented language. It has no speakers: its words, texts and people were made up for trying out Spellseed. The texts have typing mistakes, a repeated page header and an English passage in them, as real ones do.',
  ],
  options: [{ name: 'force', about: 'Replace a .spellseed file that exists already.' }],
  examples: [{ line: 'spellseed example talori', about: 'A folder called talori. Try the other commands on it.' }],
  takes: { atLeast: 1, atMost: 1 },

  run(args, around) {
    const target = placeForProject(args.rest[0]!, around, { force: args.has('force') });
    const project = exampleProject();
    const { lexicon } = new View(project);
    createProjectAt(target, project, around, { lexicon });
    const { base, gloss, forms } = exampleTeaching[0]!;
    return {
      data: { project: target.name, language: project.language, texts: project.sources.length, words: lexicon.totalTokens, teaching: exampleTeaching },
      print(terminal) {
        const name = quoted(target.name);
        terminal.line(`Made ${target.name}, with ${count(project.sources.length, 'text')} and ${number(lexicon.totalTokens)} words in Talori, an invented language.`);
        terminal.line();
        terminal.line('Try these, one after the other:');
        terminal.table([
          [`spellseed status ${name}`, 'what is there'],
          [`spellseed words ${name}`, 'words that wait for an answer'],
          [`spellseed teach ${name} ${base} ${forms.join(' ')}`, `endings, with the word for ${gloss}`],
          [`spellseed measure ${name}`, 'how good is it?'],
          [`spellseed build ${name}`, 'files to install'],
        ]);
      },
    };
  },
};
