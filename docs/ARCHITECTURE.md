# Architecture

Spellseed turns text in any language into a tested, installable spell checker.
The people it is for are not programmers. Everything runs on their own device.

    text ──► clean ──► word list ──► review ──► teach endings ──► measure ──► package
             core      core          core       core              core        exporters

| Package | What it is | May depend on |
| --- | --- | --- |
| `packages/checker` | A small spell checker for exactly the Hunspell subset we write. Goes inside the one-file HTML checker, so it has **no dependencies** and no copyleft code. | nothing |
| `packages/core` | Text import, cleaning, word list, review ranking, endings, measuring, dictionary writer, repair, project format, merge. No DOM and no Node APIs: it must run in a browser worker, Node and Bun. | checker, fflate |
| `packages/engine` | Adapter around real Hunspell (WebAssembly, `hunspell-wasm`, MPL-1.1 option). The outside judge in tests, the live test bench in the app. | hunspell-wasm |
| `packages/exporters` | `.oxt`, `.xpi`, zip, HTML checker, Keyman list, report card. | core, checker, fflate |
| `apps/cli` | Command line for Linux and Windows. One file per platform, and an npm package. `spellseed app` serves the web app locally. | all |
| `apps/web` | Static web app (Vite, Preact, signals). No server, no outside requests. | all |

Source is TypeScript, imported directly (`exports` points at `src/index.ts`). Relative imports end in `.ts`.
The contract between packages is `packages/core/src/types.ts`.

## Rules that hold everywhere

1. **Nothing leaves the device.** No telemetry, no fonts or scripts from elsewhere, no fetch except the app's own files.
2. **Same input, same bytes.** No clock, no random numbers, no locale-dependent sorting in `core` and `exporters`. Sort words by code point (`compareWords`). Randomness comes from a seeded generator. Dates are passed in.
3. **Honest wording.** The tool never says a word is wrong. It says it is not in the list. A draft says it is a draft, inside every package.
4. **Untrusted files.** Zip size, entry count and expansion caps (a document may unpack to 100 MB, and to 200 times its packed size); a limit on paragraphs inside of paragraphs; control characters are taken out where the command line writes to the terminal; no XML entities or external references; file names from outside are never used as paths; every value put into HTML or XML is escaped; cells in CSV/TSV that start with `= + - @` are defused.
5. **Real Hunspell is the judge.** If our checker and Hunspell disagree about a word on a dictionary we wrote, that is a bug in us.

## Text and words (`core/text`)

`normalizeText(raw, language, clean)`: NFC; line ends to `\n`; remove U+00AD, U+200B, U+2060, U+FEFF; keep ZWNJ and ZWJ; apply `clean.replacements` in order; drop `clean.excludedLines`; with `dedupeLines`, blank out the second and later copies of a line that has at least 3 words and occurs 3 or more times in the project. Idempotent.

`tokenize(text, language)` yields `{ start, end, word, sentenceStart }`. A word is a run of letters `\p{L}` and marks `\p{M}`, plus `ignoreChars`, plus `wordChars` when there is a letter on both sides (or, for `edgeChars`, on one side). ZWNJ/ZWJ count as word-inner. Digits belong to words only if listed in `wordChars`. A run that touches other digits is skipped. Addresses (URLs, e-mail, @names, #tags, file paths) are skipped whole. `word` is the text with `ignoreChars` removed, apostrophes unified to `language.apostrophe`, and look-alikes repaired when `fixMixedScripts` is on. Apostrophe variants: `' ’ ‘ ʼ ʻ ` ´ ′ ꞌ`, but a letter such as ʻokina that the user lists in `wordChars` or that is the chosen `apostrophe` is never changed away.
Sentence start: beginning of text or line, or after `. ! ? … ։ ؟ ۔ । ॥ ።` plus optional closing quotes/brackets and space, and opening quotes/brackets are looked through.

`defaultLanguage(tag)` returns sensible `LanguageSettings`: script from `Intl.Locale(tag).maximize()`; direction; `ignoreChars` for Armenian (`՛՜՞`), Arabic script (harakat U+064B–U+0652, U+0670, tatweel U+0640) and Hebrew (points U+0591–U+05C7); casing (`turkic` for tr, az, crh, tt-Latn, kk-Latn, gag; `none` for scripts without case); `wordChars` `'-` by default.
`writingFit(tag)` returns `'good' | 'poor'` plus a reason code; poor for scripts written without spaces (Thai, Laoo, Khmr, Mymr, Hani, Hira, Kana, Jpan, Hans, Hant, Tibt).

### Casing
The lexicon groups by lower-cased key (`toLocaleLowerCase('tr')` for turkic). The dictionary spelling is lower case if the word was ever seen in lower case; otherwise Title case if seen in Title case in the middle of a sentence; otherwise lower case with `caseGuess = true`. Capitals inside (`iPhone`, `isiZulu`) win when they are more frequent than lower and Title case together or, for a word never seen in lower case, than Title case in the middle of a sentence.
Hunspell then accepts `word`, `Word`, `WORD` for a lower-case entry, and `Word`, `WORD` for a Title-case one.

`buildLexicon(project)` → `Lexicon`. 1 million running words must take under about 5 seconds on a laptop and must not build a string per token beyond what is needed. `blocks` are runs of about 500 words that never cross a source. When texts are missing, entries come from `sharedCounts` and `tokens` is empty.

`inspectCharacters(lexicon, language)` → `CharacterInfo[]`, most frequent first.
`checkSources(project, lexicon)` → `SourceNote[]`. Foreign passages: compare each paragraph's character trigrams with the project's own profile and with about 40 small bundled profiles of widely used languages (`core/data/profiles.ts`, built by `scripts/build-profiles.mjs` from the Universal Declaration of Human Rights, with the project's own language excluded). Only speak up when the paragraph has at least 40 letters and the other language wins clearly.

### Import (`core/import`)
`importFile(name, bytes, opts)` → `{ title, text, encoding, warnings }` for `.txt .md .csv .tsv .html .docx .odt .srt .vtt`; UTF-8 (with or without BOM) and UTF-16 detected, otherwise the result asks for an encoding (`needsEncoding: true` and a preview for the likely ones, decoded with `TextDecoder`). DOCX/ODT are unzipped with fflate under caps and read with a small tolerant XML text reader (footnotes included, deleted tracked changes excluded). Numeric and common named HTML entities are decoded; script and style are dropped. `importWordList(name, bytes)` accepts one word per line, optional tab and count, or a Hunspell `.dic`.

## Review (`core/review`)
`suspicion(lexicon, language)` → `Suspicion[]` by entry id. Signals: a neighbour one edit away that is more frequent, from 2 times upwards and stronger the larger the gap (weaker when the edit is at the end of the word, where endings live, and for words of 3 letters or fewer); improbable letter sequences under a character trigram model trained on the project's own words weighted by log count; mixed scripts; the same letter three times in a row; seen once; seen in only one of several sources; capital only (maybe a name). Neighbours are found with a deletion index, not by comparing all pairs: 100,000 words in under 3 seconds.
`wordStates(project, lexicon, suspicions)` → `WordState[]` by entry id. A decision always beats the automatic rule. Words the project knows only through decisions (added by hand) are included as extra words, see `includedWords`.
`includedWords(project, lexicon, states)` → sorted `{ word, noSuggest }[]`.
`reviewQueue(lexicon, suspicions, states, order)` → entry ids; orders: `'useful'` (default: most frequent undecided first, so each answer changes the most text), `'suspicious'`, `'alphabet'`.
`similarDecisions(...)`: when the user rejects a word, offer the other words that contain the same odd letter sequence.

## Endings (`core/patterns`)
`deriveOp(base, form)` → `{ op } | { irregular: true }`. The stem is the longest common run of whole characters (a base letter with its marks is never split). Pure suffix and pure prefix are preferred when the base is wholly contained. When the stem is shorter than half of the base or shorter than 2 letters (1 for bases of up to 2 letters), the form is irregular: it is kept as a word of its own, never as a rule.
`applyOp(base, op)` → string or null when `strip` does not match.
`derivePattern(base, forms)` → pattern draft, duplicates removed, order kept.
`findCandidates(pattern, lexicon, opts)` → `PatternCandidate[]`. A candidate has at least one non-base form in the text. The score is an estimated chance, 0 to 1, that the word belongs and all its forms are right. It rests on: attested forms, each weighted by how rare that op is by accident; agreement of the word's ending (last 1–3 letters and last vowel) with words that take the same endings in the text and with words already confirmed or refused; competing endings; frequency; capitals only. Ending agreement is what makes vowel harmony work without anyone writing a rule: after `ev → evler` and `kitap → kitaplar` are taught as two patterns, `göl` must rank high for the first and low for the second.
`bulkAdvice(pattern, candidates)` → after at least 12 looked at and 90 % or more right, the remaining candidates with a score of 0.8 or more may be accepted together (`via: 'bulk'`); otherwise not offered.
`suggestEndings(lexicon, states, opts)` → `EndingSuggestion[]`, never applied without the user.

## Writing the dictionary (`core/hunspell`)
`compileDictionary(project, lexicon, states)` → `CompiledDictionary`.
Accepted words are **exactly**: included words; for each enabled pattern, every `yes` member and its forms minus `except`; irregular forms the user typed in. Of what patterns make, refused words stay out, but a refused member still has its forms. Nothing else, apart from Hunspell's own handling of capitals, numbers and hyphens.

- `SET UTF-8`, `LANG` for turkic casing, `FLAG num`, `TRY` (letters by frequency), `WORDCHARS`, `IGNORE`, `BREAK` always written out: the hyphen and every other sign that ends a word in this project, so that Hunspell cuts a text where we do, `NOSUGGEST 60001`, `FORBIDDENWORD 60002` (refused words that Hunspell would otherwise accept), `SUBSTANDARD 60003` (capitalised spellings that Hunspell cannot derive), `MAP` for letters that share a base letter (`eéẹ`), `REP` for corrections the user gave, `ICONV` for apostrophe variants, for decomposed or misordered accents, and in languages with the palochka for its small form (words are written with U+04C0) and for the letters people type in its place, `MAXNGRAMSUGS`, `MAXDIFF`.
- Each pattern becomes one `SFX` flag for its suffix-only forms and one `PFX` flag for its prefix-only forms, cross product off. If the forms with both a prefix and a suffix are exactly every combination of the pattern's prefixes and suffixes, cross product is on instead. Otherwise those forms are written out as words. Members with exceptions are written out as words.
- `strip` is protected by a condition that spells out the stripped letters.
- Two patterns may meet in one word; make sure that a prefix flag of one and a suffix flag of the other cannot combine into forms nobody confirmed (keep cross product off, or write out).
- Words with `/`, spaces, tabs or a leading digit are escaped or refused with a warning. The first `.dic` line is the count.
- More than 60,000 patterns or forms beyond 5 million: refuse with a clear error.

`expandDictionary(aff, dic, limit)` → all accepted base forms, for tests and the word-list export.
`parseHunspell(affBytes, dicBytes)` → loss-free model for repair: every line kept, encoding from `SET` (legacy 8-bit encodings through `TextDecoder`), flags understood for `FLAG` char/long/num/UTF-8. `lintHunspell(model)` → `{ severity, code, line, file, text }[]`: wrong count, duplicate entries, undefined flags, rules that can never apply, unsorted `SFX`/`PFX` counts, byte-order mark, entries not in NFC, letters missing from `TRY`, mixed scripts. `editHunspell(model, { add, remove })` → new files with all untouched lines byte-identical; `remove` of a word made by an affix rule writes a `FORBIDDENWORD` entry and says so. For files without `SET` that are not UTF-8, `encodingReadings(model)` gives some of the words in every encoding Hunspell knows, and `declareEncoding(model, encoding)` adds the line for the one somebody recognised. Our reading of a foreign dictionary can be wrong, so `editAndCheck` asks Hunspell itself about every word afterwards: one that is still accepted gets a `FORBIDDENWORD` entry, and if that does not help either, it is reported as `still-accepted` and not as removed. A letter that the encoding of the dictionary does not have is reported and not written.

## Measuring (`core/measure`)
`measure(project, lexicon, states, opts)` → `ReportCard | null` (null when there is no running text).
Five folds. With 5 or more sources that each hold at least 2 % of the words, whole sources are held out; otherwise blocks, dealt out in turn. For each fold, a word is known only if it would be known without that fold: a reviewed word must still occur in the rest; an auto-accepted word must still reach `autoMinCount` in the rest; a pattern form counts when its base word occurs in the rest and the member is confirmed. Tokens whose word was refused (`no`) are left out: catching those is the point. Undecided words stay in and count against us.
`running`, `distinct`: mean over folds, `low`/`high` the worst and best fold. `falseAlarmsPerPage = (1 - running) * 250`. `typosCaught`: seeded one-edit mistakes (swap, drop, add, change; letters by frequency) in held-out words of 4+ letters, share not accepted by the whole dictionary. `curve`: the same measure with 1/8, 1/4, 1/2, 3/4 and all of the training blocks. `forecastDouble`: straight-line fit of log(unknown share) against log(words) through the last three points, clamped to improve on the last point by at most the last observed step's rate.
Grades: `not-enough-text` below 5,000 running words; `strong` running ≥ 97 % and typos ≥ 90 %; `usable` running ≥ 90 % and typos ≥ 85 %; otherwise `draft`.
`readDictionaryPackage(files)` finds the dictionaries in loose `.aff` and `.dic` files, an `.oxt`, an `.xpi` or a `.zip`; `writeDictionaryPackage(package, dictionary, changed)` puts one back and keeps everything else (the signature of an `.xpi` goes, since it no longer holds). `languageOfDictionary(model, tag?)` → how to cut a text into the words this dictionary has.

`auditText(check, text, language)` → the same numbers for any checker on fresh text (used in repair mode and by `spellseed audit`).

## Project format (`core/project`, `spec/project-format.md`)
`projectToFiles(project, opts)` → `Map<path, string>`; `projectFromFiles(files)`; `packProject` / `unpackProject` do the same as one `.spellseed` zip.

    spellseed.json          language, info, clean, review, source list (no texts)
    words.tsv               decisions: word, verdict, nosuggest, fix, by, at, note
    counts.tsv              word, count (so the project works without its texts)
    patterns/<id>.json      name, example, ops
    patterns/<id>.tsv       members: word, verdict, except, via
    texts/<id>.txt          only for sources with shareText
    report.json             last report card

Sorted by code point, `\n` line ends, JSON with 2-space indent and fixed key order, so that git shows real changes only. TSV fields escape `\t`, `\n`, `\\`. Unknown JSON keys survive a load and save. Newer major versions are refused with a clear message.
`mergeProjects(a, b, base?)` → `{ project, conflicts }`. With a common ancestor it is a three-way merge. Without conflicts the order of a and b does not matter. A decision beats "later". yes against no is a conflict and is left as `later` with a note until someone settles it. While it is open, the answer of a third copy joins the side it agrees with and does not settle it.

## Example language (`core/example`)
`exampleProject()` returns a ready project in **Talori**, an invented language, clearly labelled as invented. `makeLanguage(seed)` gives text plus the full truth: lexicon, endings with vowel harmony, one prefix, planted mistakes (typos, look-alike letters, mixed apostrophes, a repeated page header, an English passage). About 9,000 running words over 6 sources, natural-looking sentences. Tests use the truth to check the learner exactly.

## Exporters
All take `{ project, compiled, report, date }` and return `{ name, mime, bytes }`.
`toHunspellZip`, `toOxt` (LibreOffice), `toXpi` (Firefox; needs a gecko id), `toHtmlChecker` (one offline file with text box, underlines, suggestions, right-to-left, light and dark, under 1 MB plus words), `toWordList`, `toKeymanTsv`, `toReportJson`, `allPackages`. Each archive holds the licence, sources with their credits, report card and a plain-language README that says DRAFT when it is one. Zip dates are fixed at 1980-01-01.

## Command line
    spellseed app [--port n] [--no-open]           the web app, served from this computer only (127.0.0.1)
    spellseed new <folder> --language <tag> [--name <own name>]
    spellseed add <folder> <files...> [--title] [--licence] [--permission] [--private]
    spellseed status <folder>
    spellseed words <folder> [--open|--yes|--no] [--export <table>] [--import <table>] [--accept <file>] [--reject <file>]
    spellseed teach <folder> [<base> <forms...>] [--accept-similar] [--also <words>] [--except <words>] [--forget]
    spellseed build <folder> [--out dir] [--format all|oxt|xpi|zip|html|txt|keyman]
    spellseed measure <folder>
    spellseed audit <aff> <dic> <texts...>         how well does an existing dictionary do on this text?
    spellseed lint <aff> <dic>
    spellseed copy <folder> <new> [--without-texts]
    spellseed merge [<base>] <ours> <theirs> [--out] [--path <file>]
    spellseed settle <folder> [<answers...>] [--all a|b|keep] [--by <name>]   what two merged copies disagree about
    spellseed example <folder>
Commands that change a project folder hold `.spellseed-lock` in it while they save, and save nothing when the project has changed since they read it (exit code 3). Every command takes `--json`. Exit codes: 0 fine, 1 problem found (lint errors, merge conflicts, grade below `--min-grade`), 2 wrong usage, 3 unexpected error. A folder and a `.spellseed` file both work wherever a project is expected.

## Web app
See `docs/DESIGN.md`.
