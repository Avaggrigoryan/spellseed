import type { HtmlCheckerStrings } from '@spellseed/exporters';
import { en } from '../../../i18n/en/index.ts';
import { t } from '../../../i18n/index.ts';

type PageKey = Extract<keyof typeof en.home, `page_${string}`>;

/** The interface of the one-page checker in the language the person sees now. */
export function pageTexts(): Partial<HtmlCheckerStrings> {
  const keys = Object.keys(en.home).filter((key): key is PageKey => key.startsWith('page_'));
  return Object.fromEntries(keys.map((key) => [key.slice('page_'.length), t(`home.${key}`)]));
}
