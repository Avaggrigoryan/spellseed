import { describe, expect, it } from 'vitest';
import { libreOfficeLanguage } from '../src/index.ts';

// Each answer was checked against the menus of LibreOffice 24.2; see libreoffice.slow.test.ts for the ones asked every time.
describe('libreOfficeLanguage', () => {
  it.each([
    ['cy', 'Latn', ['cy', 'cy-GB'], 'western'],
    ['sme', 'Latn', ['sme', 'se', 'se-FI', 'se-NO', 'se-SE'], 'western'],
    ['fr-CA', 'Latn', ['fr-CA'], 'western'],
    ['sr', 'Cyrl', ['sr', 'sr-CS', 'sr-ME', 'sr-RS'], 'western'],
    ['sr-Latn', 'Latn', ['sr-Latn', 'sr-Latn-CS', 'sr-Latn-ME', 'sr-Latn-RS'], 'western'],
    ['ca-valencia', 'Latn', ['ca-valencia', 'ca-ES-valencia'], 'western'],
    ['mg', 'Latn', ['mg', 'plt-MG'], 'western'],
    ['ku', 'Arab', ['ku', 'ku-Arab', 'ckb-IQ', 'ckb-IR'], 'complex'],
  ])('finds %s in %s in the menus', (tag, script, locales, menu) => {
    expect(libreOfficeLanguage(tag, script)).toEqual({ locales, register: null, menu });
  });

  it.each([
    ['lad', 'Hebr', ['lad', 'lad-IL'], 'lad-IL', 'complex'],
    ['ig', 'Latn', ['ig', 'ig-NG'], 'ig-NG', 'western'],
    ['az-Arab', 'Arab', ['az-Arab', 'az-Arab-IR'], 'az-Arab-IR', 'complex'],
    ['az', 'Arab', ['az', 'az-Arab', 'az-IR', 'az-Arab-IR'], 'az-Arab-IR', 'complex'],
    ['ff-Adlm', 'Adlm', ['ff-Adlm', 'ff-Adlm-GN'], 'ff-Adlm-GN', 'complex'],
    ['qaa-x-talori', 'Latn', ['qaa-x-talori'], 'qaa-x-talori', 'western'],
    ['en-x-scouse', 'Latn', ['en-x-scouse'], 'en-x-scouse', 'western'],
    // The likely region of toki pona is "the world", 001, which LibreOffice does not take for a region.
    ['tok', 'Latn', ['tok'], 'tok', 'western'],
  ])('registers %s in %s', (tag, script, locales, register, menu) => {
    expect(libreOfficeLanguage(tag, script)).toEqual({ locales, register, menu });
  });
});
