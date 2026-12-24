import { t, tx } from '../../i18n/index.ts';
import { SOURCE_URL } from '../../links.ts';
import { href } from '../../router.ts';

/** Repair, command line, translation. */
export function Others() {
  return (
    <section class="others wide">
      <h2>{t('front.otherTitle')}</h2>
      <ul class="others-list">
        <li>
          <h3>
            <a href={href({ name: 'repair' })}>{t('front.repair')}</a>
          </h3>
          <p>{t('front.repairBody')}</p>
        </li>
        <li>
          <h3>{SOURCE_URL ? <a href={`${SOURCE_URL}#readme`}>{t('front.commandLine')}</a> : t('front.commandLine')}</h3>
          <p>{tx('front.commandLineBody', { code: (text) => <code>{text}</code> })}</p>
        </li>
        <li>
          <h3>
            {SOURCE_URL ? <a href={`${SOURCE_URL}/blob/main/docs/WEB.md`}>{t('front.translate')}</a> : t('front.translate')}
          </h3>
          <p>{t('front.translateBody')}</p>
        </li>
      </ul>
    </section>
  );
}
