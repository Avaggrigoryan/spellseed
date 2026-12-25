import { t, tx } from '../../i18n/index.ts';
import { SOURCE_URL } from '../../links.ts';
import { href } from '../../router.ts';

/** Repair, command line, translation. The last two lead to the source code, and are left out when nobody knows where that is. */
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
        {SOURCE_URL && (
          <>
            <li>
              <h3>
                <a href={`${SOURCE_URL}/blob/main/docs/CLI.md`}>{t('front.commandLine')}</a>
              </h3>
              <p>{tx('front.commandLineBody', { code: (text) => <code>{text}</code> })}</p>
            </li>
            <li>
              <h3>
                <a href={`${SOURCE_URL}/blob/main/docs/TRANSLATING.md`}>{t('front.translate')}</a>
              </h3>
              <p>{t('front.translateBody')}</p>
            </li>
          </>
        )}
      </ul>
    </section>
  );
}
