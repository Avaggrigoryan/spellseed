import { t } from '../../i18n/index.ts';
import { chooseFile, openProjectFile, PROJECT_FILES } from '../../state/files.ts';
import { Button } from '../../ui/index.ts';

export function OpenFile() {
  return (
    <Button kind="quiet" icon="file" onClick={() => chooseFile(PROJECT_FILES, (file) => void openProjectFile(file))}>
      {t('front.openFile')}
    </Button>
  );
}
