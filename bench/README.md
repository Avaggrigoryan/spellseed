# The benchmark

It answers one question: how good is a spell checker that Spellseed grows from a text, in real languages, on
text it has never seen? The answers are in [RESULTS.md](RESULTS.md). Every number there, and every number in the
README of this project, is written by a script in this folder. Nobody types one in.

    npm run bench                everything, some minutes
    npm run bench -- --quick     three languages, less than a minute, compared with the published numbers
    npm run bench -- --help      the other options

The first run downloads the texts, about 330 MB for everything, and keeps them in `bench/.cache`. After that no
network is needed. Behind a proxy, Node 22 has to be told to use it: set `NODE_USE_ENV_PROXY=1`.

A second run gives the same files, down to the byte: all chance comes from fixed seeds. Only
[SPEED.md](SPEED.md) changes, because it tells how long things took.

## How it was done

The languages, the settings and this page came first, then the first look at the test texts. While the benchmark was
being written, everything was tried on the *development parts* of the texts (`--on dev`), which are not used for the
results. The only exception is part 7 of the results, which is about choosing settings and says so.

**Texts.** The [Universal Dependencies](https://universaldependencies.org) treebanks are texts that linguists have taken
apart, sentence by sentence. We use none of the grammar, only the sentences as they were written. The makers of each
treebank decided long ago which sentences are for training and which for testing, and we keep to that: dictionaries grow
from the training part and are tried on the test part. The mistakes, names and foreign words in the test part stay where
they are, as in life.

**Languages.** 19 languages of 9 families in 6 scripts. A language could take part when its treebank has a training
part of about 5,000 words or more and a test part, both with the plain sentences. Among those we took small languages
first, then languages that build words in as many different ways as possible, and on purpose some that are hard for a
program like this: Tamil, Turkish, Hungarian, Finnish, Georgian and Basque put many endings on a word. English, German,
French and Spanish are only there to show what well-kept dictionaries reach. All languages we tried are in the results.
Yoruba was on the list and had to be left out, because its treebank has only a test part.

**Dictionaries.** Where a free Hunspell dictionary exists, it is tried on the same test text, and it plays the person who
answers questions. It runs in real Hunspell. Five languages have none that we could use: Finnish, Maltese, Northern
Sami, Uyghur and Wolof.

### What is compared

| Part | What | Settings |
| ---- | ---- | -------- |
| 1 | The automatic rule with nobody checking anything, against accepting every word of the text | Samples of 1,000, 3,000, 10,000, 30,000 and 100,000 words, five each (seeds 1 to 5), made of passages of about 500 words from all over the training part; and the whole training part |
| 2 | How many planted mistakes get in | 1 mistake per 100 words, one letter off, in words of 4 letters or more. 80 % slips, 20 % habits: a word that occurs 8 times or more is written wrongly in a quarter of the places. A mistake is never a word that the text has |
| 3 | What answers add | The existing dictionary answers the first 0, 100, 500 and 2,000 questions of the list "most useful first" |
| 4 | What taught endings add | After 500 answers, 3 nouns and 2 verbs with at most 8, or at most 2, of their most frequent forms. 12 rows at a time are checked, at most 36 for each word. When the program offers to accept the rest together, that is done |
| 5 | The report card against the truth | Once with everything in one text, once with every document as a text of its own; after 0 and after 500 answers |
| 6 | Existing dictionaries on the same test text | |
| 7 | Other settings of the automatic rule | Seen at least 2, 3, 4 or 5 times; suspicion at most 0.1, 0.25, 0.4 or 1; 1 and 3 planted mistakes per 100 words; tried on the development parts |

Every other setting is what somebody gets who opens the program for the first time.

**Ranges.** For a share of known words, the test text is cut into passages of ten sentences, and 1,000 new test texts are put
together by drawing from them. The range holds the middle 95 % of what comes out. For the gain from answers or endings,
both dictionaries are tried on the same drawn texts, so that only the difference counts.

**The words that are taught** are in [taught.json](taught.json), chosen by the rule in
[src/choose-taught.ts](src/choose-taught.ts) from the training part, not by hand.

**What the benchmark has changed.** On the training parts, the forecast for twice as much text turned out too low in all
languages, and its formula was changed before the test parts were opened. Nothing else in the program was fitted to these texts.
After the first run on the test parts, some sentences in the results were written more clearly. No text, setting or way of
counting was changed.

**Two checks on ourselves.** Known words are counted twice, by the program and by the benchmark, and the run stops when the two
differ. And the grown dictionaries are tried in real Hunspell as well as in our own checker.

## What these numbers cannot show

- **The dictionary is not a person.** It says yes to words a speaker would find odd, and no to good words it was never told
  about. It does not get tired, does not hesitate, and knows nothing about the dialect of a village. How long people take
  and how sure they are has to be found out with people.
- **The unseen text resembles the text the dictionary grew from.** Both parts of a treebank usually come from the same
  newspaper or the same books. Expect less with text from elsewhere.
- **The test texts are small**, 1,000 to 48,000 words. The ranges say how much that matters.
- **Planted mistakes are made up**: one wrong letter, with every letter as likely as it is frequent. People also write what
  they hear, and machines that read old books make their own mistakes.
- **These are not the languages Spellseed was made for.** A language with a treebank already has linguists and
  usually a newspaper. We know of no better text that everybody can download and that somebody else has divided into parts.

## The tests of the benchmark

    npx vitest run bench/test

They need no network. They check the counting, the planted mistakes and the simulated people, and that the page and the
figure belong to `results.json`.

## Adding a language

1. Add it to [languages.json](languages.json): the repository, the commit (not a branch), the path, the size and the
   SHA-256 of every file, and the licence. A download that is one byte different stops the run.
2. `node bench/src/choose-taught.ts` chooses the words for part 4, when there is a dictionary.
3. `npm run bench -- --only xx --on dev` until it works.
4. `npm run bench`, and commit what it writes, whatever it says.

When a sentence in the results is no longer true because the numbers have changed, the run stops and shows the sentence. It
has to be rewritten in [src/report.ts](src/report.ts).

## Licences

The code here has the licence of the project. The texts and dictionaries do not: each has its own, listed at the end of
[RESULTS.md](RESULTS.md). Several treebanks may not be used commercially. That is why they are downloaded and never
copied into this repository, and why it holds only numbers about them, and in `taught.json` some single words.
