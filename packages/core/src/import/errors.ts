export type ImportProblem =
  | 'unsupported'
  | 'too-large'
  | 'damaged'
  | 'protected'
  | 'not-text'
  | 'unknown-encoding';

/** A file that cannot be read. The message says what happened and what to do next. */
export class ImportError extends Error {
  readonly code: ImportProblem;

  constructor(code: ImportProblem, message: string) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
  }
}

const MEGABYTE = 1024 * 1024;

/** Far more than any real text. They keep a hostile file from filling the memory. */
export const LIMITS = {
  fileBytes: 100 * MEGABYTE,
  zipEntries: 10_000,
  /** Of the parts of a document that are read, once unpacked. */
  unpackedBytes: 100 * MEGABYTE,
  /** One inside the other, as with a text box in a paragraph. */
  openParagraphs: 200,
  words: 5_000_000,
} as const;
