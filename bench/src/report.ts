/** Writes bench/RESULTS.md. It has no dates and no timings, so the same results give the same file. */
import { createProject, defaultLanguage } from '@spellseed/core';
import { mean } from './chance.ts';
import type { AuditResult, CardCheck, DefaultsRow, LanguageResult, LessonResult, ReferenceResult } from './experiments.ts';
import { languages, references } from './languages.ts';
import { taught } from './teacher.ts';
import { amount, listOf, points, signed, signedWithRange, table, withRange } from './wording.ts';

export interface Results {
  languages: LanguageResult[];
  references: ReferenceResult[];
}

/** The settings that everybody starts with. */
const { autoMinCount, autoMaxSuspicion } = createProject(defaultLanguage('qaa')).review;
const TIMES = ['never', 'once', 'twice', 'three times', 'four times', 'five times'];
const RULE = `seen ${TIMES[autoMinCount] ?? `${autoMinCount} times`} or more and not odd in any way`;

/**
 * A sentence that holds only as long as the numbers say so. When they no longer do, there is no
 * page with a false sentence on it, but an error, and somebody has to write a true one.
 */
function say(holds: boolean, sentence: string): string {
  if (!holds) throw new Error(`The numbers have changed and this sentence in bench/src/report.ts is no longer true:\n${sentence}`);
  return sentence;
}

const middle = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return Number.isInteger(half) ? (sorted[half - 1]! + sorted[half]!) / 2 : sorted[Math.floor(half)]!;
};
const total = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);
const by = <T>(items: readonly T[], value: (item: T) => number): T[] => [...items].sort((a, b) => value(a) - value(b));
/** "3 of 57 (5.3 of 100)" */
const partOf = (part: number, whole: number): string => `${amount(part)} of ${amount(whole)} (${points(part / whole)} of 100)`;

type Judged = LanguageResult & { audit: AuditResult; review: NonNullable<LanguageResult['review']> };
const isJudged = (result: LanguageResult): result is Judged => result.audit !== null && result.review !== null;

export function resultsPage(results: Results): string {
  return `${[
    opening(results.languages),
    knownShare(results.languages),
    mistakes(results),
    reviewing(results.languages.filter(isJudged)),
    endings(results.languages.filter(isJudged)),
    reportCard(results.languages),
    existing(results),
    defaults(results),
    sources(),
  ].join('\n\n')}\n`;
}

function opening(all: readonly LanguageResult[]): string {
  const ordered = by(all, (r) => r.automatic.known);
  const [worst, best] = [ordered[0]!, ordered.at(-1)!];
  const more = all.map((r) => r.everything.known - r.automatic.known);
  const { slips, everything } = plantedTotals(all);
  const judged = all.filter(isJudged);
  const reviewed = judged.map((r) => r.review.at(-1)!);
  return `# What was measured

Written by \`npm run bench\`. How the numbers are made, and what they cannot show, is in [README.md](README.md).
All of them, with more digits, are in [results.json](results.json).

1. A dictionary grown from a text alone, with nobody checking a single word, knew between ${points(worst.automatic.known)} of 100 words
   (${worst.name}, grown from ${amount(worst.text.trainWords)} words) and ${points(best.automatic.known)} (${best.name}, from ${amount(best.text.trainWords)}) in a text it had never
   seen, and ${points(middle(all.map((r) => r.automatic.known)))} in the middle one of the ${all.length} languages.
2. ${say(Math.min(...more) > 0 && slips.accepted / slips.planted < 0.01 && everything.accepted === everything.planted, `Accepting every word of the text instead would have known ${points(mean(more))} more of 100 words, but all mistakes come with them:
   of ${amount(slips.planted)} slips of the pen that we planted in the texts it took in every one, the careful rule ${amount(slips.accepted)}.`)}
3. ${say(judged.every((r) => r.audit.known > r.review.at(-1)!.known), `Checking helps slowly: up to 2,000 answers, given here by an existing dictionary in place of a person, added ${points(mean(reviewed.map(({ gain }) => gain.value)))}
   of 100 words on average, and in no language did the grown dictionary catch up with the existing one.`)}

**Known** means that the spell checker does not underline the word. Shares are given **of 100 words**, counting every
word as often as it is written. Names, foreign words and real mistakes in the unseen texts count as words like
all others, so nobody should expect 100. The range behind a number, "76.3 (74.9 to 77.6)", says how far it could
have come out otherwise with another text of the same kind (95 % interval).`;
}

function knownShare(all: readonly LanguageResult[]): string {
  const sizes = [...new Set(all.flatMap((r) => r.amounts.slice(0, -1).map(({ words }) => words)))].sort((a, b) => a - b);
  const steps = all.flatMap((r) => r.amounts.slice(1, -1).map((later, i) => ({ from: r.amounts[i]!, to: later })));
  const tenfold = all.flatMap((r) => {
    const [small, large] = [3000, 30_000].map((words) => r.amounts.find((a) => a.words === words));
    return small && large ? [large.automatic.value - small.automatic.value] : [];
  });
  return `## 1. How much of an unseen text does a new dictionary know?

![The share of known words in unseen text grows with the amount of text the dictionary was grown from, in every language. The numbers are in the second table.](known-share.svg)

*Automatic rule*: the text goes in, nobody checks anything, and words ${RULE} are accepted. This is what
anybody gets who only opens a text in Spellseed. *Every word accepted*: the simplest thing one could do instead.

${table(
    ['Language', 'Words of text', 'Different words', 'Known: automatic rule', 'Known: every word accepted'],
    all.map(({ name, text, automatic, everything }) => [
      name, amount(text.trainWords), amount(text.trainDistinct), withRange(automatic.known, automatic.range), withRange(everything.known, everything.range),
    ]),
  )}

${say(steps.every(({ from, to }) => to.automatic.value > from.automatic.value), 'More text helped in every language and at every step.')} From 3,000 to 30,000 words of text the automatic rule gained
${points(mean(tenfold))} of 100 on average. Known words of 100 by amount of text, automatic rule (the average of five samples of the text):

${table(
    ['Language', ...sizes.map(amount), 'The whole text'],
    all.map(({ name, amounts }) => [
      name, ...sizes.map((size) => points(amounts.slice(0, -1).find(({ words }) => words === size)?.automatic.value)), points(amounts.at(-1)!.automatic.value),
    ]),
  )}

Languages that build long words from many endings need far more text than others: compare languages in the same
column, not in the last one, because the texts differ in length.`;
}

const plantedTotals = (all: readonly LanguageResult[]) => {
  const sum = (pick: (r: LanguageResult) => { planted: number; accepted: number }) => ({
    planted: total(all.map((r) => pick(r).planted)), accepted: total(all.map((r) => pick(r).accepted)),
  });
  const both = (kind: 'automatic' | 'everything') => {
    const [slips, habits] = [sum((r) => r.planted[kind].slips), sum((r) => r.planted[kind].habits)];
    return { slips, habits, planted: slips.planted + habits.planted, accepted: slips.accepted + habits.accepted };
  };
  return { ...both('automatic'), everything: both('everything') };
};

function mistakes({ languages: all, references: others }: Results): string {
  const { slips, habits, everything } = plantedTotals(all);
  const marked = [...all, ...others].flatMap(({ name, marked: found }) => (found ? [{ name, ...found }] : []));
  const judged = all.filter(isJudged);
  return `## 2. How many mistakes get into the dictionary?

We planted wrong spellings in the texts, one letter off, 1 in every 100 words. Four of five are *slips*: a word that
goes wrong once. The others are *habits*: a frequent word that is written wrongly in a quarter of all places.

${table(
    ['Language', 'Slips planted', 'let in by the rule', 'by accepting every word', 'Habits planted', 'let in by the rule', 'by accepting every word'],
    [
      ...all.map(({ name, planted: { automatic, everything: every } }) => [
        name, amount(automatic.slips.planted), amount(automatic.slips.accepted), amount(every.slips.accepted),
        amount(automatic.habits.planted), amount(automatic.habits.accepted), amount(every.habits.accepted),
      ]),
      ['**All**', ...[slips.planted, slips.accepted, everything.slips.accepted, habits.planted, habits.accepted, everything.habits.accepted].map((n) => `**${amount(n)}**`)],
    ],
  )}

${say(habits.accepted / habits.planted > 0.5, 'No rule that trusts repetition can catch a habit, and this one lets most of them in.')} Only a person can tell. That is why
the program asks about words that look like a more frequent one, and why reading through the list matters.

In some of the texts linguists have marked the mistakes that the writers really made. Of the different words that are
always marked as mistakes, these got in:

${table(
    ['Language', 'Marked words', 'Automatic rule', 'Every word accepted'],
    marked.map(({ name, words, automatic, everything: every }) => [name, amount(words), amount(automatic), amount(every)]),
  )}

The other side of the coin is what the finished dictionary notices. Of 100 one-letter mistakes made in words it knows,
it underlined so many (the rest happen to be other words it knows):

${table(
    ['Language', 'Automatic rule', 'Every word accepted', 'Existing dictionary'],
    all.map(({ name, automatic, everything: every, audit }) => [name, points(automatic.caught), points(every.caught), points(audit?.caught)]),
  )}

${say(judged.every((r) => r.automatic.caught > r.audit.caught), 'A grown dictionary misses fewer mistakes than an existing one in every language, for a simple reason: it is smaller.')}`;
}

function reviewing(all: readonly Judged[]): string {
  const asked = [...new Set(all.flatMap((r) => r.review.map(({ answers }) => answers)))].filter((n) => n === 100 || n === 500 || n === 2000).sort((a, b) => a - b);
  const short = all.filter((r) => r.review.at(-1)!.answers < 2000);
  const at = (r: Judged, answers: number) => r.review.find((row) => row.answers === answers) ?? r.review.at(-1)!;
  return `## 3. What does checking words add?

**This is a simulation.** In place of a person, an existing dictionary answers the first 100, 500 or 2,000 questions
in the order in which the program asks them: yes when it accepts the word, no when it does not. ${all.length} of the languages
have such a dictionary. It cannot show how long a person takes, how sure they are, or what they know that the
dictionary does not. Where the existing dictionary is weak (see part 6), a speaker would say yes more often.

Known words of 100, and what the answers added:

${table(
    ['Language', 'Automatic rule', ...asked.map((n) => `after ${amount(n)} answers`), 'yes among the last', 'Existing dictionary'],
    all.map((r) => [
      r.name, points(r.review[0]!.known), ...asked.map((n) => {
        const row = at(r, n);
        return `${points(row.known)} (${signed(row.gain.value)})${row.answers < n ? ' \\*' : ''}`;
      }), points(r.review.at(-1)!.yes / r.review.at(-1)!.answers), points(r.audit.known),
    ]),
  )}
${short.length === 0 ? '' : `\n\\* There was nothing more to ask: ${listOf(short.map((r) => `${r.name} after ${amount(r.review.at(-1)!.answers)} answers`))}.\n`}
On average, 100 answers added ${points(mean(all.map((r) => at(r, 100).gain.value)))} of 100 words, 500 added ${points(mean(all.map((r) => at(r, 500).gain.value)))}, and 2,000 added ${points(mean(all.map((r) => at(r, 2000).gain.value)))}. ${say(
    middle(all.filter((r) => r.text.trainWords < 35_000).map((r) => at(r, 2000).gain.value)) > middle(all.filter((r) => r.text.trainWords >= 35_000).map((r) => at(r, 2000).gain.value)),
    'The shorter\nthe text, the more an answer is worth.',
  )} "Yes among the last" is the share of yes, of 100, among all answers of the longest review.`;
}

function endings(all: readonly Judged[]): string {
  const learnt = all.flatMap(({ name, endings: found }) => (found ? [{ name, before: found.before, lessons: found.lessons }] : []));
  const without = all.filter((r) => !r.endings);
  const sizes = learnt[0]!.lessons.map(({ forms }) => forms);
  const lessonsOf = (forms: number) => learnt.map(({ name, lessons }) => ({ name, ...lessons.find((lesson) => lesson.forms === forms)! }));
  const tableOf = (forms: number): string => {
    const lessons = lessonsOf(forms);
    const ahead = lessons.filter((l) => l.ahead.low > 0).length;
    const behind = lessons.filter((l) => l.ahead.high < 0).length;
    return `### At most ${forms} forms of each word

${table(
      ['Language', 'Words taught', 'Answers it took', 'Teaching added', 'Single words would have added', 'Difference', 'Words the text does not have', 'of these doubtful'],
      lessons.map((l) => [
        l.name, String(l.words), amount(answersOf(l)), signed(l.gain.value), signed(l.gainInstead.value), signedWithRange(l.ahead), amount(l.newForms), amount(l.doubtful),
      ]),
    )}

On average teaching added ${points(mean(lessons.map((l) => l.gain.value)))} of 100 words for ${amount(Math.round(mean(lessons.map(answersOf))))} answers, and the same number of single words ${points(mean(lessons.map((l) => l.gainInstead.value)))}.
Teaching was clearly better in ${ahead} of ${lessons.length} languages, clearly worse in ${behind}, and too close to call in the others.`;
  };
  return `## 4. What does teaching endings add?

**This is a simulation too.** After 500 answers, a few common words are taught with their forms, for example in Turkish
${exampleLesson('tr')}. The words were chosen by a rule before anything was measured
([taught.json](taught.json)). The program then proposes other words with the same endings, row by row, and the existing
dictionary says which are right and crosses out single forms. When the program offers to accept the rest together,
that is done. Each row and each crossed-out form counts as one answer. "Doubtful" are new words that the existing
dictionary does not accept.

${sizes.map(tableOf).join('\n\n')}

${say(mean(lessonsOf(8).map((l) => l.gain.value)) < 0.03, 'The effect on a single text is small.')} Endings also bring in correct words that this text does not happen to have;
those only pay off in other texts, and the unseen text here is a short one.${without.length === 0 ? '' : ` ${listOf(without.map(({ name }) => name))} ${without.length > 1 ? 'are' : 'is'} missing here
because the linguists did not note which forms belong to one word.`}`;
}

/** "ev" with "evi", "evde" and "evin" */
function exampleLesson(tag: string): string {
  const { word, forms } = taught[tag]![0]!;
  return `"${word}" with ${listOf(forms.slice(0, 3).map((form) => `"${form}"`))}`;
}

const answersOf = ({ rows, crossedOut }: LessonResult): number => rows + crossedOut;

function reportCard(all: readonly LanguageResult[]): string {
  const truth = (r: LanguageResult, card: CardCheck): number => (card.answers === 0 ? r.automatic.known : r.review!.find(({ answers }) => answers === card.answers)!.known);
  const find = (r: LanguageResult, how: CardCheck['how'], answers: number): CardCheck | undefined => r.cards.find((card) => card.how === how && card.answers === answers);
  const off = (r: LanguageResult, card: CardCheck | undefined): string => (card ? `${points(card.estimate.value)} (${signed(card.estimate.value - truth(r, card))})` : points(null));
  const errors = (how: CardCheck['how']): number[] => all.flatMap((r) => r.cards.filter((card) => card.how === how).map((card) => card.estimate.value - truth(r, card)));
  const [one, separate] = [errors('one text'), errors('separate texts')];
  const furthest = by(all, (r) => Math.abs(find(r, 'one text', 0)!.estimate.value - r.automatic.known)).at(-1)!;
  const promised = all.flatMap((r) => (r.forecast ? [{ name: r.name, ...r.forecast }] : []));
  const missed = promised.map((p) => p.forecast - p.estimateLater);
  const describe = (values: readonly number[]): string =>
    `${points(mean(values.map(Math.abs)))} of 100 away from the truth on average, and too high in ${values.filter((v) => v > 0).length} of ${values.length} cases`;
  return `## 5. Is the report card right?

The report card in the program says how many words of 100 a dictionary will know, before anybody has tried it. It is
made from the same text as the dictionary, by holding back a part. Here it stands against what the dictionary really
knew in the unseen text. In brackets: how much too high (+) or too low (−) it was.

${table(
    ['Language', 'Truth', 'Report card, one text', 'Report card, separate texts', 'Truth after 500 answers', 'Report card, one text'],
    all.map((r) => [
      r.name, points(r.automatic.known), off(r, find(r, 'one text', 0)), off(r, find(r, 'separate texts', 0)),
      points(r.review?.find(({ answers }) => answers === 500)?.known), off(r, find(r, 'one text', 500)),
    ]),
  )}

With everything in one text, the report card was ${describe(one)}.
The furthest off was ${furthest.name}: it said ${points(find(furthest, 'one text', 0)!.estimate.value)} and the truth was ${points(furthest.automatic.known)}. Where the treebank says which text
each sentence comes from, the texts were also put in separately. Then it was ${describe(separate)}.
An unseen text on other subjects, or by other writers, can always turn out harder than the report card says.

The report card also says what twice as much text would bring. To check that, a dictionary was grown from half of the
text, and what it promised was compared with the report card for the whole text:

${table(
    ['Language', 'Half of the text', 'Promised for twice as much', 'What it came to', 'Difference'],
    promised.map((p) => [p.name, points(p.estimate), points(p.forecast), points(p.estimateLater), signed(p.forecast - p.estimateLater)]),
  )}

On average the promise was ${points(Math.abs(mean(missed)))} of 100 too ${mean(missed) < 0 ? 'low' : 'high'}, and never more than ${points(Math.max(0, ...missed))} too high.${
    promised.length === all.length ? '' : ` ${listOf(all.filter((r) => !r.forecast).map(({ name }) => name))} had too little text for one.`}
The formula for this promise was chosen with these same texts, so with others it may be further off.`;
}

function existing({ languages: all, references: others }: Results): string {
  const rows = [...all.filter(isJudged), ...others].map(({ name, audit }) => ({ name, ...audit }));
  const count = (grade: AuditResult['grade']): number => rows.filter((row) => row.grade === grade).length;
  const graded = rows.filter(({ grade }) => grade !== 'not-enough-text');
  const belowCaught = graded.filter((row) => row.known >= 0.9 && row.caught < 0.85);
  const wellKept = others.map(({ audit }) => audit);
  const corrected = rows.filter((row) => row.asShipped !== null);
  const isReference = (name: string): boolean => others.some((other) => other.name === name);
  const grown = all.filter(isJudged).filter((r) => r.automatic.known >= r.audit.known);
  return `## 6. How do existing dictionaries do on the same texts?

The same test for Hunspell dictionaries that people already use, in real Hunspell. The last ${others.length}
are widely used languages, only here to show what well-kept dictionaries reach.

${table(
    ['Language', 'Words in the text', 'Known', 'One-letter mistakes noticed', 'Grade it would get'],
    rows.map((row) => [
      `${row.name}${isReference(row.name) ? ' (for comparison)' : ''}`, amount(row.words), withRange(row.known, row.range), points(row.caught), GRADES[row.grade],
    ]),
  )}

Spellseed calls a dictionary *strong* when it knows 97 of 100 words and notices 90 of 100 mistakes, and *usable* from 90
and 85. Of the ${graded.length} existing dictionaries tried on enough text, ${count('strong')} would be strong, ${count('usable')} usable and ${count('draft')} drafts.${
    belowCaught.length === 0 ? '' : `
${listOf(belowCaught.map(({ name }) => name))} would miss "usable" only because of the mistakes ${belowCaught.length > 1 ? 'they do' : 'it does'} not notice.`}
${say(count('strong') + count('usable') > graded.length / 2 && wellKept.every(({ grade }) => grade === 'usable'), `Most dictionaries that people already use are at least usable by these limits. *Strong* is strict: none of the
${others.length} well-kept ones got there on these texts, and the furthest was ${points(0.97 - Math.min(...wellKept.map(({ known }) => known)))} of 100 words short. We see no reason to change the limits.`)} ${
    grown.length === 0 ? 'No dictionary grown without any checking\nknew as many words as the existing one.' : `Grown without any checking,\nthe dictionary for ${listOf(grown.map(({ name }) => name))} knew as many words as the existing one.`}
${corrected.length === 0 ? '' : `
**Corrected dictionaries.** Each group of endings in a Hunspell dictionary begins with the number of its rules. Where
that number is too small, Hunspell silently ignores many endings. We corrected such numbers, and nothing else, before
using the dictionary: ${listOf(corrected.map((row) => `${row.name} (as it is handed out, it knows ${points(row.asShipped)})`))}.
`}
A dictionary that knows few words of these texts is also a weak judge in parts 3 and 4: it says no to words that a
speaker would accept.`;
}

const GRADES: Record<AuditResult['grade'], string> = { strong: 'strong', usable: 'usable', draft: 'draft', 'not-enough-text': 'too little text' };

function defaults({ languages: all, references: others }: Results): string {
  const tried = all.filter((r) => r.defaults.length > 0);
  const average = (pick: (row: DefaultsRow) => boolean) => {
    const rows = tried.map((r) => r.defaults.find(pick)!);
    const today = tried.map((r, i) => r.defaults.find((row) => row.per100 === rows[i]!.per100 && isDefault(row))!);
    const wrong = rows.map((row) => row.mistakes / row.accepted);
    return {
      known: mean(rows.map((row) => row.known)), times: mean(rows.map((row, i) => row.accepted / today[i]!.accepted)),
      wrong: mean(wrong), worst: Math.max(...wrong),
    };
  };
  const { defaults: grid } = tried[0]!;
  const [rates, minCounts, suspicions] = [grid.map((row) => row.per100), grid.map((row) => row.minCount), grid.map((row) => row.maxSuspicion)].map((values) => [...new Set(values)]) as [number[], number[], number[]];
  const cells = (pick: (row: DefaultsRow) => boolean): string[] => {
    const found = average(pick);
    return [points(found.known), `× ${found.times.toFixed(2)}`, perThousand(found.wrong), perThousand(found.worst)];
  };
  const head = ['Known, of 100', 'Words accepted', 'Mistakes in 1,000 accepted words', 'in the worst language'];
  const perThousand = (share: number): string => (share * 1000).toFixed(1);
  const star = (value: number, today: number): string => `${value}${value === today ? ' (today)' : ''}`;
  const seen = [...all, ...others].filter((r) => r.seen.length > 0);
  const judged = seen.filter((r) => r.seen.every((row) => row.accepted !== null));
  const withMarks = [...all, ...others].filter((r) => r.marked !== null);
  const markedShare = (i: number): number => total(withMarks.map((r) => r.seen[i]!.marked)) / total(withMarks.map((r) => r.seen[i]!.words));
  return `## 7. Are the settings of the automatic rule good?

By default a word is accepted when it was ${RULE}
(a "suspicion" of at most ${autoMaxSuspicion} on a scale from 0 to 1). These are averages over ${tried.length} languages, with 1 and 3 mistakes planted per 100 words. Choosing
settings is not a test, so this part uses the development part of the treebanks and not the unseen test part.
"Words accepted" says how many times as many words get in as today.

How often must a word be seen?

${table(
    ['Mistakes per 100 words', 'Seen at least', ...head],
    rates.flatMap((per100) => minCounts.map((minCount) => [
      String(per100), star(minCount, autoMinCount), ...cells((row) => row.per100 === per100 && row.minCount === minCount && row.maxSuspicion === autoMaxSuspicion),
    ])),
  )}

How odd may it look?

${table(
    ['Mistakes per 100 words', 'Suspicion at most', ...head],
    rates.flatMap((per100) => suspicions.map((maxSuspicion) => [
      String(per100), star(maxSuspicion, autoMaxSuspicion), ...cells((row) => row.per100 === per100 && row.minCount === autoMinCount && row.maxSuspicion === maxSuspicion),
    ])),
  )}

Without planting anything: of the words that did not look odd, how many are accepted by the existing dictionary (average
of ${judged.length} languages), and how many did the linguists always mark as mistakes (${listOf(withMarks.map(({ name }) => name))} together)?

${table(
    ['Seen in the text', 'Accepted by the existing dictionary, of 100', 'Marked as mistakes'],
    [0, 1, 2, 3].map((i) => [
      ['once', 'twice', 'three times', 'more often'][i]!, points(mean(judged.map((r) => r.seen[i]!.accepted! / r.seen[i]!.words))),
      partOf(total(withMarks.map((r) => r.seen[i]!.marked)), total(withMarks.map((r) => r.seen[i]!.words))),
    ]),
  )}

${seenTwice(tried)}

${say(markedShare(1) > markedShare(2), 'Two reasons for caution. People make some mistakes more easily than others, so real ones come back sooner than planted\nones: in the table before this section, linguists had marked more of the words seen twice than of those seen three times. And')}
these texts do not have the mistakes of a machine that read printed pages, which make the same mistake again and
again, nor pages that were copied from one another.`;
}

/** With more words than this, the same slip happens twice by chance more and more often. */
const LONG_TEXT = 100_000;

/** The one change of the settings that would matter, language by language, and what we think of it. */
function seenTwice(tried: readonly LanguageResult[]): string {
  const rows = tried.map((r) => {
    const change = (per100: number) => {
      const [twice, today] = [2, autoMinCount].map((minCount) =>
        r.defaults.find((row) => row.per100 === per100 && row.minCount === minCount && row.maxSuspicion === autoMaxSuspicion)!) as [DefaultsRow, DefaultsRow];
      return { gain: twice.known - today.known, before: today.mistakes / today.accepted, after: twice.mistakes / twice.accepted };
    };
    return { name: r.name, words: r.text.trainWords, few: change(1), many: change(3) };
  });
  const perThousand = (share: number): string => (share * 1000).toFixed(1);
  const [short, long] = [rows.filter(({ words }) => words < LONG_TEXT), rows.filter(({ words }) => words >= LONG_TEXT)];
  const fromTo = (of: typeof rows, rate: 'few' | 'many'): string =>
    `${perThousand(mean(of.map((row) => row[rate].before)))} to ${perThousand(mean(of.map((row) => row[rate].after)))}`;
  const gains = rows.map(({ few }) => few.gain);
  const noWorse = (['few', 'many'] as const).every((rate) => mean(short.map((row) => row[rate].after)) <= mean(short.map((row) => row[rate].before)));
  const worse = (['few', 'many'] as const).every((rate) => mean(long.map((row) => row[rate].after)) > mean(long.map((row) => row[rate].before)));
  return `### Twice instead of three times?

This is the one change that would matter. Known words of 100, and mistakes in 1,000 accepted words:

${table(
    ['Language', 'Words of text', 'Known', 'Mistakes, 1 planted per 100 words', 'Mistakes, 3 planted per 100 words'],
    rows.map(({ name, words, few, many }) => [
      name, amount(words), signed(few.gain), `${perThousand(few.before)} to ${perThousand(few.after)}`, `${perThousand(many.before)} to ${perThousand(many.after)}`,
    ]),
  )}

${say(Math.min(...gains) > 0, `Taking in words that were seen twice helped in every language, by ${points(Math.min(...gains))} to ${points(Math.max(...gains))} of 100 words, ${points(mean(gains))} on average.`)}
${say(noWorse, `In the ${short.length} texts of less than ${amount(LONG_TEXT)} words, the dictionary did not get less clean by it on average: mistakes in 1,000
accepted words went from ${fromTo(short, 'few')}, and from ${fromTo(short, 'many')} where three times as many were planted.`)}
${say(worse, `In the ${long.length} longer texts they went up, from ${fromTo(long, 'few')} and from ${fromTo(long, 'many')}: the longer a text, the more often the same
slip happens twice.`)} So "seen twice" is the better setting for a carefully written text of less than ${amount(LONG_TEXT)}
words, and "three times" the safer one for longer texts, and for all whose origin nobody knows. How odd a word may look
makes little difference in these texts.`;
}

function isDefault({ minCount, maxSuspicion }: DefaultsRow): boolean {
  return minCount === autoMinCount && maxSuspicion === autoMaxSuspicion;
}

function sources(): string {
  const link = ({ repository, commit }: { repository: string; commit: string }): string => `[${repository.split('/')[1]!.replace(/_/g, ' ')}](https://github.com/${repository}/tree/${commit})`;
  return `## Texts and dictionaries

None of them are part of this repository. The benchmark downloads them, always the same version, and checks every file.
The texts come from the [Universal Dependencies](https://universaldependencies.org) treebanks, whose makers also decided long ago which part
is for growing and which for testing.

${table(
    ['Language', 'Family', 'Script', 'How words are built', 'Text', 'Kind of text', 'Licence of the text', 'Dictionary', 'Licence of the dictionary'],
    languages.map(({ name, family, script, words, treebank, judge }) => [
      name, family, script, words, `${link(treebank)} ${treebank.release}`, treebank.genre, treebank.licence, judge ? link(judge) : 'none', judge?.licence ?? '',
    ]),
    9,
  )}

For comparison: ${listOf(references.map(({ name, treebank, judge }) => `${name} (${link(treebank)}, ${treebank.licence}; ${link(judge)}, ${judge.licence})`))}.`;
}
