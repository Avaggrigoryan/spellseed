import { isDraft, writeZip, type Project } from '@spellseed/core';
import { dictionaryName, dictionaryTitle, fileName, languageName, numericVersion, papers, safeTag } from './common.ts';
import { oneLine } from './text.ts';
import type { PackageFile, PackageInput } from './types.ts';

export interface XpiOptions {
  /**
   * The add-on's permanent id, "something@somewhere" or a GUID in braces. Mozilla accepts each id
   * only once and updates find the add-on by it, so whoever publishes should choose their own.
   * Without it, the one kept in the project counts.
   */
  geckoId?: string;
}

const GECKO_ID = /^(?:\{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\}|[a-z0-9._-]*@[a-z0-9._-]+)$/i;

/** Whether Firefox takes this as the id of an add-on. */
export function isGeckoId(id: string): boolean {
  return GECKO_ID.test(id) && id.length <= 80;
}

export function defaultGeckoId(project: Project): string {
  return `${safeTag(project).toLowerCase()}@dictionaries.spellseed`;
}

/** Limits of addons.mozilla.org. Cut between characters, not through one. */
function atMost(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let out = '';
  for (const char of text) {
    if (out.length + char.length > limit - 1) break;
    out += char;
  }
  return `${out.trimEnd()}…`;
}

const HOW_TO = [
  '1. Firefox only installs add-ons that Mozilla has signed. The makers can upload this file to https://addons.mozilla.org, also without listing it there, and get a signed copy back, usually within minutes.',
  '2. Open the signed file with Firefox and choose Add.',
  '3. Click with the right mouse button into a text box, switch on Check Spelling, and choose the language under Languages.',
  'To try it before it is signed: open about:debugging#/runtime/this-firefox, choose Load Temporary Add-on, and pick this file. It stays until Firefox is closed.',
  'It also works in Thunderbird, which does not ask for a signature.',
];

export function toXpi(input: PackageInput, options: XpiOptions = {}): PackageFile {
  const { project, compiled, report } = input;
  const id = options.geckoId ?? project.info.addonId ?? defaultGeckoId(project);
  if (!isGeckoId(id)) {
    throw new Error(`"${id}" cannot be the id of a Firefox add-on. It has to look like name@example.org and have at most 80 characters.`);
  }
  const file = `dictionaries/${dictionaryName(project)}`;
  const draft = isDraft(report) ? ' (draft)' : '';
  const homepage = project.info.homepage?.trim() ?? '';
  const authors = project.info.authors.map(oneLine).filter(Boolean).join(', ');
  const manifest = {
    manifest_version: 2,
    name: atMost(dictionaryTitle(project), 45 - draft.length) + draft,
    version: numericVersion(project.info.version),
    description: atMost(oneLine(project.info.description) || `Spell checking for ${languageName(project)}.`, 250),
    ...(authors === '' ? {} : { author: authors }),
    ...(/^https?:\/\//i.test(homepage) ? { homepage_url: homepage } : {}),
    browser_specific_settings: {
      gecko: { id, strict_min_version: '61.0', data_collection_permissions: { required: ['none'] } },
    },
    dictionaries: { [safeTag(project)]: `${file}.dic` },
  };
  return {
    name: fileName(input, '.xpi'),
    mime: 'application/x-xpinstall',
    bytes: writeZip([
      ['manifest.json', `${JSON.stringify(manifest, null, 2)}\n`],
      [`${file}.aff`, compiled.aff],
      [`${file}.dic`, compiled.dic],
      ...papers(input, HOW_TO),
    ]),
  };
}
