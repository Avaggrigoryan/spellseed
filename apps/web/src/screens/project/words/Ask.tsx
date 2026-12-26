import { useSignal } from '@preact/signals';
import { passesWith, type Project } from '@spellseed/core';
import type { ComponentChildren, Ref } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { Button, Squiggle, TextField, UserText } from '../../../ui/index.ts';
import type { WordCard } from '../../../worker/word-cards.ts';
import { answerOn, readWord, rightCapitals } from './answers.ts';
import { keysOn } from './keys.ts';
import type { Answer } from './record.ts';

interface Props {
  project: Project;
  card: WordCard;
  onAnswer: (answer: Answer) => void;
  /** Whether the field for writing the right word is open. The one around knows, because a key opens it too. */
  writing: boolean;
  onWriting: (open: boolean) => void;
  withKeys?: boolean;
}

/** Two clicks within so many milliseconds are one double click, on nearly every computer. */
const DOUBLE_CLICK = 400;

/** The likely right word, when one is known. */
export function likelyWord({ word, reasons }: WordCard): string | undefined {
  const near = reasons.find((reason) => reason.kind === 'near-common');
  return near && near.word !== word ? near.word : undefined;
}

/** One word, very large, and the ways to answer. The buttons stay the same ones from word to word, and so does the focus. */
export function Ask({ project, card, onAnswer, writing, onWriting, withKeys = false }: Props) {
  const { language } = project;
  const { word } = card;
  const decision = answerOn(project, card);
  const verdict = decision?.verdict;
  const accepted = verdict === 'yes' ? decision!.word : undefined;
  const otherCase = accepted && accepted !== word ? accepted : card.otherCase;
  const isKnown = verdict ? verdict === 'yes' : !['open', 'later', 'no'].includes(card.standing);
  const likely = likelyWord(card) ?? rightCapitals(project, card);
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  const key = (letter: string) => (withKeys ? <Key>{letter}</Key> : null);

  const since = useRef(0);
  useLayoutEffect(() => void (since.current = performance.now()), [word]);
  /** The second half of a double click would be an answer about the next word, which has come under the hand by then. */
  const answer = (given: Answer) => ({ detail, timeStamp }: MouseEvent) => {
    if (detail < 2 || timeStamp - since.current > DOUBLE_CLICK) onAnswer(given);
  };

  return (
    <div class="ask">
      <p class="ask-word">
        <UserText language={language} size="word">
          <Squiggle key={word} known={isKnown}>{word}</Squiggle>
        </UserText>
      </p>
      <p class="soft ask-times"><Times card={card} /></p>
      <div class="ask-answers">
        <Button icon="check" pressed={accepted === word} onClick={answer({ verdict: 'yes', word })}>
          {t('words.yes')}
          {key('Y')}
        </Button>
        <Button icon="cross" pressed={verdict === 'no'} onClick={answer({ verdict: 'no', word })}>
          {t('words.no')}
          {key('N')}
        </Button>
        <Button pressed={verdict === 'later'} onClick={answer({ verdict: 'later', word })}>
          {t('words.later')}
          {key('L')}
        </Button>
      </div>
      <div class="ask-more">
        {otherCase && (
          <Button pressed={accepted === otherCase} onClick={answer({ verdict: 'yes', word, as: otherCase })}>
            <span>{tx('words.yesWritten', { word: theirs(otherCase) })}</span>
          </Button>
        )}
        {likely && (
          <Button pressed={decision?.fix === likely} onClick={answer({ verdict: 'fix', word, fix: likely })}>
            <span>{tx('words.should', { word: theirs(likely) })}</span>
          </Button>
        )}
        <button type="button" class="button-quiet" aria-expanded={writing} onClick={() => onWriting(!writing)}>
          {t('words.write')}
          {key('E')}
        </button>
      </div>
      {writing && <Write key={word} project={project} card={card} onAnswer={onAnswer} onClose={() => onWriting(false)} />}
    </div>
  );
}

/** Shown on the button for eyes; the list of keys below says it to everybody. */
function Key({ children }: { children: ComponentChildren }) {
  return keysOn.value ? <kbd aria-hidden="true" translate={false}>{children}</kbd> : null;
}

function Times({ card: { count, sources } }: { card: WordCard }) {
  if (count === 0) return <>{t('words.notInTexts')}</>;
  if (count === 1 || sources === 0) return <>{t('words.times', { count })}</>;
  return <>{t('words.timesIn', { times: count, count: sources })}</>;
}

/** Free entry of the right word. The likely one stands there already, marked, so that Enter takes it and typing replaces it. */
function Write({ project, card, onAnswer, onClose }: Pick<Props, 'project' | 'card' | 'onAnswer'> & { onClose: () => void }) {
  const { language } = project;
  const { word, otherCase } = card;
  const text = useSignal(answerOn(project, card)?.fix ?? likelyWord(card) ?? rightCapitals(project, card) ?? word);
  const error = useSignal<'words.writeNotAWord' | 'words.writeSame' | null>(null);
  const input: Ref<HTMLInputElement> & { current: HTMLInputElement | null } = useRef(null);

  useLayoutEffect(() => {
    const before = document.activeElement;
    input.current!.focus();
    input.current!.select();
    // Whoever came here with the keyboard goes on where they were.
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const fix = readWord(text.value, language);
    if (!fix) error.value = 'words.writeNotAWord';
    else if (fix === word) error.value = 'words.writeSame';
    // In these capitals the word passes too, so it does not stay out.
    else if (fix === otherCase || passesWith(word, fix, language.casing)) onAnswer({ verdict: 'yes', word, as: fix });
    else onAnswer({ verdict: 'fix', word, fix });
  };

  return (
    <form
      class="ask-write"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
    >
      <TextField
        label={t('words.writeLabel')}
        hint={tx('words.writeHint', { word: <UserText language={language} size="plain">{word}</UserText> })}
        error={error.value ? t(error.value) : undefined}
        user={{ lang: language.tag, dir: language.direction }}
        value={text.value}
        onValue={(value) => {
          text.value = value;
          error.value = null;
        }}
        inputRef={input}
      />
      <div class="row">
        <Button kind="primary" type="submit">{t('words.writeDo')}</Button>
        <Button kind="quiet" onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}
