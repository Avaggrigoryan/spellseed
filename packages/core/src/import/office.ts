import { readZip, ZipError } from '../project/zip.ts';
import { decodeText } from './encoding.ts';
import { ImportError, LIMITS } from './errors.ts';
import { tidyLines } from './html.ts';
import { namespacePrefix, readXml } from './xml.ts';

const OLD_OFFICE_FILE = [0xd0, 0xcf, 0x11, 0xe0];

/** Unpacks only the parts that are asked for, and refuses archives built to fill the memory. */
function unpack(bytes: Uint8Array, isWanted: (name: string) => boolean): Map<string, Uint8Array> {
  if (OLD_OFFICE_FILE.every((byte, i) => bytes[i] === byte)) {
    throw new ImportError(
      'protected',
      'This document is protected with a password or in an old format. Open it, remove the password, and save it as .docx or .odt.',
    );
  }
  try {
    return readZip(bytes, {
      filter: isWanted, maxEntries: LIMITS.zipEntries, maxFileBytes: LIMITS.unpackedBytes, maxTotalBytes: LIMITS.unpackedBytes,
    });
  } catch (error) {
    throw error instanceof ZipError && ['too-big', 'too-many-files'].includes(error.code) ? tooLarge() : damaged();
  }
}

function tooLarge(): ImportError {
  return new ImportError('too-large', 'Unpacked, this document is far larger than any text. It was not opened.');
}

function damaged(): ImportError {
  return new ImportError(
    'damaged',
    'This document is damaged or not what its name says. Open it in a word processor and save it again, or copy the text.',
  );
}

function xmlText(bytes: Uint8Array): string {
  const decoded = decodeText(bytes);
  if (Array.isArray(decoded)) throw damaged();
  return decoded.text;
}

/** Paragraphs can stand inside others (text boxes, notes), so the open ones are kept on a stack. */
class Paragraphs {
  readonly lines: string[] = [];
  readonly #open: string[][] = [];

  begin(): void {
    // No document needs this. One that was made to do harm could open millions.
    if (this.#open.length === LIMITS.openParagraphs) throw damaged();
    this.#open.push([]);
  }

  add(text: string): void {
    this.#open.at(-1)?.push(text);
  }

  end(): void {
    const parts = this.#open.pop();
    if (parts === undefined) return;
    const line = parts.join('');
    // Of many empty lines only one is wanted in the end.
    if (line !== '' || this.lines.at(-1) !== '') this.lines.push(line);
  }

  get isOpen(): boolean {
    return this.#open.length > 0;
  }

  toString(): string {
    while (this.isOpen) this.end();
    return this.lines.join('\n');
  }
}

/** Counts how deep we are inside elements whose content does not belong to the text. */
class LeftOut {
  #depth = 0;
  readonly #names: ReadonlySet<string>;

  constructor(names: readonly string[]) {
    this.#names = new Set(names);
  }

  open(name: string): void {
    if (this.#names.has(name)) this.#depth++;
  }

  close(name: string): void {
    if (this.#names.has(name) && this.#depth > 0) this.#depth--;
  }

  get isInside(): boolean {
    return this.#depth > 0;
  }
}

function wordXmlToText(xml: string): string {
  const w = namespacePrefix(xml, /wordprocessingml/, 'w');
  const mc = namespacePrefix(xml, /markup-compatibility/, 'mc');
  // Fallback repeats a text box for old versions of Word; rt is the reading above a character.
  const leftOut = new LeftOut([`${w}:del`, `${w}:moveFrom`, `${w}:rt`, `${mc}:Fallback`]);
  const paragraphs = new Paragraphs();
  let inText = false;
  let raised = false;

  readXml(xml, {
    open(name, attributes) {
      leftOut.open(name);
      if (leftOut.isInside) return;
      if (name === `${w}:p`) paragraphs.begin();
      else if (name === `${w}:t`) inText = true;
      else if (name === `${w}:r`) raised = false;
      else if (name === `${w}:vertAlign`) raised = /["']superscript["']/.test(attributes);
      else if (name === `${w}:tab` || name === `${w}:ptab`) paragraphs.add('\t');
      else if (name === `${w}:br` || name === `${w}:cr`) paragraphs.add('\n');
      else if (name === `${w}:noBreakHyphen`) paragraphs.add('-');
    },
    close(name) {
      const wasInside = leftOut.isInside;
      leftOut.close(name);
      if (wasInside) return;
      if (name === `${w}:t`) inText = false;
      else if (name === `${w}:p`) paragraphs.end();
    },
    text(text) {
      // A raised number typed by hand is a note mark, not part of the word before it.
      if (inText && !leftOut.isInside && !(raised && /^\d+$/.test(text))) paragraphs.add(text);
    },
  });
  return paragraphs.toString();
}

export function docxToText(bytes: Uint8Array): string {
  // Some versions of Word number the main part: word/document2.xml.
  const files = unpack(bytes, (name) => /^word\/(?:document|footnotes|endnotes)\d*\.xml$/.test(name));
  const names = [...files.keys()].sort();
  const read = (part: string) => names.filter((name) => name.startsWith(`word/${part}`)).map((name) => wordXmlToText(xmlText(files.get(name)!)));
  const main = read('document');
  if (main.length === 0) throw damaged();
  return tidyLines([...main, ...read('footnotes'), ...read('endnotes')].join('\n\n'));
}

export function odtToText(bytes: Uint8Array): string {
  const files = unpack(bytes, (name) => name === 'content.xml' || name === 'META-INF/manifest.xml');
  const content = files.get('content.xml');
  if (content === undefined) throw damaged();
  const manifest = files.get('META-INF/manifest.xml');
  if (manifest !== undefined && xmlText(manifest).includes('encryption-data')) {
    throw new ImportError('protected', 'This document is protected with a password. Remove the password and save it again.');
  }

  const xml = xmlText(content);
  const t = namespacePrefix(xml, /opendocument:xmlns:text:/, 'text');
  const office = namespacePrefix(xml, /opendocument:xmlns:office:/, 'office');
  const svg = namespacePrefix(xml, /xmlns:svg-compatible:/, 'svg');
  const leftOut = new LeftOut([
    `${t}:tracked-changes`, `${t}:note-citation`, `${t}:ruby-text`, `${office}:annotation`, `${svg}:title`, `${svg}:desc`,
  ]);
  const body = new Paragraphs();
  const notes = new Paragraphs();
  let noteDepth = 0;

  readXml(xml, {
    open(name, attributes) {
      leftOut.open(name);
      if (leftOut.isInside) return;
      const current = noteDepth > 0 ? notes : body;
      if (name === `${t}:p` || name === `${t}:h`) current.begin();
      else if (name === `${t}:note-body`) noteDepth++;
      else if (name === `${t}:line-break`) current.add('\n');
      else if (name === `${t}:tab`) current.add('\t');
      else if (name === `${t}:s`) current.add(' '.repeat(spaceCount(attributes)));
    },
    close(name) {
      const wasInside = leftOut.isInside;
      leftOut.close(name);
      if (wasInside) return;
      if (name === `${t}:p` || name === `${t}:h`) (noteDepth > 0 ? notes : body).end();
      else if (name === `${t}:note-body` && noteDepth > 0) noteDepth--;
    },
    text(text) {
      if (!leftOut.isInside) (noteDepth > 0 ? notes : body).add(text.replace(/\s+/g, ' '));
    },
  });
  return tidyLines(`${body}\n\n${notes}`);
}

/** `<text:s text:c="3"/>` is three spaces. More than a few make no difference, except to the memory. */
function spaceCount(attributes: string): number {
  const count = Number(/:c\s*=\s*["'](\d{1,9})["']/.exec(attributes)?.[1] ?? 1);
  return Math.min(count, 8);
}
