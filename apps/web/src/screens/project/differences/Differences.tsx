import { batch, useSignal } from '@preact/signals';
import { differenceKey, openDifferences, type Difference, type DifferenceChoice, type Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { chooseFile, mergeProjectFile, saveAsFile } from '../../../state/files.ts';
import { store, useLive, worker, type ChangeLabel } from '../../../state/index.ts';
import { pageWord } from '../../../state/page-word.ts';
import { Button, ButtonLink, Checkbox, Empty, PlaceHead, Progress, UserText } from '../../../ui/index.ts';
import { undo } from '../steps.ts';
import { keysOn, setKeysOn, useKeys } from '../words/keys.ts';
import { Sentences } from '../words/WordFacts.tsx';
import { headingOf, optionsOf, Sides, Subject } from './Question.tsx';
import { originsOf, settle, type Choices, type Origin } from './settle.ts';
import './differences.css';

type Said = { word: string } | { count: number };

const wordOf = (difference: Difference | undefined) =>
  difference?.kind === 'word' || difference?.kind === 'member' ? difference.word : undefined;

/** Settles, one after the other, what merged copies disagree about. */
export function Differences({ project }: { project: Project }) {
  const all = project.differences ?? [];
  const open = openDifferences(project);
  /** Put off in this sitting. They stay open for the project. */
  const passed = useSignal<ReadonlySet<string>>(new Set());
  /** What was settled last, and the step that was. */
  const said = useSignal<{ what: Said; step: ChangeLabel } | null>(null);
  const waiting = open.filter((difference) => !passed.value.has(differenceKey(difference)));
  const difference = waiting[0];
  const options = difference ? optionsOf(project, difference) : [];
  const word = wordOf(difference);
  const last = store.canUndo.value;
  // As long as it is the last thing that happened: “Undo” stands beside it.
  const news = said.value?.step === last ? said.value?.what : undefined;

  // The page of text looks for it as soon as somebody unfolds it, which can be at any time.
  useLayoutEffect(() => {
    pageWord.value = word ?? null;
  }, [word]);
  useLayoutEffect(() => () => void (pageWord.value = null), []);

  const take = (choices: Choices, step: ChangeLabel, what: Said) =>
    batch(() => {
      settle(choices, step);
      said.value = { what, step };
    });
  const choose = (choice: DifferenceChoice) => {
    if (!difference) return;
    if (word === undefined) take([[difference, choice]], { key: 'differences.stepOther' }, { count: 1 });
    else take([[difference, choice]], { key: 'differences.stepWord', values: { word } }, { word });
  };
  const takeAll = ({ choices }: Origin) =>
    take(choices, { key: 'differences.stepMany', values: { count: choices.length } }, { count: choices.length });
  const pass = () => {
    if (!difference) return;
    batch(() => {
      passed.value = new Set(passed.value).add(differenceKey(difference));
      said.value = null;
    });
  };
  useKeys({
    ...Object.fromEntries(options.map(({ choice }, index) => [String(index + 1), () => choose(choice)])),
    l: pass,
    u: undo,
  });

  if (all.length === 0) {
    return (
      <>
        <PlaceHead title={t('differences.title')}>{t('differences.emptyBody')}</PlaceHead>
        <Empty title={t('differences.emptyTitle')}>
          <div class="row">
            <Button onClick={() => chooseFile('.spellseed', (file) => void mergeProjectFile(file))}>{t('shell.menuMerge')}</Button>
          </div>
        </Empty>
      </>
    );
  }

  return (
    <>
      <PlaceHead title={t('differences.title')}>
        {last?.key === 'shell.mergeStep' ? t('shell.mergeConflicts', last.values) : t('differences.intro')} {t('differences.introUndo')}
      </PlaceHead>
      <div class="differences">
        <Progress label={t('differences.progress', { settled: all.length - open.length, count: all.length })} share={1 - open.length / all.length} />
        <p class="visually-hidden" role="status">
          {news && <SaidText project={project} said={news} />}{' '}
          {difference && tx('differences.nowAsked', { what: word === undefined ? headingOf(difference) : <Theirs project={project}>{word}</Theirs> })}
        </p>
        {difference ? (
          <section class="ask-frame" aria-labelledby="difference-title">
            <h2 id="difference-title">{headingOf(difference)}</h2>
            <Subject project={project} difference={difference} />
            <Sides options={options} onChoose={choose} />
            <div class="row">
              <Button kind="quiet" onClick={pass}>{t('differences.skip')}</Button>
            </div>
          </section>
        ) : (
          <Finish left={open.length} onBack={() => (passed.value = new Set())} />
        )}
        {news && (
          <p class="ask-last">
            <span><SaidText project={project} said={news} /></span>
            <Button kind="quiet" icon="undo" onClick={undo}>{t('common.undo')}</Button>
          </p>
        )}
        {word !== undefined && <InTexts project={project} word={word} />}
        {open.length > 1 && <AllAtOnce origins={originsOf(open)} onTake={takeAll} />}
        {difference && <Keys sides={options.length} />}
      </div>
    </>
  );
}

function Theirs({ project, children }: { project: Project; children: string }) {
  return <UserText language={project.language} size="plain">{children}</UserText>;
}

function SaidText({ project, said }: { project: Project; said: Said }): ComponentChildren {
  if ('word' in said) return tx('differences.saidWord', { word: <Theirs project={project}>{said.word}</Theirs> });
  return said.count === 1 ? t('differences.saidOther') : t('differences.saidMany', { count: said.count });
}

/** The sentences the word stands in: often they settle the question by themselves. */
function InTexts({ project, word }: { project: Project; word: string }) {
  const asked = useSignal(word);
  useEffect(() => {
    asked.value = word;
  }, [word]);
  const answer = useLive(
    () => store.project.value && { word: asked.value },
    // Together with the question: the card has the word as it stands in the texts, perhaps with a capital letter.
    async (about) => ({ about: about.word, card: await worker.call('wordCard', about) }),
  );
  const { value: found } = answer.value;
  if (answer.error.value) return null;
  // Until the next sentences are there, the last ones keep their room.
  const isWaiting = found?.about !== word;
  return (
    <div class="in-texts" data-hidden={isWaiting || undefined}>
      {found && <Sentences project={project} card={found.card} />}
    </div>
  );
}

function AllAtOnce({ origins, onTake }: { origins: Origin[]; onTake: (origin: Origin) => void }) {
  if (origins.length === 0) return null;
  return (
    <section class="difference-rest">
      <h2>{t('differences.restTitle')}</h2>
      <p class="reading">{t('differences.restBody')}</p>
      <div class="row">
        {origins.map((origin) => (
          <Button key={origin.from ?? ''} onClick={() => onTake(origin)}>
            {origin.from === undefined
              ? t('differences.restHere', { count: origin.choices.length })
              : t('differences.restFile', { count: origin.choices.length, file: origin.from })}
          </Button>
        ))}
      </div>
    </section>
  );
}

function Finish({ left, onBack }: { left: number; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    // The button that was pressed last is gone, and with it the place on the page.
    if (document.activeElement === document.body) heading.current!.focus();
  }, []);
  return (
    <section class="finished">
      <h2 ref={heading} tabIndex={-1}>{left > 0 ? t('differences.passedTitle', { count: left }) : t('differences.doneTitle')}</h2>
      <p class="reading">{t(left > 0 ? 'differences.passedBody' : 'differences.doneBody')}</p>
      <div class="row">
        {left > 0 ? (
          <Button kind="primary" onClick={onBack}>{t('differences.passedBack')}</Button>
        ) : (
          <>
            <Button kind="primary" onClick={() => void saveAsFile()}>{t('shell.menuSave')}</Button>
            <ButtonLink href={href({ name: 'project', id: store.summary.value!.id, place: 'words' })}>{t('differences.doneWords')}</ButtonLink>
          </>
        )}
      </div>
    </section>
  );
}

function Keys({ sides }: { sides: number }) {
  const numbers = Array.from({ length: sides }, (_, index) => String(index + 1));
  return (
    <section class="key-list" aria-label={t('words.keys')}>
      {keysOn.value && (
        <ul>
          <li>{numbers.map((number) => <kbd key={number} translate={false}>{number}</kbd>)} {t('differences.keySide')}</li>
          <li><kbd translate={false}>L</kbd> {t('differences.keySkip')}</li>
          <li><kbd translate={false}>U</kbd> {t('differences.keyUndo')}</li>
        </ul>
      )}
      <Checkbox label={t('words.keysOn')} hint={t('words.keysOnHint')} checked={keysOn.value} onChecked={setKeysOn} />
    </section>
  );
}
