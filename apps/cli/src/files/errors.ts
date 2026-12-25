import { CliError, UsageError } from '../errors.ts';

const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException | null)?.code ?? '';

/** True when Windows refuses because somebody else has the file open. EPERM and EACCES are also what it says then. */
export function mayBeLocked(error: unknown, platform: NodeJS.Platform): boolean {
  return codeOf(error) === 'EBUSY' || (platform === 'win32' && ['EPERM', 'EACCES'].includes(codeOf(error)));
}

/** What a failed file operation means for the person in front of the computer. `doing` completes "could not be ...". */
export function explainFileError(error: unknown, file: string, doing: 'read' | 'written', platform: NodeJS.Platform): Error {
  const failed = `${file} could not be ${doing}`;
  if (mayBeLocked(error, platform)) {
    return new CliError(
      `${failed}. Another program may have it open, or you may not have the right to change it.`,
      'Close it in other programs, such as a spreadsheet, and try again.',
    );
  }
  switch (codeOf(error)) {
    case 'ENOENT':
      return new UsageError(`There is no ${file}.`, 'Check the spelling, and which folder you are in.');
    case 'EISDIR':
      return new UsageError(`${file} is a folder, and a file is needed here.`);
    case 'ENOTDIR':
      return new UsageError(`${failed}, because a part of this path is a file and not a folder.`);
    case 'EACCES':
    case 'EPERM':
      return new CliError(`${failed}: you do not have the right to do that.`, 'Choose another folder, or ask whoever looks after this computer.');
    case 'EROFS':
      return new CliError(`${failed}: this disk cannot be written to.`, 'Copy the project somewhere else and work on the copy.');
    case 'ENOSPC':
    case 'EDQUOT':
      return new CliError(`${failed}: the disk is full.`, 'Make room and try again.');
    case 'ENAMETOOLONG':
      return new CliError(`${failed}: the name or path is too long for this disk.`, 'Use a shorter name or a folder higher up.');
    default:
      return error instanceof Error ? error : new Error(String(error));
  }
}
