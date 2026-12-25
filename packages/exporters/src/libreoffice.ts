import { isDraft, writeZip, type Project } from '@spellseed/core';
import {
  dictionaryName, dictionaryTitle, DRAFT_NOTICE, escapeXml, fileName, languageName, NOT_WRONG, numericVersion, papers,
  reportInWords, safeTag, scriptOfDictionary,
} from './common.ts';
import { libreOfficeLanguage, type LibreOfficeLanguage, type LibreOfficeMenu } from './libreoffice-languages.ts';
import { oneLine } from './text.ts';
import type { PackageFile, PackageInput } from './types.ts';

/**
 * An extension for LibreOffice. Two registry files do the work: dictionaries.xcu announces the
 * word list, and languages.xcu puts the language into the menus when LibreOffice does not have it.
 * Without the second one the dictionary would be installed and impossible to choose.
 */

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

const component = (name: string, pkg: string, body: string): string =>
  `${XML}<oor:component-data xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema"` +
  ` oor:name="${name}" oor:package="${pkg}">\n${body}</oor:component-data>\n`;

const prop = (name: string, type: string, value: string): string =>
  `      <prop oor:name="${name}" oor:type="${type}"><value>${escapeXml(value)}</value></prop>\n`;

function dictionariesXcu(tag: string, name: string, { locales }: LibreOfficeLanguage): string {
  return component('Linguistic', 'org.openoffice.Office',
    '  <node oor:name="ServiceManager"><node oor:name="Dictionaries">\n' +
    `    <node oor:name="HunSpellDic_${tag}" oor:op="fuse">\n` +
    prop('Locations', 'oor:string-list', `%origin%/dictionaries/${name}.aff %origin%/dictionaries/${name}.dic`) +
    prop('Format', 'xs:string', 'DICT_SPELL') +
    prop('Locales', 'oor:string-list', locales.join(' ')) +
    '    </node>\n  </node></node>\n');
}

/** LanguageTag::ScriptType in LibreOffice: 1 Western, 2 Asian, 3 complex, 4 complex and right to left. */
function scriptType(menu: LibreOfficeMenu, direction: Project['language']['direction']): number {
  if (menu === 'western') return 1;
  if (menu === 'asian') return 2;
  return direction === 'rtl' ? 4 : 3;
}

function languagesXcu(tag: string, name: string, type: number): string {
  return component('VCL', 'org.openoffice',
    `  <node oor:name="ExtraLanguages">\n    <node oor:name="${escapeXml(tag)}" oor:op="fuse">\n` +
    prop('Name', 'xs:string', name) +
    prop('ScriptType', 'xs:int', String(type)) +
    '    </node>\n  </node>\n');
}

function manifest(files: readonly string[]): string {
  const entries = files.map((path) =>
    `  <manifest:file-entry manifest:media-type="application/vnd.sun.star.configuration-data" manifest:full-path="${path}"/>\n`);
  return `${XML}<manifest:manifest xmlns:manifest="http://openoffice.org/2001/manifest">\n${entries.join('')}</manifest:manifest>\n`;
}

function description(input: PackageInput, tag: string, registers: boolean): string {
  const { project, report } = input;
  const authors = project.info.authors.map(oneLine).filter(Boolean).join(', ');
  const homepage = project.info.homepage?.trim() ?? '';
  const link = /^https?:\/\//i.test(homepage) ? ` xlink:href="${escapeXml(homepage)}"` : '';
  // Adding a language to the menus came with LibreOffice 5.3; a plain dictionary works everywhere.
  const needs = registers
    ? '<lo:LibreOffice-minimal-version value="5.3" d:name="LibreOffice 5.3"/>'
    : '<OpenOffice.org-minimal-version value="3.0" d:name="OpenOffice.org 3.0"/>';
  return `${XML}<description xmlns="http://openoffice.org/extensions/description/2006"` +
    ' xmlns:d="http://openoffice.org/extensions/description/2006"' +
    ' xmlns:lo="http://libreoffice.org/extensions/description/2011"' +
    ' xmlns:xlink="http://www.w3.org/1999/xlink">\n' +
    `  <identifier value="spellseed.dictionary.${escapeXml(tag.toLowerCase())}"/>\n` +
    `  <version value="${numericVersion(project.info.version)}"/>\n` +
    `  <display-name><name lang="en">${escapeXml(dictionaryTitle(project) + (isDraft(report) ? ' (draft)' : ''))}</name></display-name>\n` +
    (authors === '' ? '' : `  <publisher><name${link} lang="en">${escapeXml(authors)}</name></publisher>\n`) +
    '  <extension-description><src xlink:href="description.txt" lang="en"/></extension-description>\n' +
    '  <platform value="all"/>\n' +
    `  <dependencies>${needs}</dependencies>\n</description>\n`;
}

/**
 * LibreOffice 24.2 leaves an entry out of its menu when the name begins with a character outside
 * the Basic Multilingual Plane, such as the letters of Adlam, so something else has to come first.
 */
function menuName(project: Project): string {
  const name = languageName(project);
  if ((name.codePointAt(0) ?? 0) <= 0xffff) return name;
  const own = oneLine(project.language.name);
  return `${oneLine(project.language.englishName ?? '').replace(own, '') || project.language.tag} (${own})`;
}

/** Which of LibreOffice's languages this dictionary is for, and where a person finds it. */
export function languageInLibreOffice({ project, compiled }: Pick<PackageInput, 'project' | 'compiled'>): LibreOfficeLanguage & { menuName: string } {
  return { ...libreOfficeLanguage(project.language.tag, scriptOfDictionary(compiled.dic)), menuName: menuName(project) };
}

const TAB: Record<LibreOfficeMenu, string> = { western: 'Western', asian: 'Asian', complex: 'Complex' };

/** What has to be done by hand, one step per line. */
export function libreOfficeSteps(input: Pick<PackageInput, 'project' | 'compiled'>): string[] {
  const { menu, menuName, register } = languageInLibreOffice(input);
  const steps = [
    'In LibreOffice, open Tools > Extensions, choose Add, and pick this file.',
    'Close LibreOffice completely and start it again.',
    ...(menu === 'western' ? [] : [
      `Open Tools > Options > Languages and Locales > General and switch on "${menu === 'asian' ? 'Asian' : 'Complex text layout'}".`,
    ]),
    'Open a text and select it with Ctrl+A.',
    `Open Format > Character, look for the language under "${TAB[menu]}", and choose ${menuName}.` +
      (register === null ? ' If it is listed for several countries, take yours.' : ''),
    'Switch on Tools > Automatic Spell Checking.',
  ];
  return steps.map((step, i) => `${i + 1}. ${step}`);
}

export function toOxt(input: PackageInput): PackageFile {
  const { project, compiled, report } = input;
  const tag = safeTag(project);
  const name = dictionaryName(project);
  const language = languageInLibreOffice(input);
  const registry: [string, string][] = [['dictionaries.xcu', dictionariesXcu(tag, name, language)]];
  if (language.register !== null) {
    registry.push(['languages.xcu', languagesXcu(language.register, language.menuName, scriptType(language.menu, project.language.direction))]);
  }
  const summary = [
    ...(isDraft(report) ? [DRAFT_NOTICE] : []), oneLine(project.info.description), ...reportInWords(report), NOT_WRONG,
  ].filter(Boolean).join('\n');
  return {
    name: fileName(input, '.oxt'),
    mime: 'application/vnd.openofficeorg.extension',
    bytes: writeZip([
      ['META-INF/manifest.xml', manifest(registry.map(([path]) => path))],
      ['description.xml', description(input, tag, language.register !== null)],
      ['description.txt', `${summary}\n`],
      ...registry,
      [`dictionaries/${name}.aff`, compiled.aff],
      [`dictionaries/${name}.dic`, compiled.dic],
      ...papers(input, libreOfficeSteps(input)),
    ]),
  };
}
