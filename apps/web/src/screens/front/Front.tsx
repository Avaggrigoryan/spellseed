import { useEffect, useState } from 'preact/hooks';
import { locale, t, tx } from '../../i18n/index.ts';
import { href } from '../../router.ts';
import { openExample } from '../../state/files.ts';
import { store } from '../../state/index.ts';
import { Button, ButtonLink, Main, PageHead, Squiggle } from '../../ui/index.ts';
import { Foot } from './Foot.tsx';
import { Limits } from './Limits.tsx';
import { Numbers } from './Numbers.tsx';
import { OpenFile } from './OpenFile.tsx';
import { Others } from './Others.tsx';
import { Projects } from './Projects.tsx';
import { Sample } from './Sample.tsx';
import { Story } from './Story.tsx';
import './front.css';

export function Front() {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void store.refreshList();
  }, []);
  useEffect(() => {
    document.title = t('front.documentTitle');
  }, [locale.value]);

  const startExample = async () => {
    setBusy(true);
    await openExample();
    setBusy(false);
  };

  return (
    <>
      <PageHead isFront />
      <Main>
        <Projects />
        <section class="opening wide">
          <h1 class="hero">{tx('front.hero', { squiggle: (text) => <Squiggle known={false}>{text}</Squiggle> })}</h1>
          <Sample />
          <div class="opening-foot">
            <p class="lead">{t('front.lead')}</p>
            <div class="row opening-actions">
              <ButtonLink kind="primary" large href={href({ name: 'new' })}>
                {t('front.start')}
              </ButtonLink>
              <Button large disabled={busy} onClick={() => void startExample()}>
                {t('front.example')}
              </Button>
              {/* Who has projects here finds it beside them. */}
              {store.list.value?.length === 0 && <OpenFile />}
            </div>
          </div>
        </section>
        <Story />
        <Numbers />
        <Limits />
        <Others />
      </Main>
      <Foot />
    </>
  );
}
