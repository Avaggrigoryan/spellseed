import { batch, useSignal } from '@preact/signals';
import { differenceKey, openDifferences, type Difference, type DifferenceChoice, type Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { chooseFile, mergeProjectFile, saveAsFile } from '../../../state/files.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { pageWord } from '../../../state/page-word.ts';
import { Button, ButtonLink, Checkbox, Empty, PlaceHead, Progress, UserText } from '../../../ui/index.ts';
import { undo } from '../steps.ts';
import { keysOn, setKeysOn, useKeys } from '../words/keys.ts';
import { Sentences } from '../words/WordFacts.tsx';
import { headingOf, optionsOf, Sides, Subject } from './Question.tsx';
import { originsOf, settle, type Origin } from './settle.ts';
import './differences.css';

type Said = { word: string } | { count: number } | null;

const wordOf = (difference: Difference | undefined) =>
  difference?.kind === 'word' || difference?.kind === 'member' ? difference.word : undefined;

/** Settles, one after the other, what merged copies disagree about. */
export function Differences({ project }: { project: Project }) {
  const all = project.differences ?? [];
  const open = openDifferences(project);
  /** Put off in this sitting. They stay open for the project. */
  const passed = useSignal<ReadonlySet<string>>(new Set());
  const said = useSignal<Said>(null);
  const waiting = open.filter((difference) => !passed.value.has(differenceKey(difference)));
  const difference = waiting[0];
  const options = difference ? optionsOf(project, difference) : [];
  const word = wordOf(difference);
  const last = store.canUndo.value;

  useEffect(() => {
    pageWord.value = word ?? null;
  }, [word]);
  useEffect(() => () => void (pageWord.value = null), []);

  const choose = (choice: DifferenceChoice) => {
    if (!difference) return;
    batch(() => {
      settle([[difference, choice]], word === undefined ? { key: 'differences.stepOther' } : { key: 'differences.stepWord', values: { word } });
      said.value = word === undefined ? { count: 1 } : { word };
    });
  };
  const takeAll = ({ choices }: Origin) =>
    batch(() => {
      settle(choices, { key: 'differences.stepMany', values: { count: choices.length } });
      said.value = { count: choices.length };
    });
  const pass = () => {
    if (!difference) return;
    batch(() => {
      passed.value = new Set(passed.value).add(differenceKey(difference));
      said.value = null;
    });
  };
  const back = () => {
    undo();
    said.value = null;
  };

  useKeys({
    ...Object.fromEntries(options.map(({ choice }, index) => [String(index + 1), () => choose(choice)])),
    l: pass,
    u: back,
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
          {said.value && <SaidText project={project} said={said.value} />}{' '}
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
        {said.value && (
          <p class="ask-last">
            <span><SaidText project={project} said={said.value} /></span>
            <Button kind="quiet" icon="undo" onClick={back}>{t('common.undo')}</Button>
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

function SaidText({ project, said }: { project: Project; said: NonNullable<Said> }): ComponentChildren {
  if ('word' in said) return tx('differences.saidWord', { word: <Theirs project={project}>{said.word}</Theirs> });
  return said.count === 1 ? t('differences.saidOther') : t('differences.saidMany', { count: said.count });
}

/** The sentences the word stands in: often they settle the question by themselves. */
function InTexts({ project, word }: { project: Project; word: string }) {
  const asked = useSignal(word);
  useEffect(() => {
    asked.value = word;
  }, [word]);
  const card = useLive(() => store.project.value && asked.value, (wanted) => worker.call('wordCard', { word: wanted }));
  const found = card.value.value;
  // The button that takes over everything is below. It waits for the first sentences. Later the last ones keep the room for the next.
  if (!found) return card.error.value ? null : <div class="in-texts-wait" hidden />;
  return (
    <div data-hidden={found.word !== word || undefined}>
      <Sentences project={project} card={found} />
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
