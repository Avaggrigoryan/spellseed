export { compileDictionary } from './compile.ts';
export { DictionaryError, type DictionaryErrorCode } from './errors.ts';
export { editHunspell, type EditCode, type EditedDictionary, type EditNote } from './edit.ts';
export { expandDictionary } from './expand.ts';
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
export { lintHunspell, type LintCode, type LintIssue } from './lint.ts';
