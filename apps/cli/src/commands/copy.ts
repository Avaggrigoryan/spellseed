import type { Command } from '../command.ts';
import { createProjectAt, openProject, placeForProject } from '../files/project.ts';
import { quoted } from '../terminal.ts';

export const copyCommand: Command = {
  name: 'copy',
  usage: '<project> <new>',
  summary: 'Copy a project, from a folder to one file or back.',
  about: [
    'A folder is good for git and for looking inside. One file, with a name that ends in .spellseed, is good for sending, and it is what the app opens and saves.',
  ],
  options: [
    { name: 'without-texts', about: 'Leave all texts out, and take only the counts of their words along.' },
    { name: 'force', about: 'Replace a .spellseed file that exists already.' },
  ],
  examples: [
    { line: 'spellseed copy welsh welsh.spellseed', about: 'One file, to open in the app or to send to somebody.' },
    { line: 'spellseed copy welsh.spellseed welsh', about: 'A file that was saved in the app, as a folder.' },
  ],
  takes: { atLeast: 2, atMost: 2 },

  run(args, around) {
    const [from, to] = args.rest as [string, string];
    const { project } = openProject(from, around);
    const target = placeForProject(to, around, { force: args.has('force') });
    const texts = !args.has('without-texts');
    createProjectAt(target, project, around, { texts });
    const left = project.sources.filter(({ text, shareText }) => !texts || text === undefined || !shareText).length;
    return {
      data: { from, to, texts: project.sources.length - left, textsLeftOut: left },
      print(terminal) {
        terminal.line(`Copied ${from} to ${to}`);
        if (left > 0) {
          terminal.text(`${left === 1 ? 'One text is' : `${left} texts are`} not in the copy, but a list of the words in ${left === 1 ? 'it' : 'them'} is. Names of people may be among them.`);
        }
        if (!target.isFolder) terminal.text(`To open it in the app, start spellseed app and choose ${quoted(to)} there.`);
      },
    };
  },
};
