import { useEffect } from 'preact/hooks';
import { t } from '../../i18n/index.ts';
import { href, type Place } from '../../router.ts';
import { store } from '../../state/index.ts';
import { Button, ButtonLink, ScreenMessage } from '../../ui/index.ts';
import { Workspace } from './Workspace.tsx';

/** Opens the project in the address and shows it, or says why that is not possible. */
export function Project({ id, place }: { id: string; place: Place }) {
  useEffect(() => {
    void store.open(id);
  }, [id]);
  useEffect(() => () => store.close(), []);

  const project = store.project.value;
  if (project && store.summary.value?.id === id) return <Workspace project={project} place={place} />;
  switch (store.status.value) {
    case 'missing':
      return (
        <ScreenMessage title={t('shell.missingTitle')}>
          <p>{t('shell.missingBody')}</p>
          <ButtonLink kind="primary" href={href({ name: 'front' })}>
            {t('shell.missingBack')}
          </ButtonLink>
        </ScreenMessage>
      );
    case 'elsewhere':
      return (
        <ScreenMessage title={t('shell.elsewhereTitle')}>
          <p>{t('shell.elsewhereBody')}</p>
          <Button kind="primary" onClick={() => void store.open(id)}>
            {t('shell.elsewhereContinue')}
          </Button>
        </ScreenMessage>
      );
    default:
      return <p class="screen-wait">{t('shell.opening')}</p>;
  }
}
