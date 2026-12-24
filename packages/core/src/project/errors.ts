export type ProjectErrorCode =
  | 'not-a-project'
  | 'newer-version'
  | 'bad-json'
  | 'bad-value'
  | 'bad-table'
  | 'bad-id'
  | 'git-conflict'
  | 'different-language';

/**
 * Something is wrong with a project file. The message is plain English for the
 * command line; programs that translate it use `code`, `path` and `line`.
 */
export class ProjectError extends Error {
  readonly code: ProjectErrorCode;
  /** File inside the project, "words.tsv" for example. */
  readonly path?: string;
  /** Counted from 1. */
  readonly line?: number;

  constructor(code: ProjectErrorCode, message: string, path?: string, line?: number) {
    const where = path === undefined ? '' : line === undefined ? `${path}: ` : `${path}, line ${line}: `;
    super(where + message);
    this.name = 'ProjectError';
    this.code = code;
    if (path !== undefined) this.path = path;
    if (line !== undefined) this.line = line;
  }
}
