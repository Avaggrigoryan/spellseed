# @spellseed/checker

A small spell checker for the dictionaries that Spellseed writes. It travels inside the one-file HTML checker that people send each other, so it depends on nothing and stays under 12,000 bytes when minified.

```ts
import { createChecker, unsupportedDirectives } from '@spellseed/checker';

const checker = createChecker(aff, dic); // the text of the two files
checker.check('word');                   // true or false
checker.suggest('wrod', 5);              // the likeliest first
unsupportedDirectives(aff);              // [] for our own dictionaries
```

It understands `SET UTF-8`, `FLAG num`, `LANG`, `TRY`, `REP`, `MAP`, `IGNORE`, `ICONV`, `BREAK`, `FULLSTRIP`, `NOSUGGEST`, `FORBIDDENWORD`, `SUBSTANDARD`, and `PFX`/`SFX` rules without conditions beyond the letters they take away. For anything else `unsupportedDirectives` returns the names, and the answers can be wrong. Use `@spellseed/engine`, which is Hunspell itself, for dictionaries from elsewhere.

## The rule: agree with Hunspell

People meet our dictionaries in LibreOffice and Firefox, where Hunspell gives the answers. The checker therefore says what Hunspell 1.7.2 says, habits included. `test/agreement.test.ts` compares the two on thousands of odd dictionaries, `test/case.test.ts` on every letter.

The habits worth knowing:

| Input | What happens |
|---|---|
| Numbers | `2024`, `1.5`, `3,14` and `10-12` are always accepted. `12a`, `10%` and digits of other scripts are words like any other. |
| Full stops at the end | They are ignored: `word...` is accepted when `word` is. So is an empty word. |
| Hyphens | `foo-bar` is accepted when `foo` and `bar` are, and so are `foo-`, `-foo` and `foo--bar`. `BREAK 0` in the affix file switches this off. Words with ten hyphens or more are refused. |
| Hyphens in capitals | `PARIS-RUE` is accepted, `PARIS-LYON` is not when only `Lyon` has a capital in the list: after the first try, Hunspell goes on with `Paris-lyon`. |
| Long words | 300 bytes and more are refused. That is 300 letters of English, but only 100 of Amharic. |
| Capitals | `House` and `HOUSE` are accepted for `house`. `NATO`, `Paris` and `iPhone` need their capitals; `PARIS` and `IPHONE` are fine too. |
| German ß | `STRAßE` is accepted for `Straße`, `STRASSE` and `STRAẞE` are not. |
| Greek ς | `ΛΌΓΟΣ` is not accepted for `λόγος`, because the small letter of Σ is σ. |
| Apostrophes in capitals | `D'ARTAGNAN` is accepted for `d'Artagnan`, `SANT'ELIA` for `Sant'Elia`. Only the straight apostrophe works this way. |
| Turkic i | i–İ and ı–I are pairs when `LANG` is `tr`, `tr_TR`, `az`, `az_AZ` or `crh`, and under no other name. Even then `İSTANBUL` is not accepted for `İstanbul`. |
| Young letters | Letters whose capital came to Unicode after about 2005, such as ʉ, have no capital for Hunspell: `Ʉla` is refused, `ʉLA` accepted. |
| Letters beyond U+FFFF | Those of Adlam or Osage have no capitals for Hunspell. If the affix file has an `IGNORE` line, words with such letters are never accepted. This is the one point where the checker differs: it accepts them. |
| Rules on words in capitals | With a rule that adds `s` to `NATO`, both `NATOs` and `NATOS` are accepted. The rule is also tried on small letters, which can produce spellings nobody meant. |
| Forbidden words | `FORBIDDENWORD` refuses the word, also with a capital and in capitals, but not its forms. Hunspell goes by the first line of a word, so the refusal must come before other lines of the same word. When it stands elsewhere, the checker can differ from Hunspell on rare forms. Our own dictionaries never have both. |
| Conversions | Among `ICONV` lines, Hunspell's search can miss an entry when a longer one begins with it. In practice this concerns Greek typed with separate accents: with `ΐ` in the alphabet, `ϊ` is not always put together. |

`compileDictionary` in `@spellseed/core` knows all this. It lists `İSTANBUL`, `STRASSE`, `ΛΟΓΟΣ` and `Ʉla` as words of their own, writes out the forms of words like `NATO`, and leaves `IGNORE` away where it would do harm. What remains for the people who use the dictionary are the lines on hyphens in capitals and on Greek with separate accents.

## How it works

- `parse.ts` reads both files once. Words stay a plain map from spelling to flags; nothing is expanded.
- `check.ts` takes endings and beginnings off the word that was typed, and looks up what remains.
- `case.ts` holds the few places where Hunspell's capitals differ from those of JavaScript.
- `suggest.ts` tries corrections (`REP`), capitals, related letters (`MAP`), two words written as one, and then all words within two mistakes. It ranks them by how likely the mistake is.
- `subset.ts` names the directives that the checker does not know.
