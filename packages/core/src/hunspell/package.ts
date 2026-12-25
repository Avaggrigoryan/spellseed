import { readZip, isZip, writeZip } from '../project/zip.ts';
import { isLanguageTag } from '../text/language.ts';
import { compareWords } from '../util.ts';
import { DictionaryError } from './errors.ts';

export interface NamedFile {
  name: string;
  bytes: Uint8Array;
}

/** One dictionary among the files. */
export interface FoundDictionary {
  /** What tells it from the others: its file name without the ending. */
  name: string;
  /** Names in `files`. */
  aff: string;
  dic: string;
  /** Language tag, when the package or the file name gives one. */
  tag?: string;
}

/** Dictionaries as people have them: two files, or an extension for LibreOffice or Firefox. */
export interface DictionaryPackage {
  /** "files" for loose .aff and .dic files. */
  kind: 'files' | 'oxt' | 'xpi' | 'zip';
  /** Name of the archive; that of the dictionary for loose files. */
  name: string;
  files: Map<string, Uint8Array>;
  /** At least one, sorted by name. */
  dictionaries: FoundDictionary[];
}

/** Signatures are worth nothing any more once a file has changed, and Firefox refuses a broken one. */
export const isXpiSignature = (name: string): boolean => /^META-INF\//i.test(name);

/** Reads what somebody chose or dropped. Throws a DictionaryError or a ZipError when there is no complete dictionary in it. */
export function readDictionaryPackage(given: readonly NamedFile[]): DictionaryPackage {
  const archive = given.find(({ bytes }) => isZip(bytes));
  const files = archive ? readZip(archive.bytes) : new Map(given.map(({ name, bytes }) => [name, bytes]));
  const dictionaries = findDictionaries(files);
  const name = archive?.name ?? dictionaries[0]!.name;
  return { kind: archive ? kindOf(files) : 'files', name, files, dictionaries };
}

/** The changed dictionary in the shape it came in: two files, or the archive with everything else that was in it. */
export function writeDictionaryPackage(
  { kind, name, files }: DictionaryPackage, { aff, dic }: FoundDictionary, changed: { aff: Uint8Array; dic: Uint8Array },
): NamedFile[] {
  if (kind === 'files') return [{ name: aff, bytes: changed.aff }, { name: dic, bytes: changed.dic }];
  const all = new Map(files).set(aff, changed.aff).set(dic, changed.dic);
  if (kind === 'xpi') for (const path of files.keys()) if (isXpiSignature(path)) all.delete(path);
  return [{ name, bytes: writeZip(all) }];
}

function kindOf(files: ReadonlyMap<string, Uint8Array>): 'oxt' | 'xpi' | 'zip' {
  if (files.has('manifest.json') || files.has('install.rdf')) return 'xpi';
  return files.has('description.xml') || files.has('META-INF/manifest.xml') ? 'oxt' : 'zip';
}

const withoutEnding = (path: string) => path.replace(/\.[^./]*$/, '');
const lastPart = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function findDictionaries(files: ReadonlyMap<string, Uint8Array>): FoundDictionary[] {
  // Copies that macOS puts beside the real files.
  const paths = [...files.keys()].filter((path) => !/(^|\/)(__MACOSX\/|\._)/.test(path));
  const affixFiles = paths.filter((path) => /\.aff$/i.test(path));
  const wordFiles = paths.filter((path) => /\.dic$/i.test(path));
  const known = registered(files);
  const partner = (dic: string) =>
    known.get(dic)?.aff ?? affixFiles.find((aff) => withoutEnding(aff).toLowerCase() === withoutEnding(dic).toLowerCase());

  const found = wordFiles.flatMap((dic): FoundDictionary[] => {
    const aff = partner(dic);
    if (aff === undefined || !files.has(aff)) return [];
    const tag = known.get(dic)?.tag ?? tagFrom(dic);
    return [{ name: withoutEnding(lastPart(dic)), aff, dic, ...(tag !== undefined && { tag }) }];
  });
  if (found.length === 0) {
    // Two files that were renamed apart still belong together when there are no others.
    const [aff, dic] = [affixFiles[0], wordFiles[0]];
    if (affixFiles.length === 1 && wordFiles.length === 1) {
      const tag = tagFrom(dic!) ?? tagFrom(aff!);
      return [{ name: withoutEnding(lastPart(dic!)), aff: aff!, dic: dic!, ...(tag !== undefined && { tag }) }];
    }
    if (aff !== undefined && dic === undefined) throw new DictionaryError('no-word-file', `The word list that belongs to ${lastPart(aff)} is missing. It has the same name and ends in .dic.`);
    if (dic !== undefined && aff === undefined) throw new DictionaryError('no-affix-file', `The rules that belong to ${lastPart(dic)} are missing. That file has the same name and ends in .aff.`);
    throw new DictionaryError('no-dictionary', 'There is no spelling dictionary in here. It consists of two files with the same name, one ending in .aff and one in .dic.');
  }
  return found.sort((a, b) => compareWords(a.name, b.name) || compareWords(a.dic, b.dic));
}

/** What the package itself says about its word lists: LibreOffice in dictionaries.xcu, Firefox in manifest.json. */
function registered(files: ReadonlyMap<string, Uint8Array>): Map<string, { aff?: string; tag?: string }> {
  const known = new Map<string, { aff?: string; tag?: string }>();
  const read = (path: string) => new TextDecoder().decode(files.get(path));
  for (const path of files.keys()) {
    if (!/\.xcu$/i.test(path)) continue;
    const folder = path.slice(0, path.lastIndexOf('/') + 1);
    for (const node of read(path).split(/<node\b/)) {
      const places = [...(property(node, 'Locations') ?? '').matchAll(/%origin%\/(\S+)/g)].map(([, place]) => folder + place);
      const dic = places.find((place) => /\.dic$/i.test(place));
      const aff = places.find((place) => /\.aff$/i.test(place));
      const tag = property(node, 'Locales')?.trim().split(/\s+/)[0];
      if (dic !== undefined) known.set(dic, { ...(aff !== undefined && { aff }), ...(tag !== undefined && isLanguageTag(tag) && { tag }) });
    }
  }
  if (files.has('manifest.json')) {
    try {
      const { dictionaries = {} } = JSON.parse(read('manifest.json')) as { dictionaries?: Record<string, unknown> };
      for (const [tag, dic] of Object.entries(dictionaries)) if (typeof dic === 'string' && isLanguageTag(tag)) known.set(dic, { tag });
    } catch {
      // A manifest nobody can read does not stop us from finding the files by their names.
    }
  }
  return known;
}

function property(node: string, name: string): string | undefined {
  const [, value] = new RegExp(`oor:name="${name}"[^>]*>(.*?)</prop>`, 's').exec(node) ?? [];
  return value?.replace(/<[^>]*>/g, ' ');
}

/** "hy_AM.dic", "hyph/fr-classique.dic", "dictionaries/yo/index.dic". */
function tagFrom(path: string): string | undefined {
  for (const part of withoutEnding(path).split('/').reverse()) {
    const [tag] = /^[a-z]{2,3}(?:[_-][A-Z][a-z]{3})?(?:[_-][A-Z]{2})?(?![A-Za-z0-9])/.exec(part) ?? [];
    if (tag !== undefined && isLanguageTag(tag)) return tag.replaceAll('_', '-');
  }
  return undefined;
}
