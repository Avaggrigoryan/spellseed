import { useEffect } from 'preact/hooks';
import { locale, t } from '../../i18n/index.ts';
import { Main, PageHead } from '../../ui/index.ts';
import './about.css';

export function About() {
  useEffect(() => {
    document.title = `${t('about.title')} – ${t('common.appName')}`;
  }, [locale.value]);
  return (
    <>
      <PageHead />
      <Main class="wide about">
        <h1>{t('about.title')}</h1>
        <p>{t('about.licence')}</p>
        <h2>{t('about.partsTitle')}</h2>
        <ul class="ruled">
          <li>{t('about.andika')}</li>
          <li>{t('about.hunspell')}</li>
          <li>{t('about.code')}</li>
        </ul>
        <h2>{t('about.textsTitle')}</h2>
        <ul class="ruled">
          <li>{t('about.udhr')}</li>
          <li>{t('about.names')}</li>
          <li>{t('about.numbers')}</li>
        </ul>
      </Main>
    </>
  );
}
