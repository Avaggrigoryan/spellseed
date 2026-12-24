import { t } from '../../i18n/index.ts';
import { SOURCE_URL } from '../../links.ts';
import { href } from '../../router.ts';

export function Foot() {
  return (
    <footer class="foot wide">
      <p>{t('front.footerLicence')}</p>
      <ul class="row">
        <li>
          <a href={href({ name: 'about' })}>{t('front.footerAbout')}</a>
        </li>
        {SOURCE_URL && (
          <>
            <li>
              <a href={SOURCE_URL}>{t('front.footerSource')}</a>
            </li>
            <li>
              <a href={`${SOURCE_URL}/blob/main/spec/project-format.md`}>{t('front.footerFormat')}</a>
            </li>
          </>
        )}
      </ul>
    </footer>
  );
}
