export { compileDictionary } from './compile.ts';
export { DictionaryError, type DictionaryErrorCode } from './errors.ts';
export { editAndCheck, editHunspell, type DictionaryChange, type EditCode, type EditedDictionary, type EditNote } from './edit.ts';
export { expandDictionary, sampleForms } from './expand.ts';
export { declareEncoding, FIXES, fixHunspell, type FixCode, type FixedDictionary } from './fix.ts';
export {
  parseHunspell,
  type AffixGroup,
  type AffixRule,
  type AffixTable,
  type DictionaryEntry,
  type FlagStyle,
  type HunspellFile,
  type HunspellModel,
} from './format.ts';
export { languageOfDictionary } from './language.ts';
export { lintHunspell, type LintCode, type LintIssue, type LintValues } from './lint.ts';
export { encodingReadings, type EncodingReading } from './readings.ts';
export {
  isXpiSignature, readDictionaryPackage, writeDictionaryPackage, type DictionaryPackage, type FoundDictionary, type NamedFile,
} from './package.ts';
