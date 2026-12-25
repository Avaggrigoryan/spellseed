export type DictionaryErrorCode = 'too-many-patterns' | 'too-many-forms' | 'unknown-encoding' | 'too-large' | 'no-free-flag'
  | 'no-dictionary' | 'no-affix-file' | 'no-word-file';

/** A dictionary cannot be written or read. The message is plain English; programs that translate it use `code`. */
export class DictionaryError extends Error {
  readonly code: DictionaryErrorCode;

  constructor(code: DictionaryErrorCode, message: string) {
    super(message);
    this.name = 'DictionaryError';
    this.code = code;
  }
}
