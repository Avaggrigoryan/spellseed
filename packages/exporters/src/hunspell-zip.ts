import { writeZip } from '@spellseed/core';
import { dictionaryName, fileName, papers } from './common.ts';
import type { PackageFile, PackageInput } from './types.ts';

const howTo = (tag: string): string[] => [
  `${tag}.aff and ${tag}.dic belong together. They work in every program that uses Hunspell dictionaries.`,
  `Mac: copy both files into the folder Library/Spelling in your home folder, start your program again, and choose the language in System Settings > Keyboard, under Spelling.`,
  `Linux (GNOME programs and others that use Enchant): copy both files into the folder .config/enchant/hunspell in your home folder.`,
  `Command line: hunspell -d ./${tag} text.txt`,
  'For LibreOffice and Firefox there are packages of their own (.oxt and .xpi), which are easier to install.',
];

/** The bare dictionary, as the two files that Hunspell reads. */
export function dictionaryFiles({ project, compiled }: PackageInput): PackageFile[] {
  const name = dictionaryName(project);
  return ([['aff', compiled.aff], ['dic', compiled.dic]] as const).map(([ending, content]) => ({
    name: `${name}.${ending}`,
    mime: 'text/plain;charset=utf-8',
    bytes: new TextEncoder().encode(content),
  }));
}

/** The dictionary with its papers, for every program that can read Hunspell files. */
export function toHunspellZip(input: PackageInput): PackageFile {
  const files = dictionaryFiles(input).map(({ name, bytes }): [string, Uint8Array] => [name, bytes]);
  return {
    name: fileName(input, '.zip', 'hunspell'),
    mime: 'application/zip',
    bytes: writeZip([...files, ...papers(input, howTo(dictionaryName(input.project)))]),
  };
}
