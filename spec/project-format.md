# The Spellseed project format, version 1.0

A Spellseed project holds everything that is needed to make a spell checker for one language: how the language is written, which words people have accepted, how words change their form, and, where the owners allow it, the texts all of this was learned from.

It is a folder of small text files. People can read them, spreadsheets can open them, and git can show and merge their changes. The same folder as one zip file has the extension `.spellseed`.

This text is licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/). The schemas and examples beside it may be used under CC0 1.0. Any program may read and write this format.

*Must*, *should* and *may* are used as in RFC 2119. A *reader* is a program that opens a project, a *writer* one that saves it.

## 1. The folder

| File | Holds | Needed |
|---|---|---|
| `spellseed.json` | language, description, settings, list of sources | yes |
| `words.tsv` | what people decided about words | no |
| `counts.tsv` | how often each word occurs, when not all texts are included | no |
| `patterns/<id>.json` | one rule for making word forms | no |
| `patterns/<id>.tsv` | the words that follow this rule | no |
| `texts/<id>.txt` | the text of one source | no |
| `differences.json` | what people disagreed about when copies were merged | no |
| `report.json` | the last [report card](report-card.md) | no |

A missing file means that there is nothing of that kind. Readers must ignore files that are not in this table and must not delete them. `<id>` is described in section 7.

A complete small project is in [`examples/talori-mini`](examples/talori-mini). [`examples/talori-mini-private`](examples/talori-mini-private) is the same one when one of its texts must not be passed on.

## 2. Rules for all files

* UTF-8 without a byte order mark. Readers must accept a byte order mark and should accept CRLF line ends. Writers use `\n`, also after the last line of `.json` and `.tsv` files.
* Words are in Unicode Normalization Form C. Readers normalise words that are not.
* **The same project must always give the same bytes.** Lists without an order of their own are sorted by Unicode code point, which is not the same as sorting by UTF-16 code unit. Nothing in the files depends on the clock, the computer or the language of the system.
* JSON is written with two spaces of indentation and with the keys in the order of the tables below.
* A reader must keep JSON keys and table columns it does not know, and write them again, after the known ones and sorted. This lets a newer program and an older one work on the same project. The key `__proto__` is dropped.

### Tables

`.tsv` files have one record per line and tabs between the values. The first line names the columns. Readers go by these names, not by position. The columns named as needed below must be there; others may be missing.

| Written | Means |
|---|---|
| `\\` | a backslash |
| `\t` `\n` `\r` | tab, line feed, carriage return |
| `\` before any other character | that character |

A value that begins with `"`, `=`, `+`, `-` or `@` is written with a backslash in front. Without it, spreadsheets would run the value as a formula, or lose the lines after a quotation mark. The backslash is not part of the value.

Empty values at the end of a line may be left out, and writers leave them out. Empty lines are ignored. A line with more values than there are columns is an error.

If a file contains lines beginning with git's conflict markers (`<<<<<<<` or `>>>>>>>`), readers must stop and say so.

## 3. `spellseed.json`

Schema: [`spellseed.schema.json`](spellseed.schema.json).

| Key | Type | Meaning |
|---|---|---|
| `format` | text | always `"spellseed-project"` |
| `version` | text | version of this format, `"1.0"` |
| `language` | object | see below |
| `info` | object | about the dictionary |
| `clean` | object | how texts are cleaned before words are counted |
| `review` | object | which words are accepted without asking |
| `sources` | list | the texts, in the order people gave them |

A reader must refuse a project whose major version (the number before the dot) is higher than it knows, and tell the person to update. It must accept a higher minor version, and must write that version again when it saves.

The keys `decisions`, `patterns`, `sharedCounts`, `differences`, `differencesMore` and `report` are reserved at this level and must not be used by extensions.

### `language`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `tag` | text | needed | BCP 47 tag, such as `cy`, `sme`, `az-Arab`, `qaa-x-talori` |
| `name` | text | needed | the language's name for itself |
| `englishName` | text | absent | its name in English |
| `direction` | `"ltr"` or `"rtl"` | `"ltr"` | direction of writing |
| `wordChars` | text | `"'-"` | characters besides letters and marks that may stand **inside** a word |
| `edgeChars` | text | `""` | those of `wordChars` that may also stand at the start or end of a word |
| `ignoreChars` | text | `""` | marks that occur in texts but do not belong to the spelling, such as Arabic vowel signs |
| `apostrophe` | text or `null` | `"'"` | all characters that look like an apostrophe become this one; `null` leaves them alone |
| `casing` | `"default"`, `"turkic"`, `"none"` | `"default"` | `turkic` pairs i with İ and ı with I; `none` is for scripts without capitals |
| `splitAtHyphen` | true or false | `true` | accept *foo-bar* when *foo* and *bar* are both in the dictionary |
| `knownLetters` | list of texts | absent | letters that somebody confirmed although they are rare or from another script, so that a program need not ask about them again. Each with its accents, sorted. Changes nothing about which words are accepted |

### `info`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `title` | text | `""` | name of the dictionary |
| `description` | text | `""` | |
| `authors` | list of texts | `[]` | in the order they want to be named |
| `licence` | text | `""` | SPDX identifier or free text. It is about the dictionary, not about the texts. Empty means that nothing has been chosen; a writer must not choose for people |
| `homepage` | text | absent | |
| `version` | text | `"0.1.0"` | version of the dictionary, numbers with dots |
| `addonId` | text | absent | permanent id of the Firefox add-on, if its publisher chose one. Updates find the add-on by it |

### `clean`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `dedupeLines` | true or false | `true` | count a line that is repeated many times only once |
| `fixMixedScripts` | true or false | `true` | inside a word that mixes scripts, change look-alike letters to the word's main script |
| `replacements` | list of `{ "from", "to" }` | `[]` | replaced in the text, in this order, before it is split into words |
| `excludedLines` | list of texts | `[]` | lines that do not count, as `<source id>:<line number>`, counted from 1. Sorted by source, then by number |

### `review`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `autoAccept` | true or false | `true` | accept common words that nothing speaks against without asking |
| `autoMinCount` | whole number, 1 or more | `3` | how often such a word has to occur |
| `autoMaxSuspicion` | number, 0 to 1 | `0.25` | how suspicious it may be at most. How suspicion is worked out is left to the program |
| `includeOpen` | true or false | `false` | also put words that nobody has decided about into the dictionary |

### `sources`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `id` | text | needed | unique in the project, see section 7 |
| `title` | text | the id | |
| `author` | text | absent | |
| `licence` | text | absent | licence of this text |
| `permission` | text | absent | who gave permission, or what the community asks of people who use this material. For those who work on the project: it does not go into the dictionaries |
| `shareText` | true or false | `true` | `false`: the text must not be saved with the project |
| `sha256` | text | `""` | SHA-256 of the text as it was brought in, in UTF-8, as 64 hexadecimal digits |
| `words` | whole number | `0` | running words in the text |

## 4. `words.tsv`

One line for every word that somebody decided about, sorted by `word`. Words that are only accepted by the automatic rule are not listed.

| Column | Needed | Meaning |
|---|---|---|
| `word` | yes | in the spelling that goes into the dictionary |
| `verdict` | yes | `yes`: accept. `no`: do not accept. `later`: somebody looked at it and left it open |
| `nosuggest` | | `1`: accept the word but never suggest it |
| `fix` | | with `no`: the right spelling |
| `by` | | who decided. Only written when people switch this on |
| `at` | | when, `YYYY-MM-DD` |
| `note` | | free text |

The same word can have another line for other capitals: *lagos* with `no` beside *Lagos* with `yes` says that the name is right only with its capital. How a word is counted that the texts have in several ways is left to the program.

A decision always outweighs the automatic rule. A word that stands on two lines, as can happen after a merge by lines, is treated as two opinions and settled as in section 9.

## 5. `counts.tsv`

Columns `word` and `count`, both needed, sorted by `word`; `count` is a whole number above 0.

The counts are those of the **whole** project, including the texts that are in the folder. Writers include this file only when at least one text is missing from the folder. A reader that has all texts counts for itself and ignores it.

Each word stands here once, whatever capitals the texts have it in: as *Lagos* when `words.tsv` says `yes` to that spelling and most of its places in the texts are written so. Otherwise it is in small letters as soon as the texts have it like that once, and with the capitals of the texts if they never do.

> **Privacy.** A text with `"shareText": false` is not saved, but the words that occur in it still are, here and in `words.tsv`. Names of people may be among them. Programs should tell this to people before they pass a project on.

## 6. Patterns

A pattern says how the forms of a word are made: for *llyfr*, add *au*. `patterns/<id>.json` (schema: [`pattern.schema.json`](pattern.schema.json)):

| Key | Type | Default | Meaning |
|---|---|---|---|
| `name` | text | the id | |
| `example` | `{ "base", "forms" }` | `{ "base": needed, "forms": [] }` | the word it was learned from |
| `ops` | list | `[]` | one entry for every form |
| `enabled` | true or false | `true` | `false`: kept, but without effect |

Every entry of `ops` has `pre` (what happens at the start of the word), `suf` (at the end) and, if wanted, a `label`. `pre` and `suf` are `{ "strip", "add" }`: take `strip` off that end, then put `add` there. An edit that does nothing is left out.

A word has a form only if `strip` stands at that end of it, if at least one character of the word remains, and if no letter is separated from its accents.

Forms in `example.forms` that share too little with `base` to make a rule are *irregular* (*go*, *went*). They have no entry in `ops` and belong in the dictionary as words of their own, as long as the pattern is enabled. A form is irregular when the longest run of letters it shares with the base is shorter than half of the base, or shorter than two letters (one, if the base has at most two), or when what is added contains nothing but the whole base again (*orang-orang*). A letter counts together with its accents.

`patterns/<id>.tsv` lists the words, sorted by `word`:

| Column | Needed | Meaning |
|---|---|---|
| `word` | yes | the base word |
| `verdict` | yes | `yes`: its forms belong in the dictionary. `no`: somebody checked, and they do not |
| `except` | | forms that are wrong for this word: positions in `ops`, **counted from 0**, with commas between them |
| `via` | | `bulk`: accepted together with other words, not one by one |

A form with `verdict` `yes` is accepted even if it occurs in no text, unless `words.tsv` refuses it. A word that `words.tsv` refuses can still have forms that are accepted. The order of `ops` has a meaning, because `except` points into it. The order of the patterns has none.

## 7. Ids and file names

An id is any text that is not empty. Its file name is made from its UTF-8 bytes: `a`–`z`, `0`–`9`, `_` and `-` stay, every other byte becomes `%` and two capital hexadecimal digits. Capitals are encoded too, because `A` and `a` are the same file on Windows and macOS. If the result is a name that Windows keeps for devices (`con`, `prn`, `aux`, `nul`, `com0`–`com9`, `lpt0`–`lpt9`), its first character is encoded as well. The result must not be longer than 200 characters.

| Id | File name |
|---|---|
| `story-1` | `story-1.txt` |
| `Märchen` | `%4D%C3%A4rchen.txt` |
| `../x` | `%2E%2E%2Fx.txt` |
| `con` | `%63on.txt` |

File names are only made from ids and compared with them. A reader must never use a name from a project as a path on the disk without this step.

## 8. The `.spellseed` file

A zip file of the folder, with `spellseed.json` at the top. Entries are sorted by name and dated 1980-01-01 00:00, names are marked as UTF-8, and there are no entries for folders. The media type is `application/zip`.

Readers must also accept a zip file in which everything lies one folder deeper, because this is what people get when they zip a folder by hand or download one from a git host.

A zip file from somebody else can be made to do harm. Readers must refuse names that are absolute, contain `..` or a drive letter, and must limit the number of entries, the size of each file and of all files together, and how much an entry may grow. Spellseed allows 20,000 entries, 128 MB per file, 512 MB together, and 200 times the packed size for files over 1 MB.

## 9. Merging

Two copies of a project (A and B) can be merged, best together with the last version that both have in common (the base). Without conflicts, it makes no difference which copy is called A.

* What only one side changed is taken from that side. Without a base, everything that differs counts as changed by both.
* **Decisions.** A verdict of `yes` or `no` outweighs `later`. If one side says `yes` and the other `no`, that is a conflict: the word becomes `later`, with a note, until somebody settles it.
* **Patterns** are matched by id. Their words are merged like decisions; a word that one side confirmed and the other refused is a conflict and leaves the pattern. Forms are matched by what they do, not by position, and `except` is adjusted.
* **Sources** are matched by id. If the two sides have different texts under one id, both are kept, one of them under a new id, and the conflict is reported.
* **Settings** that both sides changed in different ways are a conflict. One of the two is kept, chosen by its content and not by the side it came from.
* Projects in different languages are not merged.
* Every conflict is written down in `differences.json`, see below.

In git, `words.tsv` and `patterns/*.tsv` can be merged by lines. This line in `.gitattributes` keeps the lines of both sides, and readers settle words that then appear twice:

    *.tsv merge=union

### `differences.json`

Schema: [`differences.schema.json`](differences.schema.json). An object with the key `differences`: a list with one entry for every question on which merged copies disagreed, so that people can settle it later, on another computer too.

| Key | Type | Meaning |
|---|---|---|
| `kind` | `"word"`, `"member"`, `"setting"`, `"source"` | what the question is about |
| `word` | text | the word, for `word` and `member` |
| `pattern` | text | id of the pattern, for `member` |
| `path` | text | the setting, for `setting`: `info.title`, `patterns/plural.name` |
| `id`, `renamed` | text | the two ids that the two texts have now, for `source` |
| `sides` | list of two | the two answers, for all kinds but `source`. Sorted by their content, not by who merged |
| `settled` | `true` | absent as long as nobody has settled it |

A side is `{ "from", "answer" }`. `from` is the name of the file this answer was merged from; it is absent for the project it was merged into. The `answer` for a `word` has the columns of `words.tsv`, with `noSuggest` as `true`. For a `member` it is `{ "verdict", "forms" }` with the forms that were accepted, spelled out, because positions in `ops` can change. For a `setting` it is the value, and is absent if there was none.

The entries have no effect on the dictionary. A difference is *open* as long as it is not `settled` and the project still has what the merge left: the word undecided (or without a correction, when only the corrections differed), the word absent from the pattern, the setting as it was chosen, or both texts present. Whoever decides about the word in any way has settled it.

While a difference is open, a third copy cannot settle it. Its answer joins the side that says the same, and `from` then names all the files, separated by commas. For a `word`, `no` and `no` with a correction are one side, and the correction is kept.

Settled entries are kept. When the same copy is merged again and brings one of the two answers again, the settled answer stays and nobody is asked twice. If a copy brings an answer to a settled question that is neither of the two, it is a new conflict and replaces the entry. Entries are sorted by kind and place.

A program that does not know this file loses nothing but this memory: the merged project itself is complete without it.

## 10. Changes to this format

New keys and columns that an older program may ignore raise the minor version. Everything else raises the major version.
