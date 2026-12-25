/** Exit codes, as promised in docs/ARCHITECTURE.md. */
export const FINE = 0;
export const PROBLEM_FOUND = 1;
export const WRONG_USAGE = 2;
export const UNEXPECTED = 3;

export type ExitCode = typeof FINE | typeof PROBLEM_FOUND | typeof WRONG_USAGE | typeof UNEXPECTED;

/** Something the person can put right. The message says what happened, the hint what to do next. */
export class CliError extends Error {
  readonly exitCode: ExitCode;
  readonly hint: string | undefined;

  constructor(message: string, hint?: string, exitCode: ExitCode = UNEXPECTED) {
    super(message);
    this.name = 'CliError';
    this.hint = hint;
    this.exitCode = exitCode;
  }
}

/** The command was not understood, or names something that is not there. */
export class UsageError extends CliError {
  constructor(message: string, hint?: string) {
    super(message, hint, WRONG_USAGE);
    this.name = 'UsageError';
  }
}
