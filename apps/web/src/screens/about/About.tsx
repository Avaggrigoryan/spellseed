import { useEffect } from 'preact/hooks';
import { version } from '../../../package.json';
import { locale, t, tx } from '../../i18n/index.ts';
import { COUNTS_URL, SOURCE_URL } from '../../links.ts';
import { Main, PageHead } from '../../ui/index.ts';
import { EARLIER, PARTS } from './parts.ts';
import './about.css';

/** What happens to people's work, whose work this is built from, and who did it before. */
export function About() {
  useEffect(() => {
    document.title = `${t('about.title')} – ${t('common.appName')}`;
  }, [locale.value]);
  return (
    <>
      <PageHead />
      <Main class="wide about">
        <h1>{t('about.title')}</h1>
        <p>{t('about.version', { version })}</p>
        <p>{t('about.licence')}</p>
        {SOURCE_URL && (
          <p>
            <a href={SOURCE_URL}>{t('front.footerSource')}</a>
          </p>
        )}

        <h2>{t('about.privacyTitle')}</h2>
        <div class="stack">
          <p>{t('about.privacyStays')}</p>
          <p>{t('about.privacyServer')}</p>
          <p>{t('about.privacyShared')}</p>
        </div>

        <h2>{t('about.partsTitle')}</h2>
        <ul class="ruled about-list">
          {PARTS.map(({ key, name, by, licence, url }) => (
            <li key={key}>
              <Name name={name} url={url} />
              <span>{t(`about.${key}`)}</span>
              <span class="soft small" translate={false} lang="en">
                {by}. {licence}
              </span>
            </li>
          ))}
        </ul>
        <p class="about-notices">
          <a href="licences.txt">{t('about.notices')}</a>
        </p>

        <h2>{t('about.textsTitle')}</h2>
        <ul class="ruled about-list">
          <li>{t('about.udhr')}</li>
          <li>{t('about.names')}</li>
          <li>
            <span>{tx('about.numbers', { link: (text) => <a href={COUNTS_URL}>{text}</a> })}</span>
          </li>
        </ul>

        <h2>{t('about.earlierTitle')}</h2>
        <p>{t('about.earlierBody')}</p>
        <ul class="ruled about-list">
          {EARLIER.map(({ key, name, url }) => (
            <li key={key}>
              <Name name={name} url={url} />
              <span>{t(`about.${key}`)}</span>
            </li>
          ))}
        </ul>
      </Main>
    </>
  );
}

function Name({ name, url }: { name: string; url: string }) {
  return (
    <a href={url} translate={false}>
      {name}
    </a>
  );
}
