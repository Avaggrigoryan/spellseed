import { t, type Key } from '../../i18n/index.ts';

const LIMITS: [title: Key, body: Key][] = [
  ['front.limitSpaces', 'front.limitSpacesBody'],
  ['front.limitCompounds', 'front.limitCompoundsBody'],
  ['front.limitInside', 'front.limitInsideBody'],
  ['front.limitSpelling', 'front.limitSpellingBody'],
];

/** What it cannot do, and what stays private. */
export function Limits() {
  return (
    <section class="limits wide">
      <div>
        <h2>{t('front.limitsTitle')}</h2>
        <dl class="limits-list">
          {LIMITS.map(([title, body]) => (
            <div key={title}>
              <dt>{t(title)}</dt>
              <dd>{t(body)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div class="private">
        <h2>{t('front.privateTitle')}</h2>
        <p>{t('front.privateBody')}</p>
        <p>{t('front.privateTest')}</p>
      </div>
    </section>
  );
}
