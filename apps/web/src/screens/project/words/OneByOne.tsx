import { batch, untracked, useSignal, useSignalEffect } from '@preact/signals';
import type { Project, Verdict } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { direction, formatPercent, t, tx } from '../../../i18n/index.ts';
import { go, href, route } from '../../../router.ts';
import { store, useLive, worker, type ChangeLabel } from '../../../state/index.ts';
import { pageWord } from '../../../state/page-word.ts';
import { announce, Button, Notice, Progress, Squiggle, UserText } from '../../../ui/index.ts';
import type { NextCards, Similar } from '../../../worker/word-cards.ts';
import { undo, undoStep } from '../steps.ts';
import { answerOn, type Asked } from './answers.ts';
import { Ask } from './Ask.tsx';
import { Finished } from './Finished.tsx';
import { KeyList } from './KeyList.tsx';
import { useKeys } from './keys.ts';
import { record, recordMany, type Answer } from './record.ts';
import { Review, type Which } from './review.ts';
import { SimilarWords } from './SimilarWords.tsx';
import { WordFacts } from './WordFacts.tsx';

/** Cards kept at hand. An answer a second for ten seconds would have to go by before anybody waits. */
const AHEAD = 12;

export function OneByOne({ project }: { project: Project }) {
  const review: Review = useMemo(() => new Review(() => store.project.value!, () => next.isLatest()), []);
  // A word in the address was tapped on the page at the side.
  const asked = route.value.name === 'project' ? route.value.word : undefined;
  const waitsForAsked = useSignal(Boolean(asked));
  const next = useLive(
    () => (waitsForAsked.value || !store.project.value ? null : { which: review.which.value, skip: review.passed.value, count: AHEAD }),
    ({ which, skip, count }) => worker.call('nextWords', { which, skip, count }),
  );
  /** The last answer, and the step it was, unless it only said again what was said before. */
  const last = useSignal<{ answer: Answer; step: ChangeLabel | null } | null>(null);
  const writing = useSignal(false);
  const similar = useSignal<Similar | null>(null);
  /** The project after our own answer. Any other new decisions come from undo and the like. */
  const ours = useRef(project);
  const known = useRef(project);
  const ask = useRef<HTMLElement>(null);

  useSignalEffect(() => {
    const answer = next.value.value;
    untracked(() => {
      if (answer?.which === review.which.value) review.receive(answer.cards);
    });
  });

  // Subscribed, because that hears of each change at once. A signal effect waits for the next picture on the screen, and
  // two steps taken back before it would look like one, which leads to the wrong word.
  useLayoutEffect(() => store.project.subscribe((now) => {
    const before = known.current;
    if (!now) return;
    known.current = now;
    if (now === ours.current || now.decisions === before.decisions) return;
    batch(() => {
      if (review.follow(before, now)) writing.value = false;
      last.value = null;
    });
    freeAddress();
  }), []);
  // Nor does it name a word when the list is shown instead.
  useLayoutEffect(() => freeAddress, []);

  useEffect(() => {
    let wanted = true;
    const goOn = () => {
      if (wanted) waitsForAsked.value = false;
    };
    // It may also go out of the address before its card has come, with the browser's back button for example.
    if (!asked) return goOn();
    worker.call('wordCard', { word: asked }).then((card) => {
      if (!wanted) return;
      batch(() => {
        // The word on the screen can be tapped as well. Whoever writes about it then goes on with that.
        const isAnother = card.word !== review.current.peek()?.word;
        review.show(card);
        if (isAnother) {
          writing.value = false;
          last.value = null;
        }
        goOn();
      });
    }, goOn);
    return () => (wanted = false);
  }, [asked]);

  const card = review.current.value;
  // The page of text looks for it as soon as somebody unfolds it, which can be at any time.
  useLayoutEffect(() => {
    pageWord.value = card?.word ?? null;
  }, [card?.word]);
  useLayoutEffect(() => () => void (pageWord.value = null), []);

  const counts = next.value.value;

  const write = (open: boolean) => {
    writing.value = open;
    // Whoever writes means the word on the screen, not one that was tapped before and is still on its way.
    if (open) freeAddress();
  };

  /** Moves to another word. */
  const move = (step: () => void) => {
    batch(() => {
      writing.value = false;
      step();
    });
    freeAddress();
  };
  const forward = () => move(() => review.next());
  const back = () => move(() => review.back());
  const start = (which: Which) => move(() => review.start(which));

  const answer = (given: Answer) => {
    move(() => {
      const isNew = record(given, card!);
      ours.current = store.project.value!;
      last.value = { answer: given, step: isNew ? store.canUndo.value : null };
      review.next();
    });
    const others = given.verdict !== 'later' && card!.similar && withoutAnswer(store.project.value!, card!.similar);
    // A single one comes up by itself soon enough.
    if (others && others.words.length > 1) {
      similar.value = others;
      announce(t('words.similar', { count: others.words.length, letters: others.letters }));
    }
  };

  const answerSimilar = (verdict: Verdict, words: Asked[]) => {
    const answerThem = () => {
      recordMany(verdict, words);
      ours.current = store.project.value!;
      similar.value = null;
    };
    // The word on the screen may have its answer with them.
    if (!words.some(({ word }) => word === card?.word)) return batch(answerThem);
    move(() => {
      answerThem();
      review.next();
    });
  };

  /** A key answers only about a word that can be seen. When it cannot, the key brings it into view instead. */
  const onSight = (act: () => void) => () => {
    const element = ask.current!;
    if (isInView(element.querySelector('.ask-word')!)) return act();
    element.scrollIntoView({ block: 'nearest' });
    // Larger than the window: then the word comes first.
    if (!isInView(element.querySelector('.ask-word')!)) element.scrollIntoView({ block: 'start' });
    announce(t('words.nowInView'));
  };

  const isRtl = direction.value === 'rtl';
  useKeys(
    card
      ? {
          y: onSight(() => answer({ verdict: 'yes', word: card.word })),
          n: onSight(() => answer({ verdict: 'no', word: card.word })),
          l: onSight(() => answer({ verdict: 'later', word: card.word })),
          e: onSight(() => write(true)),
          u: undo,
          [isRtl ? 'ArrowRight' : 'ArrowLeft']: back,
          [isRtl ? 'ArrowLeft' : 'ArrowRight']: forward,
        }
      : { u: undo, [isRtl ? 'ArrowRight' : 'ArrowLeft']: back },
  );

  if (next.error.value) {
    return <Notice kind="problem"><p>{t('words.failed', { reason: next.error.value.message })}</p></Notice>;
  }
  if (!counts) return <Progress label={t('words.reading')} />;

  const which = review.which.value;
  const effect = <Effect counts={counts} which={which} onStart={start} />;
  const others = similar.value && withoutAnswer(project, similar.value);

  return (
    <div class="one-by-one">
      <p class="visually-hidden" role="status">
        {last.value && <Said project={project} answer={last.value.answer} />}{' '}
        {card && tx('words.nowAsked', { word: <Theirs project={project}>{card.word}</Theirs>, count: card.count })}
      </p>
      {which === 'later' && effect}
      {card ? (
        <>
          <section class="ask-frame" ref={ask} aria-labelledby="ask-title">
            <h2 id="ask-title">{t('words.ask')}</h2>
            <Ask
              project={project}
              card={card}
              onAnswer={answer}
              writing={writing.value}
              onWriting={write}
              withKeys
            />
          </section>
          {last.value && (
            <p class="ask-last">
              <Said key={last.value.answer.word} project={project} answer={last.value.answer} release />
              {last.value.step && (
                <Button kind="quiet" icon="undo" onClick={() => undoStep(last.value!.step!)}>{t('common.undo')}</Button>
              )}
            </p>
          )}
          {others && others.words.length > 0 && (
            <SimilarWords project={project} similar={others} onAnswer={answerSimilar} onClose={() => (similar.value = null)} />
          )}
          {/* What the answers are good for can wait below the question: on a small screen the word itself has to be in view. */}
          {which === 'open' && effect}
          <WordFacts project={project} card={card} />
          <div class="row word-moves">
            <Button kind="quiet" disabled={!review.canGoBack.value} onClick={back}>{t('words.previous')}</Button>
            <Button kind="quiet" onClick={forward}>{t('words.next')}</Button>
          </div>
          <KeyList />
        </>
      ) : review.isDone.value ? (
        <Finished
          which={which}
          hasPassed={review.passed.value.length > 0}
          open={counts.open}
          later={counts.later}
          left={counts.left}
          onGoOn={forward}
          onStart={start}
        />
      ) : (
        <Progress label={t('words.reading')} />
      )}
    </div>
  );
}

/** The address names a word until another one is on the screen. Otherwise the same word could not be tapped again. */
function freeAddress(): void {
  const now = route.peek();
  // Not when the address is about another project by now.
  if (now.name !== 'project' || now.id !== store.summary.peek()?.id || now.place !== 'words' || !now.word) return;
  go({ name: 'project', id: now.id, place: 'words' }, { replace: true });
}

/** Read before it is painted too: a word that takes more than the window counts when its beginning is there. */
function isInView(element: Element): boolean {
  const { top, bottom, height } = element.getBoundingClientRect();
  return top >= 0 && (bottom <= innerHeight || (height > innerHeight && top < innerHeight));
}

function Theirs({ project, children }: { project: Project; children: string }) {
  return <UserText language={project.language} size="plain">{children}</UserText>;
}

/** What the last answer did. With `release` the red line under an accepted word lets go. */
function Said({ project, answer, release = false }: { project: Project; answer: Answer; release?: boolean }) {
  const isIn = useSignal(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => (isIn.value = true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const theirs = (text: string) => <Theirs project={project}>{text}</Theirs>;
  if (answer.verdict === 'fix') return <span>{tx('words.saidFix', { word: theirs(answer.word), fix: theirs(answer.fix) })}</span>;
  const word = 'as' in answer && answer.as ? answer.as : answer.word;
  if (answer.verdict === 'no') return <span>{tx('words.saidNo', { word: theirs(word) })}</span>;
  if (answer.verdict === 'later') return <span>{tx('words.saidLater', { word: theirs(word) })}</span>;
  return <span>{tx('words.saidYes', { word: release ? <Squiggle known={isIn.value}>{theirs(word)}</Squiggle> : theirs(word) })}</span>;
}

const withoutAnswer = (project: Project, { letters, words }: Similar): Similar => ({
  letters,
  words: words.filter((each) => (answerOn(project, each)?.verdict ?? 'later') === 'later'),
});

/** So many words are put off by few people, and so many wait in few projects. With them the lines are as long as they get. */
const MANY = 1000;
const VERY_MANY = 100_000;

/** What the next answers are good for, in shares of the user's own text. */
function Effect({ counts, which, onStart }: { counts: NextCards; which: Which; onStart: (which: Which) => void }) {
  if (which === 'later') {
    return (
      <p class="words-effect">
        {t('words.nowLater')}{' '}
        <Button kind="quiet" onClick={() => onStart('open')}>{t('words.backToOpen')}</Button>
      </p>
    );
  }
  // The room of both lines is always there. What is below would move otherwise when the worker has counted, and just then
  // somebody may be about to press it.
  return (
    <div class="words-effect">
      <div class="turns">
        <NextAnswers {...counts.next} open={counts.open} isHidden={counts.next.answers === 0} />
        <NextAnswers answers={50} share={0} open={VERY_MANY} isHidden />
      </div>
      <div class="turns">
        {[counts.later, MANY].map((count, twin) => (
          <p key={twin} data-hidden={twin === 1 || count === 0 || undefined}>
            {t('words.putOff', { count })}{' '}
            <Button kind="quiet" onClick={() => onStart('later')}>{t('words.lookAtLater', { count })}</Button>
          </p>
        ))}
      </div>
    </div>
  );
}

function NextAnswers({ answers, share, open, isHidden }: NextCards['next'] & { open: number; isHidden: boolean }) {
  const isLittle = share < 0.001;
  const endings = (text: ComponentChildren) => (
    <a href={href({ name: 'project', id: store.summary.value!.id, place: 'endings' })}>{text}</a>
  );
  return (
    <p data-hidden={isHidden || undefined}>
      <strong>
        {isLittle
          ? t('words.nextAnswersFew', { count: answers })
          : t('words.nextAnswers', { count: answers, share: formatPercent(share, share < 0.1 ? 1 : 0) })}
      </strong>{' '}
      {t('words.waiting', { count: open })} {isLittle && tx('words.tryEndings', { link: endings })}
    </p>
  );
}
