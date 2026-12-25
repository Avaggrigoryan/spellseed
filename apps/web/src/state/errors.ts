import { t } from '../i18n/index.ts';
import { WorkerError } from '../worker/protocol.ts';

const codeOf = (error: unknown) => (error instanceof WorkerError ? error.code : undefined);
const detailOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Says in the user's language what went wrong with a file. The codes come from core/project. */
export function errorText(error: unknown): string {
  const detail = detailOf(error);
  switch (codeOf(error)) {
    case 'not-a-project':
    case 'not-a-zip':
      return t('errors.notAProject');
    case 'newer-version':
      return t('errors.newerVersion');
    case 'damaged':
    case 'unsupported':
      return t('errors.damaged');
    case 'too-big':
    case 'too-many-files':
      return t('errors.tooBig');
    case 'git-conflict':
      return t('errors.gitConflict', { detail });
    case undefined:
      return t('errors.other', { detail });
    default:
      return t('errors.badContent', { detail });
  }
}

/** The same where nothing else says that something went wrong. */
export const unexpectedText = (error: unknown): string =>
  codeOf(error) === undefined ? t('common.unexpected', { reason: detailOf(error) }) : errorText(error);
