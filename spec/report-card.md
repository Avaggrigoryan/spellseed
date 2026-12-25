# The Spellseed report card, version 1.0

A spell checker for a small language is easy to make and hard to judge. Trying it on the text it was made from says nothing: it knows every word of it. The report card answers three questions a person who will use it has:

1. **How many correct words will it underline?** In text it has never seen.
2. **How many mistakes will it notice?**
3. **What would more text bring?**

This document says exactly how each number is worked out, so that another program can work out the same ones. The numbers are stored as described in [`report.schema.json`](report.schema.json).

This text is licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

## 1. Words

*Running words* are all words of the cleaned text in order, as often as they occur. *Different words* are counted without regard to capitals: *House*, *house* and *HOUSE* are one. How text is cleaned and split is set in the project (`language` and `clean` in [project-format.md](project-format.md)).

Every different word is in one state:

| State | Meaning |
|---|---|
| yes | somebody accepted it |
| no | somebody refused it |
| later | somebody looked at it and left it open |
| auto | nobody decided; it is frequent and unsuspicious enough for the automatic rule |
| open | nobody decided, and the rule does not apply |

**Refused words are left out of all counts below.** Underlining them is what the spell checker is for. Undecided words stay in and count against the dictionary, even though some of them are mistakes in the text.

A project without running text has no report card.

## 2. Holding text out

The text is dealt out into *folds*, five if there is enough of it. Each fold is held out once: the program asks which of its words a dictionary made from the *other* folds would know. The results of the folds are then averaged.

1. The words of every source are cut into *passages* of nearly equal length. A source of *n* words gives max(1, round(*n* / 500)) passages.
2. A source is *substantial* if it has at least 2 % of all running words.
3. **Five or more substantial sources:** whole sources are held out (`heldOut` is `"sources"`). All sources, the small ones too, are sorted by size, the largest first (of equal ones, the one that comes first in the project), and each is given to the fold that has the fewest words so far (of equal ones, the first).
4. **Otherwise** passages are held out (`"passages"`): passage *i*, counted from 0 through the whole project, goes to fold *i* mod 5. If there are fewer than five passages, the whole text is cut into five equal parts instead, or into single words if it has fewer than five.

Holding out sources is the more honest way. A new text has its own subject and its own names, and so has a source that is held out. Passages from the same book share them, which flatters the result.

## 3. Would the word be known?

For each fold, let *seen(w)* be how often word *w* occurs in the training text (all other folds). The *chance* that a dictionary made from the training text alone would know *w* is a number from 0 to 1:

**A word of its own**

* 0, if *seen(w)* is 0 or the state is *no* or *later*;
* 1, if the project puts undecided words into the dictionary (`includeOpen`);
* otherwise 0, if the state is *open*;
* 1, if the state is *auto* and *seen(w)* is at least `autoMinCount`;
* in all other cases *attention(seen(w))*.

**Attention.** People review frequent words first and rarely finish. A word that occurs once in the training text and once in the held-out fold was perhaps only looked at because it occurs twice. *attention(c)* is therefore the share of words with *c* occurrences in the whole text that somebody decided with *yes* or *no*. Words that need no decision, because the automatic rule or a pattern already has them, are not counted unless somebody decided them all the same. If fewer than 10 words have exactly *c* occurrences, words with the next higher numbers of occurrences are taken in, one number after the other, until there are 10 or no more words. If there is none at all, attention is 0. When everything has been reviewed, attention is 1.

**A form made by a pattern.** 1, if *w* was not refused and an enabled pattern makes it from a confirmed word (verdict *yes*, form not excepted) that occurs in the training text. The confirmed word itself counts as such a form.

**A word with hyphens,** if the project splits at hyphens and *w* was not refused: the product of the chances of its pieces, as words of their own or as forms. A piece that was refused has the chance 0, and so has one that neither occurs by itself in the text nor is such a form. A piece that begins with a capital also passes if the list has it in small letters.

If several of these apply, the largest counts.

For one fold with the held-out words *H*, where *n(w)* is how often *w* occurs in the fold:

    running  = Σ chance(w) · n(w) / Σ n(w)        over all w in H that were not refused
    distinct = Σ chance(w) / |H|                  over the same words

Folds without any such word are left out.

## 4. The numbers

| Key | How it is worked out |
|---|---|
| `textWords` | running words, all of them |
| `distinctWords` | different words, all of them |
| `folds`, `heldOut` | see section 2 |
| `running.value` | mean of *running* over the folds. `low` and `high`: the worst and the best fold |
| `distinct.value` | the same for *distinct* |
| `falseAlarmsPerPage` | (1 − `running.value`) · 250, for a page of 250 words, to one digit after the point |
| `typosCaught` | section 5 |
| `curve` | section 6 |
| `forecastDouble` | section 7 |
| `dictionary.entries` | lines of the `.dic` file, without the first |
| `dictionary.accepts` | different words the dictionary accepts, without capitalised variants |
| `dictionary.patterns` | enabled patterns with at least one confirmed word |

All shares are rounded to four digits after the point. `falseAlarmsPerPage` uses the rounded share.

`low` and `high` are the range of what was measured. They are not a confidence interval.

## 5. Mistakes that get noticed

10,000 times, a word is drawn and a one-letter mistake is made in it. `typosCaught` is the share of these mistakes that the finished dictionary does not accept.

* **Which words.** Words that the finished dictionary knows, that were not refused, and that have at least 4 letters, each as likely as it is frequent in the text. In words the dictionary does not know, everything is underlined; counting those would give full marks to an empty dictionary.
* **Which mistakes.** With equal chances: two neighbouring letters are swapped, a letter is added, dropped, or replaced. Places are drawn evenly. New letters are drawn as often as they occur in the text (small letters, by running words).
* A letter and its accents are one unit. If the accents are characters of their own in Unicode NFC, a drop or replacement hits the letter or one of the accents with equal chances. An accent is replaced by another accent of the text.
* A mistake that hits a character which is not a letter, or changes nothing, is drawn again, up to 20 times.
* The mistake is brought to NFC. If the word had a capital only at the beginning, it gets one again.

Some of these mistakes are other correct words (*house*, *horse*). No spell checker of this kind can notice them, and they count as not noticed.

If the dictionary knows no word of 4 letters or more, no mistake can be made and `typosCaught` is 0. A program that shows the number should then say that it is not known.

The number depends on chance. Two programs will differ by less than one percentage point. Spellseed uses the generator *mulberry32* with seed 1, so the same project always gets the same number.

## 6. The learning curve

For every fold, the measure of section 3 is repeated with only 1/8, 1/4, 1/2, 3/4 and all of the training passages. The passages are shuffled first, so that a part is a fair sample of the whole. A part *p* of *m* passages is round(*p* · *m*) passages.

Each point of `curve` has `words`, the mean number of running words in that part, rounded, and `running`, the mean over the folds. A point that has no more words than the one before it is left out. The last point is `running.value`.

Shuffling in Spellseed: Fisher–Yates from the end, with mulberry32 and the seed 1 + number of the fold (from 0), starting from the passages of fold 0, 1, 2 … without the held-out one.

## 7. With twice the text

`forecastDouble` says what `running` might be with twice as much text of the same kind, reviewed with the same care.

The share of unknown words falls along a nearly straight line if both axes are logarithmic. The line is steeper once common words are seen often enough to be accepted, so only the last three points are used. Let *x* = ln(`words`) and *y* = ln(max(1 − `running`, 0.0001)) for each of them, unrounded.

1. Fit a straight line through the three points by least squares and read it at *x*(last) + ln 2.
2. Continue the last step of the curve at its own rate: *y*(last) + ln 2 · (*y*(last) − *y*(second to last)) / (*x*(last) − *x*(second to last)).
3. Take the larger of the two, that is, the more cautious one, but never more than *y*(last), because more text does not make a dictionary worse. Call it *u*. The forecast is 1 − e^*u*.

It is `null` with fewer than 5,000 running words, fewer than 10 passages or fewer than 3 points, or if nothing is known at the last point. It is 1 if everything is known there.

## 8. The grade

| Grade | Condition |
|---|---|
| `not-enough-text` | fewer than 5,000 running words |
| `strong` | `running` ≥ 0.97 and `typosCaught` ≥ 0.90 |
| `usable` | `running` ≥ 0.90 and `typosCaught` ≥ 0.85 |
| `draft` | everything else |

The first condition that is true counts. The shares themselves are compared, not rounded ones. A program that shows whole hundredths should not round up to a limit that was missed: 0.8996 is a draft and is shown as 89.

At 90 %, 25 correct words are underlined on a page of 250; at 97 %, about 8. Below 90 %, people see so much red that they switch a spell checker off, or start to doubt how they write. Real mistakes must then still stand out, which is what the second number is for. Below 5,000 words, one text more or less changes everything, so a grade would be a guess.

**A dictionary that is not `usable` or `strong` must be called a draft** wherever it is passed on, in the package itself and not only on the page it is downloaded from. So must one that was never measured.

## 9. What the numbers do not say

* They are about text of the kind the project was made from. A dictionary made from folk tales will know fewer words of a newspaper. Trying it on such a text says more than any estimate.
* If the project is two or three books, passages are held out, and new text about something else can do ten percentage points worse, or more.
* Patterns were taught with all of the text in view, and suspicion was worked out on all of it. Both flatter a little.
* Three things pull the other way: the measured dictionaries have seen a fifth less text than the real one, undecided words count against it, and words typed in by hand count only as far as the text has them. In simulations with languages whose complete vocabulary is known, the result was one to four points below the truth.
* A word that is not underlined is in the list. That does not mean it is the word the writer wanted.

## 10. Judging a finished dictionary

For a dictionary from elsewhere, there is nothing to hold out. It is tried on fresh text that it was not made from: `running` is the share of running words it accepts, `distinct` the share of different words it accepts at least half of the time, `low` and `high` are the worst and best of five equal stretches of the text. Mistakes are made as in section 5, in the words it accepts. The grades are the same. There are no curve and no forecast. Every word it underlines counts as a false alarm, so mistakes in the text make it look a little worse than it is, never better.

## 11. An example to check a program with

[`examples/talori-mini`](examples/talori-mini) is a small project with its report card. A program that follows this document gets the same `report.json`, up to `typosCaught` if it uses another random generator. The project leaves the automatic rule off, because how suspicious a word is, is up to each program.
