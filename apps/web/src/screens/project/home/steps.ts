import { t } from '../../../i18n/index.ts';
import type { InLibreOffice } from '../../../worker/calls/home.ts';

/** What has to be done by hand in LibreOffice. The same steps as in the README of the package, in the interface language. */
export function libreOfficeSteps({ menu, name, isKnown }: InLibreOffice): string[] {
  const choose = t('home.oxtChoose', { tab: t(`home.oxtTab_${menu}`), language: name });
  return [
    t('home.oxtAdd'),
    t('home.oxtRestart'),
    ...(menu === 'western' ? [] : [t(`home.oxtSwitchOn_${menu}`)]),
    t('home.oxtSelect'),
    isKnown ? `${choose} ${t('home.oxtSeveral')}` : choose,
    t('home.oxtCheck'),
  ];
}
