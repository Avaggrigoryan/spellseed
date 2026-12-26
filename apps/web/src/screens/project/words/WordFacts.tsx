import type { LanguageSettings, Project, SuspicionReason } from '@spellseed/core';
import { locale, t, tx } from '../../../i18n/index.ts';
import { UserText } from '../../../ui/index.ts';
import type { WordCard } from '../../../worker/word-cards.ts';
import { answerOn } from './answers.ts';

/** What speaks for asking about a word, or how it got where it is, and the sentences it stands in. */
export function WordFacts({ project, card }: { project: Project; card: WordCard }) {
  const isAsked = card.standing === 'open' || card.standing === 'later';
  return (
    <>
      <section class="word-why">
        <h3>{t(isAsked ? 'words.why' : 'words.about')}</h3>
        <ul>
          {reasonsOf(project, card).map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
        <DecidedBy project={project} card={card} />
      </section>
      <Sentences project={project} card={card} />
    </>
  );
}

/** The sentences a word stands in. */
export function Sentences({ project: { language, sources }, card }: { project: Project; card: WordCard }) {
  const isWithoutTexts = sources.length === 0 || sources.some(({ text }) => text === undefined);
  if (card.count === 0 || (card.sentences.length === 0 && !isWithoutTexts)) return null;
  return (
    <section class="word-sentences">
      <h3>{t('words.sentences')}</h3>
      {card.sentences.length === 0 && <p>{t('words.noSentences')}</p>}
      {card.sentences.map(({ source, before, word, after }, index) => (
        <figure key={index}>
          <blockquote>
            <UserText language={language} block>
              {before}
              <mark>{word}</mark>
              {after}
            </UserText>
          </blockquote>
          <figcaption class="soft small">{tx('words.sentenceFrom', { source: <bdi translate={false}>{source}</bdi> })}</figcaption>
        </figure>
      ))}
    </section>
  );
}

function reasonsOf(project: Project, { standing, count, reasons }: WordCard) {
  const { autoAccept, autoMinCount } = project.review;
  const said = reasons.map((reason) => reasonText(reason, project.language));
  switch (standing) {
    case 'auto':
      return [t('words.isAuto')];
    case 'ending':
      return [t('words.isEnding')];
    case 'parts':
      return [t('words.isParts')];
    default:
      if (count === 0) return [t('words.isAdded')];
      if (reasons.some(({ kind }) => kind !== 'maybe-name')) return said;
      if (!autoAccept) return [...said, t('words.whyRuleOff')];
      return [...said, count < autoMinCount ? t('words.whyRare', { count: autoMinCount }) : t('words.whySmall')];
  }
}

function reasonText(reason: SuspicionReason, language: LanguageSettings) {
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  switch (reason.kind) {
    case 'near-common':
      return tx('words.whyNear', { word: theirs(reason.word), count: reason.count });
    case 'odd-letters':
      return tx('words.whyOddLetters', { letters: theirs(reason.letters) });
    case 'mixed-script':
      return t('words.whyMixedScript');
    case 'repeated-letter':
      return tx('words.whyRepeated', { letters: theirs(reason.letters) });
    case 'seen-once':
      return t('words.whyOnce');
    case 'one-source':
      return t('words.whyOneSource');
    case 'maybe-name':
      return t('words.whyName');
    case 'looks-foreign':
      return t('words.whyForeign', { language: new Intl.DisplayNames(locale.value, { type: 'language' }).of(reason.tag) ?? reason.tag });
  }
}

/** Who decided, when that was kept, and what a merge left as a note. */
function DecidedBy({ project, card }: { project: Project; card: WordCard }) {
  const { by, at, note } = answerOn(project, card) ?? {};
  const name = <bdi translate={false}>{by}</bdi>;
  return (
    <>
      {by && <p class="soft">{at ? tx('words.decidedBy', { name, date: showDate(at) }) : tx('words.decidedByName', { name })}</p>}
      {note && <p dir="auto" translate={false}>{note}</p>}
    </>
  );
}

export function showDate(day: string): string {
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(time) ? day : new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(time);
}
