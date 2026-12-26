import { useSignal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store } from '../../../state/index.ts';
import { announce, Button, UserText } from '../../../ui/index.ts';
import type { ForeignScript, LetterFacts, OddLetter } from '../../../worker/letters.ts';
import { answerOn, asWritten } from '../words/answers.ts';
import { recordMany } from '../words/record.ts';
import { Counting } from './counting.ts';
import { Examples, Glyph } from './Glyph.tsx';
import { Cells } from './MachineView.tsx';
import { MeantForm } from './MeantForm.tsx';
import { scriptName, visible } from './names.ts';

/** Whether a word that was open when the letters were counted has got its answer since then. */
function isSettled(word: string): boolean {
  const project = store.project.value!;
  const verdict = answerOn(project, asWritten(project, word))?.verdict;
  return verdict === 'yes' || verdict === 'no';
}

/** The same for letters: they belong to the language now, or all words with them have got their answer. */
const areSettled = (letters: readonly string[], open: readonly string[]): boolean =>
  letters.every((letter) => store.project.value!.language.knownLetters?.includes(letter)) || (open.length > 0 && open.every(isSettled));

interface Props {
  project: Project;
  facts: LetterFacts;
  /** The words may be written in another way by now. */
  isOutdated: boolean;
}

/** The letters that need an answer, before all the others that do not. */
export function Unusual({ project, facts, isOutdated }: Props) {
  const { mainScript, rareFrom } = facts;
  // What has been answered goes at once. Later, the same button of the next letter would come under the hand.
  const isCounting = useContext(Counting).value;
  const foreign = facts.foreign.filter(({ letters, open }) => !isCounting || !areSettled(letters, open));
  const odd = facts.odd.filter(({ char, open }) => !isCounting || !areSettled([char], open));
  return (
    <section class="stack" aria-labelledby="unusual">
      <h2 id="unusual" class="letters-heading">
        {t('letters.unusualTitle')}
      </h2>
      {odd.length + foreign.length === 0 ? (
        <p class="reading">{rareFrom === null ? t('letters.nothingUnusual') : t('letters.nothingUnusualYet', { count: rareFrom })}</p>
      ) : (
        <ul class="ruled">
          {foreign.map((group) => (
            <li key={group.script}>
              <ForeignRow project={project} group={group} isOutdated={isOutdated} />
            </li>
          ))}
          {odd.map((info) => (
            <li key={info.char}>
              <OddRow project={project} info={info} mainScript={mainScript} isOutdated={isOutdated} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function confirm(letters: readonly string[]): void {
  const { language } = store.project.value!;
  store.edit(
    { set: { language: { ...language, knownLetters: [...new Set([...(language.knownLetters ?? []), ...letters])] } } },
    { key: 'letters.stepBelongs', values: { letters: letters.slice(0, 5).map(visible).join(' ') } },
  );
  announce(t('letters.belongsDone'));
}

interface RowProps {
  project: Project;
  letters: string[];
  glyph: ComponentChildren;
  says: ComponentChildren;
  examples: string[];
  words: number;
  /** Those of the words that nobody has decided about. */
  open: string[];
  isOutdated: boolean;
  /** Only one letter can have been meant to be one other. */
  meant?: { char: string; guess?: string | undefined };
  /** Digits are no part of words, so no word can be kept out because of them. */
  canLeaveOut?: boolean;
  children?: ComponentChildren;
}

function Row({ project, letters, glyph, says, examples, words, open, isOutdated, meant, canLeaveOut = true, children }: RowProps) {
  const asking = useSignal<'meant' | 'out' | null>(null);
  const isCounting = useContext(Counting);
  const leaveOut = () => {
    // Not those that have got an answer since the letters were counted: all of them, when somebody presses twice.
    const left = isCounting.value ? open.filter((word) => !isSettled(word)) : open;
    if (left.length === 0) return;
    recordMany('no', left.map((word) => asWritten(project, word)), {
      key: 'letters.stepLeaveOut',
      values: { count: left.length, letters: letters.slice(0, 5).map(visible).join(' ') },
    });
    announce(t('letters.leftOut', { count: left.length }));
  };
  return (
    <div class="odd-letter">
      {glyph}
      <div class="stack">
        <p>{says}</p>
        <Examples words={examples} chars={letters} language={project.language} />
        {children}
        {asking.value === null && (
          <div class="row odd-actions">
            {canLeaveOut && <Button onClick={() => confirm(letters)}>{t('letters.belongs', { count: letters.length })}</Button>}
            {meant && (
              <Button onClick={() => (asking.value = 'meant')}>
                {meant.guess ? tx('letters.meantGuess', { letter: <UserText language={project.language} size="plain">{meant.guess}</UserText> }) : t('letters.meant')}
              </Button>
            )}
            {canLeaveOut && (
              <Button kind="quiet" onClick={() => (asking.value = 'out')}>
                {t('letters.leaveOut')}
              </Button>
            )}
          </div>
        )}
        {asking.value === 'meant' && <MeantForm project={project} char={meant!.char} meant={meant!.guess} onDone={() => (asking.value = null)} />}
        {asking.value === 'out' && (
          <div class="stack effect">
            <p>
              {t('letters.leaveOutBody', { count: open.length })}{' '}
              {open.length < words && t('letters.leaveOutDecided', { count: words - open.length })}
            </p>
            <div class="row">
              <Button kind="primary" disabled={isOutdated} onClick={leaveOut}>
                {t('letters.leaveOutWords', { count: open.length })}
              </Button>
              <Button onClick={() => (asking.value = null)}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ForeignRow({ project, group, isOutdated }: { project: Project; group: ForeignScript; isOutdated: boolean }) {
  const { script, letters, words, examples, open } = group;
  const [first, ...more] = letters;
  return (
    <Row
      project={project}
      letters={letters}
      glyph={<Glyph char={first!} language={project.language} />}
      says={t('letters.foreign', { count: words, script: scriptName(script) })}
      examples={examples}
      words={words}
      open={open}
      isOutdated={isOutdated}
      {...(more.length === 0 && { meant: { char: first! } })}
    />
  );
}

function OddRow({ project, info, mainScript, isOutdated }: { project: Project; info: OddLetter; mainScript: string | undefined; isOutdated: boolean }) {
  const { char, script, words, examples, issue, meant, open } = info;
  const isTwin = issue === 'look-alike' && mainScript !== undefined && script !== mainScript && script !== 'Zyyy';
  const theirs = (letter: string) => (
    <strong>
      <UserText language={project.language} size="plain">
        {letter}
      </UserText>
    </strong>
  );
  const says =
    issue === 'rare'
      ? t('letters.rare', { count: words })
      : issue === 'digit'
        ? tx('letters.digit', { count: words, digit: theirs(char), letter: theirs(meant!) })
        : isTwin
          ? tx('letters.twin', { count: words, script: scriptName(script), own: scriptName(mainScript), letter: theirs(meant ?? char) })
          : tx('letters.printed', { count: words, letter: theirs(meant ?? char) });
  return (
    <Row
      project={project}
      letters={[char]}
      glyph={<Glyph char={char} language={project.language} />}
      says={says}
      examples={examples}
      words={words}
      open={open}
      isOutdated={isOutdated}
      meant={{ char, guess: meant }}
      canLeaveOut={issue !== 'digit'}
    >
      {isTwin && examples[0] && <Cells word={examples[0]} main={mainScript} language={project.language} />}
    </Row>
  );
}
