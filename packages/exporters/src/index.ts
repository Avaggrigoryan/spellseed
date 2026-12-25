import { reportToShare } from './common.ts';
import { toXpi, type XpiOptions } from './firefox.ts';
import { toHtmlChecker, type HtmlCheckerOptions } from './html/page.ts';
import { toHunspellZip } from './hunspell-zip.ts';
import { toOxt } from './libreoffice.ts';
import { canBeListed, toKeymanTsv, toReportJson, toWordList } from './lists.ts';
import type { PackageFile, PackageInput } from './types.ts';

export { dictionaryName, dictionaryTitle, isDeviceName, reportToShare } from './common.ts';
export { defaultGeckoId, isGeckoId, toXpi, type XpiOptions } from './firefox.ts';
export { toHtmlChecker, type HtmlCheckerOptions } from './html/page.ts';
export { ENGLISH as HTML_CHECKER_ENGLISH, type HtmlCheckerStrings } from './html/strings.ts';
export { dictionaryFiles, toHunspellZip } from './hunspell-zip.ts';
export { libreOfficeLanguage, type LibreOfficeLanguage, type LibreOfficeMenu } from './libreoffice-languages.ts';
export { languageInLibreOffice, libreOfficeSteps, toOxt } from './libreoffice.ts';
export { canBeListed, MAX_LISTED, toKeymanTsv, toReportJson, toWordList } from './lists.ts';
export type { PackageFile, PackageInput } from './types.ts';

/**
 * Everything at once. The lists are left out when the dictionary accepts more than MAX_LISTED
 * words, and the report card when nothing has been measured, or on too little text.
 */
export function allPackages(input: PackageInput, options: XpiOptions & HtmlCheckerOptions = {}): PackageFile[] {
  return [
    toOxt(input),
    toXpi(input, options),
    toHtmlChecker(input, options),
    toHunspellZip(input),
    ...(canBeListed(input) ? [toWordList(input), toKeymanTsv(input)] : []),
    ...(reportToShare(input.report) === null ? [] : [toReportJson(input)]),
  ];
}
