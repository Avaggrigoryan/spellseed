import type { ComponentChildren } from 'preact';
import { t } from '../i18n/index.ts';
import { href } from '../router.ts';
import { LanguageMenu } from './LanguageMenu.tsx';
import { Mark } from './Mark.tsx';
import './page-head.css';

/** The bar above every screen outside a project. The mark leads to the front page. */
export function PageHead({ children, isFront = false }: { children?: ComponentChildren; isFront?: boolean }) {
  const name = (
    <>
      <Mark />
      {t('common.appName')}
    </>
  );
  return (
    <header class="page-head wide">
      {isFront ? (
        <span class="wordmark">{name}</span>
      ) : (
        <a class="wordmark" href={href({ name: 'front' })}>
          {name}
        </a>
      )}
      {children ?? <LanguageMenu />}
    </header>
  );
}
