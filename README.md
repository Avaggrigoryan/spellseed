# Spellseed

**Your language is not a spelling mistake.**

If you write in a language that has no spell checker, the computer puts a red line under every word. Spellseed helps the
speakers of such a language to grow a spell checker of their own, from texts they already have. You need to know the
language. You do not need to know programming.

![The app asks about the word "doant" from a text: would you write it this way? It offers Yes, No, Later and "It should be donat", and gives its reasons. Beside it is a page of the text, with a red line under the words that are not known yet.](docs/images/words.webp)

The language in the picture is Talori. It is invented, so that you can try everything without texts of your own.

## What it does

1. **You put in texts.** Stories, school books, minutes, songs. Spellseed makes a list of the words.
2. **You check the odd words.** Words that occur often are accepted together. The others you see in their sentence, and
   you say yes or no.
3. **You teach it endings.** You write the forms of one word, and it finds others that behave the same way.
4. **You see how good it is.** It tests itself on parts of your text that it has not seen, and says so when it is still
   a draft.
5. **You take it home.** As a file for LibreOffice, for Firefox and Thunderbird, for other programs that use Hunspell,
   or as one page that checks spelling in a browser.

Everything happens on your own device. There is no account, and your texts are sent nowhere.

**[The guide](docs/GUIDE.md)** leads you through all of it, from collecting texts to looking after a dictionary for
years.

## Start it

**In the browser.** If this project has a website, its address stands at the top of the repository page, beside the
description. There is nothing to install. After the first visit it also works without the internet. The app needs
Firefox 125, Chrome or Edge 109, Safari 16.4, or anything newer.

**On Windows.** Get the file that ends in `windows-x64.zip` from the [releases page](../../releases) of this repository,
unpack it, and double-click `spellseed.exe`. Windows may say that it does not know this program, because it is not
signed.

**On Linux.** Get the file that ends in `linux-x64.tar.gz` from the same page. Then, in a terminal:

```
tar -xzf spellseed-1.0.0-linux-x64.tar.gz
cd spellseed-1.0.0-linux-x64
./spellseed app
```

**With Node.js 22 or newer.** This works once the package is on npm. Please look first whether the page of the package
`spellseed` there names this repository, so that you do not start a program by somebody else:

```
npx spellseed app
```

**From the source code.** Download this repository, and in its folder:

```
npm ci
npm run build
node apps/cli/dist/spellseed.js app
```

No release there yet? Then nothing has been published so far, and the source code is the way to go.

The same program also works entirely in the terminal, for teams that use git and for automatic checks. That is described
in [Spellseed on the command line](docs/CLI.md).

## What it cannot do

- **Languages written without spaces**, such as Thai, Khmer or Chinese. Spellseed finds words by the spaces between
  them.
- **Long words put together on the spot.** Each one has to be in the list, so fewer of them will be known.
- **Words that change on the inside.** It learns beginnings and endings. Forms like *sing* and *sang* are two separate
  words.
- **Decide how your language is written.** A dictionary fixes one way of writing. Which one, only its speakers can say.
- **Check grammar.** It looks at single words and not at sentences.
- **Tell a rare word from a mistake.** It can only point at a word. People decide.

## How good are the results?

<!-- Every number in this part is checked against bench/RESULTS.md by packages/core/test/docs. Copy, never round. -->
<!-- benchmark -->

We tried it on 19 languages. A dictionary was grown from one text and then tried on another that it had never seen.
"Known" means: not underlined. The last three columns say how many of 100 words were known.

| Language | Words of text | Known, nobody checked anything | Known after 2,000 answers | The dictionary people already use |
| --- | ---: | ---: | ---: | ---: |
| Hindi (the best) | 259,718 | 92.0 | 93.2 | 97.4 |
| Faroese | 18,619 | 75.2 | 81.7 (1,336 answers, then nothing was left to ask) | 91.5 |
| Wolof | 19,897 | 75.3 | – | none |
| Welsh | 23,984 | 74.2 | 81.5 | 97.8 |
| Basque (the middle one) | 60,203 | 67.9 | 72.1 | 95.8 |
| Georgian | 30,499 | 47.8 | 54.6 | 92.3 |
| Tamil (the worst) | 5,013 | 31.1 | 43.4 | 71.2 |

What we would want to know in your place:

- **It did not catch up with an existing dictionary in any language.** If your language has a good one, use that, and
  help the people who look after it. ([Part 3](bench/RESULTS.md#3-what-does-checking-words-add))
- **Most of what came out is a draft.** We call a dictionary usable from 90 of 100 words. Without checking, only Hindi
  got there. ([Part 1](bench/RESULTS.md#1-how-much-of-an-unseen-text-does-a-new-dictionary-know) has all languages,
  [part 6](bench/RESULTS.md#6-how-do-existing-dictionaries-do-on-the-same-texts) the limits)
- **Text helps most.** From 3,000 to 30,000 words of text, the share of known words grew by 25.8 of 100 on average.
  ([Part 1](bench/RESULTS.md#1-how-much-of-an-unseen-text-does-a-new-dictionary-know))
- **Answers help slowly.** 100 answers added 0.4 of 100 words on average, 500 added 1.7, and 2,000 added 4.6. In this
  test an existing dictionary gave the answers, not a person.
  ([Part 3](bench/RESULTS.md#3-what-does-checking-words-add))
- **Endings add little on a single text.** Teaching up to 8 forms of each word added 0.9 of 100 words. The same number
  of answers about single words added 0.8, and in 5 of 13 languages teaching was clearly worse than that. With at most 2
  forms it was 0.9 against 0.3. ([Part 4](bench/RESULTS.md#4-what-does-teaching-endings-add))
- **Few single slips get in, but habits do.** Of 10,297 slips that we planted, 16 were accepted. Of 149 mistakes that
  were made again and again, 108 were. Only a person can catch those.
  ([Part 2](bench/RESULTS.md#2-how-many-mistakes-get-into-the-dictionary))
- **The report card can be wrong.** It was 2.4 of 100 away from the truth on average. The furthest off was Faroese: it
  said 85.7, and the truth was 75.2. ([Part 5](bench/RESULTS.md#5-is-the-report-card-right))

<!-- /benchmark -->

These are not the languages Spellseed was made for: they already have linguists and collected texts.
[How it was measured](bench/README.md) also says what the numbers cannot show. Anybody can run it again.

## What nobody has tried yet

- **No real speaker has used it for a real project.** All we know comes from tests, from the benchmark, and from an
  invented language. If you are the first, please [tell us](../../issues) what went wrong.
- **No LibreOffice on Windows or on a Mac.** The program for Windows and a part of the app, in Chromium, are tested on the
  Windows servers of GitHub, but nobody has installed a finished dictionary there. There is no ready program for the Mac.
- **No Linux or Windows computer with an ARM processor.** We have built programs for them and not started them yet.
- **Firefox add-ons.** Mozilla has to sign an add-on before Firefox takes it for good. We have not sent one in yet.
- **No Safari and no real phone.** The automatic tests of the app run in Chromium, in Firefox, and in WebKit, which Safari
  is made from.
- **The translations of the app.** Spanish, French, Portuguese, Russian, Armenian and Arabic are drafts that no native speaker has read.
  [Help is welcome](docs/TRANSLATING.md).

The extension for LibreOffice was tried with version 24.2 on Linux.

## Who did it before

Others have worked on parts of this for a long time, and some of their tools may suit you better.

- [GiellaLT and Divvun](https://giellalt.github.io) describe the whole grammar of Sámi and many other languages. That is
  the way to go when a language has many long word forms and somebody can describe them.
- [Hunspell](https://github.com/hunspell/hunspell) is the spell checker that reads our dictionaries. Its tools `munch`
  and `affixcompress` shorten a word list by finding endings.
- [SpellIt](https://github.com/Hun-Spell-It/SpellIt),
  [hunspell-builder](https://github.com/essential-data/hunspell-builder) and
  [wordxtr](https://github.com/pnemade/wordxtr) make Hunspell dictionaries from tables of forms, lists or texts.
- [Lexedit](https://github.com/joemaza/Lexedit), [HunLinter](https://github.com/mtrevisan/HunLinter) and
  [HunspellXML](https://github.com/TrnsltLife/HunspellXML) are for people who look after Hunspell files.
- [oxttools](https://github.com/silnrsi/oxttools) turns a word list into an extension for LibreOffice.
- [Linguistica](https://linguistica-uchicago.github.io/lxa5/) learns from plain text how words are built.
- [Keyman](https://keyman.com) has keyboards for more than a thousand languages.

## Take part

[Contributing](CONTRIBUTING.md) · [Translating the app](docs/TRANSLATING.md) · [How we treat each other](CODE_OF_CONDUCT.md) ·
[Who decides](GOVERNANCE.md) · [Reporting a security problem](SECURITY.md) · [What has changed](CHANGELOG.md)

For developers: [architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN.md), [the web app](docs/WEB.md),
[the project format](spec/project-format.md).

## Licence

Spellseed is free and open source under the [Apache License 2.0](LICENSE). It contains work by others under their own
licences, among them Hunspell and the typeface Andika; they are listed in the app under "Licence and credits". The
project format may be used by any program.

**The dictionaries you make are yours.** You choose their licence. If your texts came with conditions, choose one that
fits them.
