import { writeZip } from '@spellseed/core';
import { fileName, papers, safeTag } from './common.ts';
import type { PackageFile, PackageInput } from './types.ts';

const howTo = (tag: string): string[] => [
  `${tag}.aff and ${tag}.dic belong together. They work in every program that uses Hunspell dictionaries.`,
  `Mac: copy both files into the folder Library/Spelling in your home folder, start your program again, and choose the language in System Settings > Keyboard, under Spelling.`,
  `Linux (GNOME programs and others that use Enchant): copy both files into the folder .config/enchant/hunspell in your home folder.`,
  `Command line: hunspell -d ./${tag} text.txt`,
  'For LibreOffice and Firefox there are packages of their own (.oxt and .xpi), which are easier to install.',
];

/** The dictionary itself, for every other program that can read Hunspell files. */
export function toHunspellZip(input: PackageInput): PackageFile {
  const tag = safeTag(input.project);
  return {
    name: fileName(input, '.zip', 'hunspell'),
    mime: 'application/zip',
    bytes: writeZip([[`${tag}.aff`, input.compiled.aff], [`${tag}.dic`, input.compiled.dic], ...papers(input, howTo(tag))]),
  };
}
