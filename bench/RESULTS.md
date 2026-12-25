# What was measured

Written by `npm run bench`. How the numbers are made, and what they cannot show, is in [README.md](README.md).
All of them, with more digits, are in [results.json](results.json).

1. A dictionary grown from a text alone, with nobody checking a single word, knew between 31.1 of 100 words
   (Tamil, grown from 5,013 words) and 92.0 (Hindi, from 259,718) in a text it had never
   seen, and 67.9 in the middle one of the 19 languages.
2. Accepting every word of the text instead would have known 11.4 more of 100 words, but all mistakes come with them:
   of 10,297 slips of the pen that we planted in the texts it took in every one, the careful rule 16.
3. Checking helps slowly: up to 2,000 answers, given here by an existing dictionary in place of a person, added 4.6
   of 100 words on average, and in no language did the grown dictionary catch up with the existing one.

**Known** means that the spell checker does not underline the word. Shares are given **of 100 words**, counting every
word as often as it is written. Names, foreign words and real mistakes in the unseen texts count as words like
all others, so nobody should expect 100. The range behind a number, "76.3 (74.9 to 77.6)", says how far it could
have come out otherwise with another text of the same kind (95 % interval).

## 1. How much of an unseen text does a new dictionary know?

![The share of known words in unseen text grows with the amount of text the dictionary was grown from, in every language. The numbers are in the second table.](known-share.svg)

*Automatic rule*: the text goes in, nobody checks anything, and words seen three times or more and not odd in any way are accepted. This is what
anybody gets who only opens a text in Spellseed. *Every word accepted*: the simplest thing one could do instead.

| Language      | Words of text | Different words | Known: automatic rule | Known: every word accepted |
| ------------- | ------------: | --------------: | --------------------: | -------------------------: |
| Arabic        |       169,299 |          30,193 |   78.5 (77.0 to 80.2) |        87.9 (86.9 to 89.0) |
| Armenian      |        64,611 |          18,611 |   61.3 (58.8 to 63.4) |        73.9 (71.5 to 76.0) |
| Basque        |        60,203 |          16,982 |   67.9 (67.1 to 68.6) |        81.8 (81.2 to 82.5) |
| Estonian      |       281,938 |          65,268 |   72.0 (71.1 to 72.8) |        81.2 (80.4 to 81.9) |
| Faroese       |        18,619 |           2,103 |   75.2 (74.0 to 76.3) |        82.5 (81.4 to 83.5) |
| Finnish       |       135,490 |          44,647 |   62.2 (61.0 to 63.6) |        74.4 (73.2 to 75.6) |
| Georgian      |        30,499 |          11,612 |   47.8 (45.7 to 49.8) |        63.9 (61.6 to 66.0) |
| Hindi         |       259,718 |          15,987 |   92.0 (91.4 to 92.6) |        95.5 (95.0 to 95.9) |
| Hungarian     |        17,049 |           7,327 |   47.0 (45.7 to 48.2) |        59.0 (57.3 to 60.4) |
| Icelandic     |        56,224 |           8,376 |   80.4 (77.9 to 82.6) |        88.4 (86.4 to 90.2) |
| Indonesian    |        79,031 |          16,674 |   76.1 (74.9 to 77.1) |        85.3 (84.3 to 86.3) |
| Irish         |        85,343 |          12,391 |   79.6 (78.4 to 80.8) |        86.7 (85.7 to 87.6) |
| Maltese       |        16,888 |           5,822 |   54.6 (53.2 to 55.7) |        68.1 (66.8 to 69.2) |
| Northern Sami |        14,014 |           5,113 |   52.8 (51.4 to 54.2) |        66.8 (65.3 to 68.4) |
| Tamil         |         5,013 |           2,625 |   31.1 (27.4 to 34.0) |        48.4 (43.2 to 52.8) |
| Turkish       |        29,823 |          12,694 |   48.1 (46.3 to 49.9) |        63.7 (62.1 to 65.3) |
| Uyghur        |        15,607 |           6,928 |   46.0 (44.4 to 47.7) |        62.0 (60.5 to 63.4) |
| Welsh         |        23,984 |           5,277 |   74.2 (73.3 to 75.1) |        85.4 (84.4 to 86.2) |
| Wolof         |        19,897 |           3,465 |   75.3 (74.2 to 76.6) |        83.4 (82.2 to 84.7) |

More text helped in every language and at every step. From 3,000 to 30,000 words of text the automatic rule gained
25.8 of 100 on average. Known words of 100 by amount of text, automatic rule (the average of five samples of the text):

| Language      | 1,000 | 3,000 | 10,000 | 30,000 | 100,000 | The whole text |
| ------------- | ----: | ----: | -----: | -----: | ------: | -------------: |
| Arabic        |  16.6 |  25.6 |   40.5 |   56.9 |    72.9 |           78.5 |
| Armenian      |  16.0 |  24.3 |   36.1 |   50.8 |       – |           61.3 |
| Basque        |  19.3 |  29.8 |   44.2 |   58.8 |       – |           67.9 |
| Estonian      |  16.0 |  25.6 |   37.5 |   48.4 |    61.3 |           72.0 |
| Faroese       |  47.9 |  59.9 |   70.3 |      – |       – |           75.2 |
| Finnish       |  14.7 |  23.1 |   33.8 |   45.2 |    59.1 |           62.2 |
| Georgian      |  10.4 |  19.4 |   33.0 |      – |       – |           47.8 |
| Hindi         |  38.5 |  50.6 |   65.2 |   77.6 |    87.2 |           92.0 |
| Hungarian     |  22.9 |  30.4 |   41.3 |      – |       – |           47.0 |
| Icelandic     |  41.1 |  52.3 |   65.1 |   75.4 |       – |           80.4 |
| Indonesian    |  25.0 |  37.2 |   53.2 |   66.2 |       – |           76.1 |
| Irish         |  39.9 |  49.8 |   61.6 |   71.3 |       – |           79.6 |
| Maltese       |  24.9 |  36.6 |   48.3 |      – |       – |           54.6 |
| Northern Sami |  23.0 |  34.8 |   48.4 |      – |       – |           52.8 |
| Tamil         |   9.1 |  23.5 |      – |      – |       – |           31.1 |
| Turkish       |  14.3 |  23.0 |   34.4 |      – |       – |           48.1 |
| Uyghur        |  12.3 |  23.5 |   40.0 |      – |       – |           46.0 |
| Welsh         |  34.5 |  48.0 |   63.6 |      – |       – |           74.2 |
| Wolof         |  41.4 |  54.6 |   68.5 |      – |       – |           75.3 |

Languages that build long words from many endings need far more text than others: compare languages in the same
column, not in the last one, because the texts differ in length.

## 2. How many mistakes get into the dictionary?

We planted wrong spellings in the texts, one letter off, 1 in every 100 words. Four of five are *slips*: a word that
goes wrong once. The others are *habits*: a frequent word that is written wrongly in a quarter of all places.

| Language      | Slips planted | let in by the rule | by accepting every word | Habits planted | let in by the rule | by accepting every word |
| ------------- | ------------: | -----------------: | ----------------------: | -------------: | -----------------: | ----------------------: |
| Arabic        |         1,337 |                  0 |                   1,337 |             14 |                 11 |                      14 |
| Armenian      |           502 |                  0 |                     502 |              8 |                  4 |                       8 |
| Basque        |           418 |                  0 |                     418 |              6 |                  4 |                       6 |
| Estonian      |         2,158 |                  2 |                   2,158 |             20 |                 15 |                      20 |
| Faroese       |            84 |                  0 |                      84 |              1 |                  1 |                       1 |
| Finnish       |         1,043 |                  0 |                   1,043 |             12 |                  9 |                      12 |
| Georgian      |           243 |                  0 |                     243 |             12 |                  8 |                      12 |
| Hindi         |         1,918 |                 12 |                   1,918 |             20 |                 18 |                      20 |
| Hungarian     |           135 |                  0 |                     135 |              7 |                  4 |                       7 |
| Icelandic     |           314 |                  0 |                     314 |              2 |                  2 |                       2 |
| Indonesian    |           538 |                  1 |                     538 |              3 |                  3 |                       3 |
| Irish         |           636 |                  1 |                     636 |              8 |                  7 |                       8 |
| Maltese       |           130 |                  0 |                     130 |              3 |                  1 |                       3 |
| Northern Sami |           112 |                  0 |                     112 |              2 |                  1 |                       2 |
| Tamil         |            32 |                  0 |                      32 |              4 |                  2 |                       4 |
| Turkish       |           237 |                  0 |                     237 |              6 |                  4 |                       6 |
| Uyghur        |           119 |                  0 |                     119 |              9 |                  4 |                       9 |
| Welsh         |           188 |                  0 |                     188 |              7 |                  6 |                       7 |
| Wolof         |           153 |                  0 |                     153 |              5 |                  4 |                       5 |
| **All**       |    **10,297** |             **16** |              **10,297** |        **149** |            **108** |                 **149** |

No rule that trusts repetition can catch a habit, and this one lets most of them in. Only a person can tell. That is why
the program asks about words that look like a more frequent one, and why reading through the list matters.

In some of the texts linguists have marked the mistakes that the writers really made. Of the different words that are
always marked as mistakes, these got in:

| Language   | Marked words | Automatic rule | Every word accepted |
| ---------- | -----------: | -------------: | ------------------: |
| Finnish    |          209 |              0 |                 209 |
| Indonesian |           31 |              1 |                  31 |
| Irish      |          177 |              2 |                 177 |
| English    |          392 |             25 |                 392 |

The other side of the coin is what the finished dictionary notices. Of 100 one-letter mistakes made in words it knows,
it underlined so many (the rest happen to be other words it knows):

| Language      | Automatic rule | Every word accepted | Existing dictionary |
| ------------- | -------------: | ------------------: | ------------------: |
| Arabic        |           95.9 |                92.8 |                68.7 |
| Armenian      |           98.7 |                98.1 |                94.8 |
| Basque        |           97.6 |                97.0 |                89.5 |
| Estonian      |           96.4 |                95.7 |                76.7 |
| Faroese       |           98.7 |                98.0 |                91.2 |
| Finnish       |           97.4 |                95.8 |                   – |
| Georgian      |           98.6 |                98.1 |                92.6 |
| Hindi         |           99.3 |                98.9 |                94.7 |
| Hungarian     |           99.4 |                98.9 |                92.2 |
| Icelandic     |           97.6 |                96.7 |                90.3 |
| Indonesian    |           99.0 |                97.0 |                93.0 |
| Irish         |           97.5 |                96.5 |                93.7 |
| Maltese       |           98.1 |                97.5 |                   – |
| Northern Sami |           98.2 |                98.0 |                   – |
| Tamil         |           99.4 |                99.3 |                96.1 |
| Turkish       |           98.3 |                97.7 |                91.7 |
| Uyghur        |           99.3 |                98.9 |                   – |
| Welsh         |           97.9 |                97.5 |                90.6 |
| Wolof         |           97.0 |                95.5 |                   – |

A grown dictionary misses fewer mistakes than an existing one in every language, for a simple reason: it is smaller.

## 3. What does checking words add?

**This is a simulation.** In place of a person, an existing dictionary answers the first 100, 500 or 2,000 questions
in the order in which the program asks them: yes when it accepts the word, no when it does not. 14 of the languages
have such a dictionary. It cannot show how long a person takes, how sure they are, or what they know that the
dictionary does not. Where the existing dictionary is weak (see part 6), a speaker would say yes more often.

Known words of 100, and what the answers added:

| Language   | Automatic rule | after 100 answers | after 500 answers | after 2,000 answers | yes among the last | Existing dictionary |
| ---------- | -------------: | ----------------: | ----------------: | ------------------: | -----------------: | ------------------: |
| Arabic     |           78.5 |       78.6 (+0.1) |       79.0 (+0.5) |         79.9 (+1.4) |               87.3 |                93.0 |
| Armenian   |           61.3 |       61.4 (+0.2) |       62.0 (+0.8) |         64.0 (+2.7) |               90.3 |                88.8 |
| Basque     |           67.9 |       68.1 (+0.2) |       69.1 (+1.2) |         72.1 (+4.3) |               92.4 |                95.8 |
| Estonian   |           72.0 |       72.0 (+0.1) |       72.2 (+0.2) |         72.8 (+0.8) |               93.8 |                93.3 |
| Faroese    |           75.2 |       75.9 (+0.8) |       78.8 (+3.7) |      81.7 (+6.5) \* |               86.2 |                91.5 |
| Georgian   |           47.8 |       48.2 (+0.4) |       49.9 (+2.1) |         54.6 (+6.8) |               89.6 |                92.3 |
| Hindi      |           92.0 |       92.1 (+0.1) |       92.4 (+0.3) |         93.2 (+1.2) |               76.8 |                97.4 |
| Hungarian  |           47.0 |       47.5 (+0.5) |       49.5 (+2.5) |         53.3 (+6.3) |               95.3 |                94.4 |
| Icelandic  |           80.4 |       80.7 (+0.3) |       81.5 (+1.1) |         83.9 (+3.5) |               85.3 |                94.8 |
| Indonesian |           76.1 |       76.3 (+0.2) |       76.8 (+0.7) |         78.3 (+2.2) |               61.1 |                86.6 |
| Irish      |           79.6 |       79.8 (+0.2) |       80.4 (+0.8) |         82.7 (+3.1) |               91.1 |                95.8 |
| Tamil      |           31.1 |       32.3 (+1.2) |       36.5 (+5.4) |        43.4 (+12.3) |               62.0 |                71.2 |
| Turkish    |           48.1 |       48.4 (+0.3) |       49.9 (+1.7) |         54.3 (+6.1) |               94.3 |                96.0 |
| Welsh      |           74.2 |       75.0 (+0.8) |       77.1 (+2.9) |         81.5 (+7.3) |               94.8 |                97.8 |

\* There was nothing more to ask: Faroese after 1,336 answers.

On average, 100 answers added 0.4 of 100 words, 500 added 1.7, and 2,000 added 4.6. The shorter
the text, the more an answer is worth. "Yes among the last" is the share of yes, of 100, among all answers of the longest review.

## 4. What does teaching endings add?

**This is a simulation too.** After 500 answers, a few common words are taught with their forms, for example in Turkish
"ev" with "evde", "eve" and "evi". The words were chosen by a rule before anything was measured
([taught.json](taught.json)). The program then proposes other words with the same endings, row by row, and the existing
dictionary says which are right and crosses out single forms. When the program offers to accept the rest together,
that is done. Each row and each crossed-out form counts as one answer. "Doubtful" are new words that the existing
dictionary does not accept.

### At most 8 forms of each word

| Language   | Words taught | Answers it took | Teaching added | Single words would have added |          Difference | Words the text does not have | of these doubtful |
| ---------- | -----------: | --------------: | -------------: | ----------------------------: | ------------------: | ---------------------------: | ----------------: |
| Arabic     |            5 |             182 |           +1.1 |                          +0.1 | +1.0 (+0.8 to +1.2) |                          881 |                60 |
| Armenian   |            5 |             212 |           +1.7 |                          +0.3 | +1.4 (+1.1 to +1.7) |                          903 |                31 |
| Basque     |            5 |             207 |           +1.1 |                          +0.5 | +0.6 (+0.5 to +0.8) |                          523 |                 0 |
| Estonian   |            5 |             172 |           +0.5 |                          +0.1 | +0.4 (+0.4 to +0.5) |                        1,207 |                96 |
| Georgian   |            5 |             404 |           +1.2 |                          +1.5 | −0.3 (−0.7 to +0.2) |                          181 |                18 |
| Hindi      |            5 |             215 |           +0.2 |                          +0.1 |  +0.1 (0.0 to +0.1) |                           43 |                 0 |
| Hungarian  |            5 |             313 |           +0.9 |                          +1.2 | −0.3 (−0.6 to −0.1) |                          602 |                 0 |
| Icelandic  |            5 |             363 |           +0.6 |                          +0.7 | −0.1 (−0.3 to +0.1) |                          205 |                 0 |
| Indonesian |            5 |             402 |           +0.3 |                          +0.6 | −0.3 (−0.4 to −0.1) |                          155 |                 0 |
| Irish      |            5 |             227 |           +0.7 |                          +0.3 | +0.4 (+0.2 to +0.6) |                          397 |                34 |
| Tamil      |            3 |             297 |           +1.0 |                          +1.7 | −0.7 (−1.2 to −0.1) |                           76 |                 0 |
| Turkish    |            5 |             627 |           +1.2 |                          +1.9 | −0.8 (−1.1 to −0.3) |                          644 |                 0 |
| Welsh      |            5 |             212 |           +0.9 |                          +1.2 | −0.3 (−0.6 to −0.1) |                          182 |                 0 |

On average teaching added 0.9 of 100 words for 295 answers, and the same number of single words 0.8.
Teaching was clearly better in 6 of 13 languages, clearly worse in 5, and too close to call in the others.

### At most 2 forms of each word

| Language   | Words taught | Answers it took | Teaching added | Single words would have added |          Difference | Words the text does not have | of these doubtful |
| ---------- | -----------: | --------------: | -------------: | ----------------------------: | ------------------: | ---------------------------: | ----------------: |
| Arabic     |            5 |              89 |           +1.3 |                          +0.1 | +1.3 (+1.1 to +1.4) |                          421 |               103 |
| Armenian   |            5 |             158 |           +1.8 |                          +0.2 | +1.6 (+1.2 to +1.9) |                          209 |                30 |
| Basque     |            5 |             136 |           +2.5 |                          +0.3 | +2.3 (+2.1 to +2.5) |                          277 |                23 |
| Estonian   |            5 |             103 |           +0.6 |                          +0.1 | +0.6 (+0.5 to +0.7) |                          564 |                78 |
| Georgian   |            5 |              79 |           +1.7 |                          +0.3 | +1.4 (+1.1 to +1.7) |                            4 |                 0 |
| Hindi      |            5 |             155 |           +0.2 |                          +0.1 | +0.1 (+0.1 to +0.2) |                           49 |                15 |
| Hungarian  |            5 |             165 |           +0.4 |                          +0.6 | −0.2 (−0.4 to +0.1) |                           33 |                 0 |
| Icelandic  |            5 |             211 |           +0.3 |                          +0.4 | −0.1 (−0.3 to +0.1) |                           19 |                 0 |
| Indonesian |            5 |             255 |           +0.2 |                          +0.4 | −0.2 (−0.4 to −0.1) |                           50 |                 0 |
| Irish      |            5 |              98 |           +0.5 |                          +0.1 | +0.4 (+0.3 to +0.5) |                          122 |                13 |
| Tamil      |            3 |              83 |           +0.6 |                          +0.7 | −0.1 (−0.6 to +0.4) |                           10 |                 0 |
| Turkish    |            5 |             181 |           +0.6 |                          +0.5 | +0.1 (−0.2 to +0.3) |                           80 |                 2 |
| Welsh      |            5 |              92 |           +1.3 |                          +0.5 | +0.8 (+0.5 to +1.0) |                          161 |                 2 |

On average teaching added 0.9 of 100 words for 139 answers, and the same number of single words 0.3.
Teaching was clearly better in 8 of 13 languages, clearly worse in 1, and too close to call in the others.

The effect on a single text is small. Endings also bring in correct words that this text does not happen to have;
those only pay off in other texts, and the unseen text here is a short one. Faroese is missing here
because the linguists did not note which forms belong to one word.

## 5. Is the report card right?

The report card in the program says how many words of 100 a dictionary will know, before anybody has tried it. It is
made from the same text as the dictionary, by holding back a part. Here it stands against what the dictionary really
knew in the unseen text. In brackets: how much too high (+) or too low (−) it was.

| Language      | Truth | Report card, one text | Report card, separate texts | Truth after 500 answers | Report card, one text |
| ------------- | ----: | --------------------: | --------------------------: | ----------------------: | --------------------: |
| Arabic        |  78.5 |           77.1 (−1.4) |                 76.6 (−1.9) |                    79.0 |           77.5 (−1.4) |
| Armenian      |  61.3 |           62.0 (+0.8) |                 60.3 (−0.9) |                    62.0 |           63.1 (+1.0) |
| Basque        |  67.9 |           65.5 (−2.4) |                           – |                    69.1 |           66.7 (−2.4) |
| Estonian      |  72.0 |           71.0 (−1.0) |                 66.9 (−5.0) |                    72.2 |           71.2 (−0.9) |
| Faroese       |  75.2 |          85.7 (+10.5) |                           – |                    78.8 |          89.6 (+10.7) |
| Finnish       |  62.2 |           58.3 (−4.0) |                           – |                       – |                     – |
| Georgian      |  47.8 |           50.3 (+2.5) |                           – |                    49.9 |           52.5 (+2.5) |
| Hindi         |  92.0 |           91.9 (−0.1) |                           – |                    92.4 |            92.4 (0.0) |
| Hungarian     |  47.0 |           47.7 (+0.7) |                           – |                    49.5 |           50.6 (+1.1) |
| Icelandic     |  80.4 |           81.4 (+1.0) |                           – |                    81.5 |           82.7 (+1.2) |
| Indonesian    |  76.1 |           74.0 (−2.1) |                           – |                    76.8 |           75.1 (−1.7) |
| Irish         |  79.6 |           82.7 (+3.1) |                           – |                    80.4 |           83.7 (+3.2) |
| Maltese       |  54.6 |           55.4 (+0.7) |                           – |                       – |                     – |
| Northern Sami |  52.8 |           54.0 (+1.2) |                           – |                       – |                     – |
| Tamil         |  31.1 |           27.7 (−3.4) |                           – |                    36.5 |           39.1 (+2.6) |
| Turkish       |  48.1 |           45.5 (−2.7) |                 43.1 (−5.0) |                    49.9 |           47.2 (−2.7) |
| Uyghur        |  46.0 |           41.6 (−4.3) |                           – |                       – |                     – |
| Welsh         |  74.2 |           71.8 (−2.4) |                 71.4 (−2.8) |                    77.1 |           74.8 (−2.3) |
| Wolof         |  75.3 |           77.1 (+1.8) |                 73.0 (−2.3) |                       – |                     – |

With everything in one text, the report card was 2.4 of 100 away from the truth on average, and too high in 16 of 33 cases.
The furthest off was Faroese: it said 85.7 and the truth was 75.2. Where the treebank says which text
each sentence comes from, the texts were also put in separately. Then it was 3.1 of 100 away from the truth on average, and too high in 0 of 11 cases.
An unseen text on other subjects, or by other writers, can always turn out harder than the report card says.

The report card also says what twice as much text would bring. To check that, a dictionary was grown from half of the
text, and what it promised was compared with the report card for the whole text:

| Language      | Half of the text | Promised for twice as much | What it came to | Difference |
| ------------- | ---------------: | -------------------------: | --------------: | ---------: |
| Arabic        |             68.9 |                       76.6 |            77.1 |       −0.5 |
| Armenian      |             52.7 |                       60.2 |            62.0 |       −1.8 |
| Basque        |             56.3 |                       63.9 |            65.5 |       −1.7 |
| Estonian      |             63.7 |                       70.3 |            71.0 |       −0.7 |
| Faroese       |             79.4 |                       85.0 |            85.7 |       −0.7 |
| Finnish       |             50.8 |                       57.5 |            58.3 |       −0.8 |
| Georgian      |             40.5 |                       49.3 |            50.3 |       −1.1 |
| Hindi         |             88.7 |                       92.2 |            91.9 |       +0.2 |
| Hungarian     |             40.3 |                       46.0 |            47.7 |       −1.7 |
| Icelandic     |             76.5 |                       81.3 |            81.4 |       −0.1 |
| Indonesian    |             66.6 |                       73.1 |            74.0 |       −0.9 |
| Irish         |             77.1 |                       82.4 |            82.7 |       −0.3 |
| Maltese       |             48.2 |                       55.5 |            55.4 |       +0.2 |
| Northern Sami |             44.5 |                       51.2 |            54.0 |       −2.8 |
| Turkish       |             35.6 |                       42.4 |            45.5 |       −3.0 |
| Uyghur        |             32.3 |                       40.6 |            41.6 |       −1.0 |
| Welsh         |             63.8 |                       70.5 |            71.8 |       −1.2 |
| Wolof         |             70.3 |                       76.3 |            77.1 |       −0.8 |

On average the promise was 1.0 of 100 too low, and never more than 0.2 too high. Tamil had too little text for one.
The formula for this promise was chosen with these same texts, so with others it may be further off.

## 6. How do existing dictionaries do on the same texts?

The same test for Hunspell dictionaries that people already use, in real Hunspell. The last 4
are widely used languages, only here to show what well-kept dictionaries reach.

| Language                 | Words in the text |               Known | One-letter mistakes noticed | Grade it would get |
| ------------------------ | ----------------: | ------------------: | --------------------------: | -----------------: |
| Arabic                   |            21,568 | 93.0 (91.3 to 94.4) |                        68.7 |              draft |
| Armenian                 |             8,118 | 88.8 (87.5 to 90.2) |                        94.8 |              draft |
| Basque                   |            20,181 | 95.8 (95.5 to 96.2) |                        89.5 |             usable |
| Estonian                 |            40,142 | 93.3 (92.6 to 93.8) |                        76.7 |              draft |
| Faroese                  |             7,352 | 91.5 (90.5 to 92.2) |                        91.2 |             usable |
| Georgian                 |             7,637 | 92.3 (91.3 to 93.3) |                        92.6 |             usable |
| Hindi                    |            32,598 | 97.4 (97.1 to 97.7) |                        94.7 |             strong |
| Hungarian                |             8,768 | 94.4 (93.4 to 95.3) |                        92.2 |             usable |
| Icelandic                |             9,212 | 94.8 (93.6 to 95.9) |                        90.3 |             usable |
| Indonesian               |             9,611 | 86.6 (85.4 to 87.8) |                        93.0 |              draft |
| Irish                    |             8,859 | 95.8 (95.2 to 96.3) |                        93.7 |             usable |
| Tamil                    |             1,545 | 71.2 (68.9 to 73.8) |                        96.1 |    too little text |
| Turkish                  |             7,794 | 96.0 (95.2 to 96.7) |                        91.7 |             usable |
| Welsh                    |            14,126 | 97.8 (97.5 to 98.2) |                        90.6 |             strong |
| German (for comparison)  |            13,506 | 94.7 (94.3 to 95.2) |                        95.2 |             usable |
| English (for comparison) |            20,885 | 96.2 (95.7 to 96.7) |                        93.0 |             usable |
| Spanish (for comparison) |            45,336 | 95.6 (95.2 to 96.0) |                        94.0 |             usable |
| French (for comparison)  |             7,844 | 97.0 (96.2 to 97.5) |                        92.9 |             usable |

Spellseed calls a dictionary *strong* when it knows 97 of 100 words and notices 90 of 100 mistakes, and *usable* from 90
and 85. Of the 17 existing dictionaries tried on enough text, 2 would be strong, 11 usable and 4 drafts.
Arabic and Estonian would miss "usable" only because of the mistakes they do not notice.
Most dictionaries that people already use are at least usable by these limits. *Strong* is strict: none of the
4 well-kept ones got there on these texts, and the furthest was 2.3 of 100 words short. We see no reason to change the limits. No dictionary grown without any checking
knew as many words as the existing one.

**Corrected dictionaries.** Each group of endings in a Hunspell dictionary begins with the number of its rules. Where
that number is too small, Hunspell silently ignores many endings. We corrected such numbers, and nothing else, before
using the dictionary: Armenian (as it is handed out, it knows 57.9) and Tamil (as it is handed out, it knows 63.8).

A dictionary that knows few words of these texts is also a weak judge in parts 3 and 4: it says no to words that a
speaker would accept.

## 7. Are the settings of the automatic rule good?

By default a word is accepted when it was seen three times or more and not odd in any way
(a "suspicion" of at most 0.25 on a scale from 0 to 1). These are averages over 18 languages, with 1 and 3 mistakes planted per 100 words. Choosing
settings is not a test, so this part uses the development part of the treebanks and not the unseen test part.
"Words accepted" says how many times as many words get in as today.

How often must a word be seen?

| Mistakes per 100 words | Seen at least | Known, of 100 | Words accepted | Mistakes in 1,000 accepted words | in the worst language |
| ---------------------- | ------------: | ------------: | -------------: | -------------------------------: | --------------------: |
| 1                      |             2 |          69.4 |         × 1.67 |                              1.8 |                   6.6 |
| 1                      |     3 (today) |          64.9 |         × 1.00 |                              2.4 |                   4.5 |
| 1                      |             4 |          61.4 |         × 0.71 |                              2.9 |                   6.7 |
| 1                      |             5 |          58.8 |         × 0.54 |                              3.5 |                   9.3 |
| 3                      |             2 |          69.2 |         × 1.67 |                              7.7 |                  38.5 |
| 3                      |     3 (today) |          64.7 |         × 1.00 |                              7.8 |                  21.5 |
| 3                      |             4 |          61.2 |         × 0.71 |                              8.2 |                  15.1 |
| 3                      |             5 |          58.5 |         × 0.54 |                              9.4 |                  16.9 |

How odd may it look?

| Mistakes per 100 words | Suspicion at most | Known, of 100 | Words accepted | Mistakes in 1,000 accepted words | in the worst language |
| ---------------------- | ----------------: | ------------: | -------------: | -------------------------------: | --------------------: |
| 1                      |               0.1 |          64.7 |         × 0.99 |                              2.2 |                   4.5 |
| 1                      |      0.25 (today) |          64.9 |         × 1.00 |                              2.4 |                   4.5 |
| 1                      |               0.4 |          64.9 |         × 1.00 |                              2.7 |                   6.8 |
| 1                      |                 1 |          65.0 |         × 1.01 |                              3.0 |                   7.2 |
| 3                      |               0.1 |          64.5 |         × 0.99 |                              7.1 |                  19.7 |
| 3                      |      0.25 (today) |          64.7 |         × 1.00 |                              7.8 |                  21.5 |
| 3                      |               0.4 |          64.7 |         × 1.00 |                              8.3 |                  22.7 |
| 3                      |                 1 |          64.7 |         × 1.01 |                              9.6 |                  24.7 |

Without planting anything: of the words that did not look odd, how many are accepted by the existing dictionary (average
of 15 languages), and how many did the linguists always mark as mistakes (Finnish, Indonesian, Irish and English together)?

| Seen in the text | Accepted by the existing dictionary, of 100 |         Marked as mistakes |
| ---------------- | ------------------------------------------: | -------------------------: |
| once             |                                        78.3 | 466 of 49,150 (0.9 of 100) |
| twice            |                                        86.7 |  39 of 12,328 (0.3 of 100) |
| three times      |                                        89.8 |   14 of 5,616 (0.2 of 100) |
| more often       |                                        93.6 |  12 of 15,281 (0.1 of 100) |

### Twice instead of three times?

This is the one change that would matter. Known words of 100, and mistakes in 1,000 accepted words:

| Language   | Words of text | Known | Mistakes, 1 planted per 100 words | Mistakes, 3 planted per 100 words |
| ---------- | ------------: | ----: | --------------------------------: | --------------------------------: |
| Arabic     |       169,299 |  +3.3 |                        1.2 to 1.4 |                        5.1 to 5.8 |
| Armenian   |        64,611 |  +5.3 |                        1.0 to 0.7 |                        4.7 to 3.6 |
| Basque     |        60,203 |  +5.5 |                        1.1 to 0.7 |                        2.5 to 2.5 |
| Estonian   |       281,938 |  +3.9 |                        1.2 to 0.9 |                        5.1 to 4.6 |
| Faroese    |        18,619 |  +3.1 |                        1.3 to 1.0 |                        5.3 to 7.6 |
| Finnish    |       135,490 |  +4.5 |                        1.2 to 1.1 |                        3.6 to 2.6 |
| Georgian   |        30,499 |  +6.1 |                        3.7 to 2.1 |                        8.4 to 5.3 |
| Hindi      |       259,718 |  +1.5 |                        4.4 to 6.6 |                      21.5 to 38.5 |
| Hungarian  |        17,049 |  +5.5 |                        4.5 to 2.2 |                        6.9 to 4.6 |
| Icelandic  |        56,224 |  +2.6 |                        0.9 to 0.6 |                        7.1 to 8.6 |
| Indonesian |        79,031 |  +4.1 |                        1.0 to 1.0 |                        3.1 to 3.8 |
| Irish      |        85,343 |  +2.7 |                        2.4 to 2.0 |                        9.1 to 8.5 |
| Maltese    |        16,888 |  +6.1 |                        0.9 to 0.5 |                        9.6 to 7.3 |
| Tamil      |         5,013 |  +6.9 |                        4.5 to 2.4 |                        9.2 to 4.8 |
| Turkish    |        29,823 |  +6.2 |                        2.1 to 1.1 |                        8.5 to 5.5 |
| Uyghur     |        15,607 |  +5.9 |                        3.6 to 1.9 |                        8.3 to 4.4 |
| Welsh      |        23,984 |  +4.7 |                        4.4 to 2.8 |                      11.1 to 10.2 |
| Wolof      |        19,897 |  +3.0 |                        3.9 to 3.2 |                       11.9 to 9.8 |

Taking in words that were seen twice helped in every language, by 1.5 to 6.9 of 100 words, 4.5 on average.
In the 14 texts of less than 100,000 words, the dictionary did not get less clean by it on average: mistakes in 1,000
accepted words went from 2.5 to 1.6, and from 7.5 to 6.2 where three times as many were planted.
In the 4 longer texts they went up, from 2.0 to 2.5 and from 8.8 to 12.9: the longer a text, the more often the same
slip happens twice. So "seen twice" is the better setting for a carefully written text of less than 100,000
words, and "three times" the safer one for longer texts, and for all whose origin nobody knows. How odd a word may look
makes little difference in these texts.

Two reasons for caution. People make some mistakes more easily than others, so real ones come back sooner than planted
ones: in the table before this section, linguists had marked more of the words seen twice than of those seen three times. And
these texts do not have the mistakes of a machine that read printed pages, which make the same mistake again and
again, nor pages that were copied from one another.

## Texts and dictionaries

None of them are part of this repository. The benchmark downloads them, always the same version, and checks every file.
The texts come from the [Universal Dependencies](https://universaldependencies.org) treebanks, whose makers also decided long ago which part
is for growing and which for testing.

| Language      | Family        | Script     | How words are built                                                                        | Text                                                                                                                                     | Kind of text                                                                                   | Licence of the text | Dictionary                                                                                                | Licence of the dictionary      |
| ------------- | ------------- | ---------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Arabic        | Afro-Asiatic  | Arabic     | Vowels change inside the root; article, "and", "by" and pronouns are written onto the word | [UD Arabic-PADT](https://github.com/UniversalDependencies/UD_Arabic-PADT/tree/53a6ea943f54376bd45f6116fb03ab6c405cc70b) 2.19             | news                                                                                           | CC BY-NC-SA 3.0     | [dictionaries](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630) | GPL-2.0 OR LGPL-2.1 OR MPL-1.1 |
| Armenian      | Indo-European | Armenian   | Endings in a row: plural, case, article                                                    | [UD Armenian-ArmTDP](https://github.com/UniversalDependencies/UD_Armenian-ArmTDP/tree/81bf2c0abaa186753b4e10c9dc8d31390274f1b7) 2.19     | academic blog fiction government grammar-examples legal medical news nonfiction reviews social | CC BY-SA 4.0        | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | GPL-2.0 OR LGPL-2.1 OR MPL-1.1 |
| Basque        | Isolate       | Latin      | Long chains of endings on the last word of a phrase                                        | [UD Basque-BDT](https://github.com/UniversalDependencies/UD_Basque-BDT/tree/ef4e0f54717087e669a31412a8e4edfee6972be2) 2.19               | news                                                                                           | CC BY-NC-SA 3.0     | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | GPL-2.0                        |
| Estonian      | Uralic        | Latin      | Many cases, stems that change inside, long compounds                                       | [UD Estonian-EDT](https://github.com/UniversalDependencies/UD_Estonian-EDT/tree/ab49ec57298dbdb4f019a2ca8823d9d585f17c76) 2.19           | fiction news nonfiction academic                                                               | CC BY-NC-SA 4.0     | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | LGPL-2.1                       |
| Faroese       | Indo-European | Latin      | Case endings and vowel changes, compounds                                                  | [UD Faroese-FarPaHC](https://github.com/UniversalDependencies/UD_Faroese-FarPaHC/tree/6e801c6df509d2337927951bd0a26b244429ff34) 2.19     | fiction bible nonfiction                                                                       | CC BY-SA 4.0        | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | GPL-2.0 OR LGPL-2.1 OR MPL-1.1 |
| Finnish       | Uralic        | Latin      | Long chains of endings with vowel harmony, long compounds                                  | [UD Finnish-TDT](https://github.com/UniversalDependencies/UD_Finnish-TDT/tree/a4966aac577d75ee43887c22b22d9522fb0a9caa) 2.19             | news wiki blog legal fiction grammar-examples                                                  | CC BY-SA 4.0        | none                                                                                                      |                                |
| Georgian      | Kartvelian    | Georgian   | Endings on nouns; verbs change at both ends                                                | [UD Georgian-GLC](https://github.com/UniversalDependencies/UD_Georgian-GLC/tree/ab9ba99f6ab9e3af254920486d003afacfd05940) 2.19           | fiction nonfiction                                                                             | CC BY-SA 4.0        | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | MIT                            |
| Hindi         | Indo-European | Devanagari | Few endings; small words stand by themselves                                               | [UD Hindi-HDTB](https://github.com/UniversalDependencies/UD_Hindi-HDTB/tree/54967649fa207179d8a2ff9a3c6acaa201445766) 2.19               | news                                                                                           | CC BY-NC-SA 4.0     | [dictionaries](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630) | GPL-2.0                        |
| Hungarian     | Uralic        | Latin      | Long chains of endings with vowel harmony, long compounds                                  | [UD Hungarian-Szeged](https://github.com/UniversalDependencies/UD_Hungarian-Szeged/tree/3a712753d3560f871d6c9d60305eb0c1ead2b36c) 2.19   | news                                                                                           | CC BY-NC-SA 3.0     | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | GPL-2.0 OR LGPL-2.1 OR MPL-1.1 |
| Icelandic     | Indo-European | Latin      | Case endings and vowel changes, compounds                                                  | [UD Icelandic-Modern](https://github.com/UniversalDependencies/UD_Icelandic-Modern/tree/649ff840340c4716a8db47bfbc182ab6918378da) 2.19   | nonfiction news                                                                                | CC BY-SA 4.0        | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | CC-BY-SA-3.0                   |
| Indonesian    | Austronesian  | Latin      | Prefixes and suffixes around the word, doubling                                            | [UD Indonesian-GSD](https://github.com/UniversalDependencies/UD_Indonesian-GSD/tree/50630b97c8c87b39747a5920f3e75d5e067b6997) 2.19       | news blog                                                                                      | CC BY-SA 4.0        | [dictionaries](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630) | LGPL-3.0                       |
| Irish         | Indo-European | Latin      | The first letters of a word change, and so do endings                                      | [UD Irish-IDT](https://github.com/UniversalDependencies/UD_Irish-IDT/tree/a0f9f5aca253e793be73af2daf566fe3ff4e4aa8) 2.19                 | news fiction web legal government                                                              | CC BY-SA 3.0        | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | GPL-2.0                        |
| Maltese       | Afro-Asiatic  | Latin      | Vowels change inside the root; article written on with a hyphen                            | [UD Maltese-MUDT](https://github.com/UniversalDependencies/UD_Maltese-MUDT/tree/fd70f390ee9d22dedd9a44e59143be54300fecd0) 2.19           | news legal nonfiction fiction wiki                                                             | CC BY-SA 4.0        | none                                                                                                      |                                |
| Northern Sami | Uralic        | Latin      | Case endings and consonants that change inside the word                                    | [UD North Sami-Giella](https://github.com/UniversalDependencies/UD_North_Sami-Giella/tree/225a5e66d1f6fc35cfae9ba4d94def048e02f122) 2.19 | nonfiction news                                                                                | CC BY-SA 4.0        | none                                                                                                      |                                |
| Tamil         | Dravidian     | Tamil      | Long chains of endings, sounds merge where words meet                                      | [UD Tamil-TTB](https://github.com/UniversalDependencies/UD_Tamil-TTB/tree/d8a5abca91095fbb670b3547f5e0c72cdf3ae657) 2.19                 | news                                                                                           | CC BY-NC-SA 3.0     | [dictionaries](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630) | MPL-1.1                        |
| Turkish       | Turkic        | Latin      | Long chains of endings with vowel harmony                                                  | [UD Turkish-IMST](https://github.com/UniversalDependencies/UD_Turkish-IMST/tree/64da444f835fdb32630ebd9c3f1f00760dbf3c53) 2.19           | nonfiction news                                                                                | CC BY-NC-SA 4.0     | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | MIT                            |
| Uyghur        | Turkic        | Arabic     | Long chains of endings with vowel harmony                                                  | [UD Uyghur-UDT](https://github.com/UniversalDependencies/UD_Uyghur-UDT/tree/98311aaf890dbccf1702266bcbd6081ea7bf3a28) 2.19               | fiction                                                                                        | CC BY-SA 4.0        | none                                                                                                      |                                |
| Welsh         | Indo-European | Latin      | The first letters of a word change; few endings on nouns                                   | [UD Welsh-CCG](https://github.com/UniversalDependencies/UD_Welsh-CCG/tree/a3639ef2fc20dd38aa172fe961c3494f7b76d106) 2.19                 | grammar-examples wiki nonfiction fiction news                                                  | CC BY-SA 4.0        | [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab)      | LGPL-3.0                       |
| Wolof         | Niger-Congo   | Latin      | Few endings; small words stand by themselves                                               | [UD Wolof-WTB](https://github.com/UniversalDependencies/UD_Wolof-WTB/tree/7445d820aebe55571ecd25cf03f171408d3f26db) 2.19                 | bible wiki                                                                                     | CC BY-SA 4.0        | none                                                                                                      |                                |

For comparison: German ([UD German-GSD](https://github.com/UniversalDependencies/UD_German-GSD/tree/81d8c3612a88f5867fd089e9c0a5466ef230078b), CC BY-SA 4.0; [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab), GPL-2.0 OR GPL-3.0), English ([UD English-EWT](https://github.com/UniversalDependencies/UD_English-EWT/tree/6b021622f3ab7902730f313fa5955a8b8cdd52b8), CC BY-SA 4.0; [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab), MIT AND BSD), Spanish ([UD Spanish-AnCora](https://github.com/UniversalDependencies/UD_Spanish-AnCora/tree/bdb41b5f95db8e0a64217fcb8d15cd3ad38c34db), CC BY 4.0; [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab), GPL-3.0 OR LGPL-3.0 OR MPL-1.1) and French ([UD French-GSD](https://github.com/UniversalDependencies/UD_French-GSD/tree/8759a998981de2e5e144d92c4fcdcee143ce99b2), CC BY-SA 4.0; [dictionaries](https://github.com/wooorm/dictionaries/tree/8cfea406b505e4d7df52d5a19bce525df98c54ab), MPL-2.0).
