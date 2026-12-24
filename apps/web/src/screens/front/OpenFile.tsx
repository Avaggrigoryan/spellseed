import { t } from '../../i18n/index.ts';
import { chooseFile, openProjectFile } from '../../state/files.ts';
import { Button } from '../../ui/index.ts';

export function OpenFile() {
  return (
    <Button kind="quiet" icon="file" onClick={() => chooseFile('.spellseed', (file) => void openProjectFile(file))}>
      {t('front.openFile')}
    </Button>
  );
}
