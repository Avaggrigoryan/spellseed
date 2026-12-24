import { useEffect } from 'preact/hooks';
import { locale, t } from '../../i18n/index.ts';
import { Main, PageHead, PlaceHead } from '../../ui/index.ts';

/** For dictionaries that exist already. */
export function Repair() {
  useEffect(() => {
    document.title = `${t('repair.title')} – ${t('common.appName')}`;
  }, [locale.value]);
  return (
    <>
      <PageHead />
      <Main class="wide stack">
        <PlaceHead title={t('repair.title')}>{t('repair.intro')}</PlaceHead>
        <h2>{t('repair.needTitle')}</h2>
        <p class="reading">{t('repair.needBody')}</p>
      </Main>
    </>
  );
}
