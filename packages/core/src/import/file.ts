import { ImportError, LIMITS } from './errors.ts';
import { decodeText, type EncodingPreview } from './encoding.ts';
import { declaredEncoding, htmlToText } from './html.ts';
import { docxToText, odtToText } from './office.ts';
import { markdownToText, subtitlesToText, tableToText } from './plain.ts';

export interface ImportOptions {
  /** The encoding the user picked from the previews. */
  encoding?: string;
}

export interface ImportResult {
  title: string;
  /** Empty while `needsEncoding` is true. */
  text: string;
  /** Empty while `needsEncoding` is true. */
  encoding: string;
  /** Sentences for the user. */
  warnings: string[];
  /** True when the file is not Unicode. Show the previews and import again with the chosen encoding. */
  needsEncoding: boolean;
  previews: EncodingPreview[];
}

type Format = 'text' | 'markdown' | 'csv' | 'tsv' | 'html' | 'docx' | 'odt' | 'subtitles';

const FORMATS: Record<string, Format> = {
  txt: 'text', text: 'text', md: 'markdown', markdown: 'markdown', csv: 'csv', tsv: 'tsv', tab: 'tsv', html: 'html',
  htm: 'html', xhtml: 'html', docx: 'docx', odt: 'odt', srt: 'subtitles', vtt: 'subtitles',
};

export const IMPORT_EXTENSIONS: readonly string[] = Object.keys(FORMATS).map((extension) => `.${extension}`);

/** The last part of a path, whichever way its slashes lean, split into name and extension. */
export function splitFileName(path: string): { base: string; extension: string } {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? { base: name, extension: '' } : { base: name.slice(0, dot), extension: name.slice(dot + 1).toLowerCase() };
}

/** Titles are shown in one line and written into files, so nothing odd may be in them. */
export function cleanTitle(title: string): string {
  // Cut twice: first so that a page that is all title costs nothing, then between characters.
  return [...title.slice(0, 2000).normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()].slice(0, 200).join('');
}

export function checkSize(bytes: Uint8Array): void {
  if (bytes.length > LIMITS.fileBytes) {
    throw new ImportError('too-large', 'This file is larger than 100 MB. Split it into smaller files.');
  }
}

function startsWith(bytes: Uint8Array, text: string): boolean {
  return [...text].every((char, index) => bytes[index] === char.charCodeAt(0));
}

/** Files we know but cannot read deserve better advice than "unknown". */
function formatOf(extension: string, bytes: Uint8Array): Format {
  if (startsWith(bytes, '%PDF')) {
    throw new ImportError('unsupported', 'PDF files cannot be read here. Open the file, copy the text and paste it, or convert it to .docx or .txt.');
  }
  if (startsWith(bytes, '{\\rtf') || extension === 'rtf' || extension === 'doc') {
    throw new ImportError('unsupported', 'This format cannot be read here. Open the document in a word processor and save it as .docx or .odt.');
  }
  // Not a plain lookup: "constructor" is an extension like any other.
  const format = Object.hasOwn(FORMATS, extension) ? FORMATS[extension] : undefined;
  if (format === undefined) {
    throw new ImportError('unsupported', `This kind of file cannot be read here. These can: ${IMPORT_EXTENSIONS.join(', ')}.`);
  }
  return format;
}

/** Reads the text out of a file. Throws an ImportError when that is not possible. */
export function importFile(name: string, bytes: Uint8Array, options: ImportOptions = {}): ImportResult {
  checkSize(bytes);
  const { base, extension } = splitFileName(name);
  const format = formatOf(extension, bytes);
  const result = (title: string, text: string, encoding: string, warnings: string[]): ImportResult => {
    const plain = text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '');
    if (!/\p{L}/u.test(plain)) warnings.push('There are no letters in this file.');
    return { title: cleanTitle(title), text: plain, encoding, warnings, needsEncoding: false, previews: [] };
  };

  if (format === 'docx') return result(base, docxToText(bytes), 'utf-8', []);
  if (format === 'odt') return result(base, odtToText(bytes), 'utf-8', []);

  const declared = format === 'html' ? declaredEncoding(bytes) : undefined;
  const decoded = decodeText(bytes, { encoding: options.encoding, declared });
  if (Array.isArray(decoded)) {
    return { title: cleanTitle(base), text: '', encoding: '', warnings: [], needsEncoding: true, previews: decoded };
  }

  const source = decoded.text.replace(/\r\n?/g, '\n');
  const { encoding, warnings } = decoded;
  switch (format) {
    case 'text':
      return result(base, source, encoding, warnings);
    case 'markdown':
      return result(base, markdownToText(source), encoding, warnings);
    case 'csv':
      return result(base, tableToText(source), encoding, warnings);
    case 'tsv':
      return result(base, tableToText(source, '\t'), encoding, warnings);
    case 'subtitles':
      return result(base, subtitlesToText(source), encoding, warnings);
    case 'html': {
      const page = htmlToText(source);
      return result(page.title || base, page.text, encoding, warnings);
    }
  }
}
