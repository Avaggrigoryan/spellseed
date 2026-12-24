import { t } from '../i18n/index.ts';
import { WorkerError } from '../worker/protocol.ts';

/** Says in the user's language what went wrong with a file. The codes come from core/project. */
export function errorText(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  switch (error instanceof WorkerError ? error.code : undefined) {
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
