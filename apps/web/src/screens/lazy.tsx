import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n/index.ts';
import { Button, ScreenMessage } from '../ui/index.ts';
import './lazy.css';

/** A screen that is fetched when it is first shown, so that the front page opens quickly on a slow line. */
export function lazyScreen<Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> {
  let loaded: ComponentType<Props> | undefined;
  return function LazyScreen(props: Props) {
    const [Screen, setScreen] = useState<ComponentType<Props> | undefined>(() => loaded);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Screen) return;
      load().then(
        (component) => setScreen(() => (loaded = component)),
        () => setFailed(true),
      );
    }, []);
    if (Screen) return <Screen {...props} />;
    if (!failed) return <p class="screen-wait">{t('common.loading')}</p>;
    // Some browsers remember that a module did not arrive, and ask for it again only when the page is loaded again.
    return (
      <ScreenMessage title={t('common.screenFailedTitle')}>
        <p>{t('common.screenFailedBody')}</p>
        <Button kind="primary" onClick={() => location.reload()}>
          {t('common.reload')}
        </Button>
      </ScreenMessage>
    );
  };
}
