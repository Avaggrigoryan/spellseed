import { newSource, type Project } from '@spellseed/core';
import type { Arguments, OptionSpec } from '../command.ts';
import { readText, textFiles } from '../commands/add.ts';
import { UsageError } from '../errors.ts';
import { openProject, type OpenProject } from '../files/project.ts';
import type { Surroundings } from '../surroundings.ts';

/** For commands that look at running text, which a project does not have when its texts are private. */
export const TEXT_OPTION: OptionSpec = {
  name: 'text',
  value: '<file>',
  many: true,
  about: 'A private text of this project, needed again because it is not stored. Can be given several times. It is only read.',
};

/** Puts private texts back in their place for as long as the command runs. They are recognised by their content. */
function withTexts(project: Project, typed: readonly string[], around: Surroundings): Project {
  if (typed.length === 0) return project;
  const sources = [...project.sources];
  for (const file of textFiles(typed, around).files) {
    const { sha256, text } = newSource({ title: file, text: readText(file, undefined, around).text }, project.language);
    const at = sources.findIndex((source) => source.sha256 === sha256);
    if (at < 0) {
      throw new UsageError(`${file} is not one of the texts of this project, or it has changed since.`, 'Add it as a new text with: spellseed add');
    }
    sources[at] = { ...sources[at]!, text };
  }
  return { ...project, sources };
}

export function openWithTexts(args: Arguments, around: Surroundings): OpenProject {
  const open = openProject(args.rest[0]!, around);
  return { ...open, project: withTexts(open.project, args.texts('text'), around) };
}
