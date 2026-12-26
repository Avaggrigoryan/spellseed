import { batch, useSignal } from '@preact/signals';
import { ENOUGH_CHECKED, ENOUGH_RIGHT, type Pattern, type PatternMember, type Project } from '@spellseed/core';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { formatPercent, t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker, type ChangeLabel } from '../../../state/index.ts';
import { Button, focusSoon, Notice, Progress, UserText } from '../../../ui/index.ts';
import type { FormRow, PatternFacts, PatternRows } from '../../../worker/endings.ts';
import { undoStep } from '../steps.ts';
import { BulkList } from './BulkList.tsx';
import { changePattern } from './change.ts';
import { AT_ONCE, checkingOf } from './checking.ts';
import { Facts } from './Facts.tsx';
import { FormGrid } from './FormGrid.tsx';
import { Members } from './Members.tsx';
import { OpWord } from './OpWord.tsx';
import { backIn, toMember, withMembers } from './patterns.ts';

interface Props {
  project: Project;
  pattern: Pattern;
  facts: PatternFacts | undefined;
}

/** The words that may behave like the one that was taught, and what they were found to do. */
export function PatternView({ project, pattern, facts }: Props) {
  const { language } = project;
  const { base } = pattern.example;
  return (
    <>
      <p class="taught-forms">
        {pattern.name !== base && <UserText language={language}>{base}</UserText>}
        {pattern.ops.map((op, index) => (
          <OpWord key={index} language={language} op={op} base={base} />
        ))}
      </p>
      <Facts pattern={pattern} facts={facts} />
      <Alike project={project} pattern={pattern} />
      <Members project={project} pattern={pattern} />
    </>
  );
}

function Alike({ project, pattern }: Omit<Props, 'facts'>) {
  const { language } = project;
  const { id, example } = pattern;
  const checking = checkingOf(id);
  const help = useId();
  const box = useRef<HTMLElement>(null);
  /** How many were accepted last, the step that was, and all answers after it. */
  const checked = useSignal<{ count: number; step: ChangeLabel; members: PatternMember[] } | null>(null);
  const patternNow = (project: Project | null) => project?.patterns.find((other) => other.id === id);
  const { error } = useLive(
    () => {
      const asked = patternNow(store.project.value);
      return asked ? { pattern: asked, now: checking.now.value, passed: checking.passed.value } : null;
    },
    async (asked) => {
      const found = await worker.call('patternRows', { id, now: asked.now, passed: asked.passed, count: AT_ONCE });
      const now = patternNow(store.project.peek());
      if (now) checking.receive({ ...found, asked }, now);
    },
  );
  useLayoutEffect(() => checking.follow(pattern), [pattern]);

  const answer = checking.answer.value;
  // The last answer, unless it is about other forms.
  const found = answer?.asked.pattern.ops === pattern.ops ? answer : null;
  // Every change of the project is asked about, but only another answer brings other words.
  const isCurrent = found?.asked.pattern.members === pattern.members;
  const isAbout = isCurrent && found!.asked.now === checking.now.value && found!.asked.passed === checking.passed.value;
  const rows = checking.rowsOf(pattern);
  // Without those that have been answered since. Nothing waits for the next answer that can be known now.
  const left = found ? Math.max(rows.length, found.candidates + found.asked.pattern.members.length - pattern.members.length) : 0;
  // Together with what it says about the next ones.
  const saved = (rows.length > 0 || isAbout) && checked.value?.members === pattern.members ? checked.value : null;
  const markOf = (row: FormRow) => checking.markOf(row, pattern, project);
  const out = rows.filter((row) => markOf(row).out).length;
  const theirs = <UserText language={language} size="plain">{example.base}</UserText>;

  const toFirstRow = () => focusSoon(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
    return box.current?.querySelector<HTMLElement>('[data-at="0/0"]') ?? box.current;
  }, { preventScroll: true });
  const accept = () => {
    const next = withMembers(pattern, rows.map((row) => toMember(row, markOf(row))));
    // Together. Otherwise the worker is first asked about the new answers with the words from before.
    batch(() => {
      const step: ChangeLabel = { key: 'endings.stepCheck', values: { count: rows.length } };
      changePattern(id, next, step, rows.flatMap((row) => backIn(row, markOf(row))));
      checked.value = { count: rows.length, step, members: next.members };
      checking.next(next);
    });
    toFirstRow();
  };

  if (error.value) {
    return <Notice kind="problem"><p>{t('endings.failed', { reason: error.value.message })}</p></Notice>;
  }
  return (
    <>
      <section class="alike" ref={box} tabIndex={-1} aria-labelledby={`${help}-title`}>
        <h2 id={`${help}-title`}>{tx('endings.alike', { word: theirs })}</h2>
        <div class="row" role="status">
          {saved && (
            <>
              <p>{t(rows.length > 0 ? 'endings.saved' : 'endings.savedLast', { count: saved.count })}</p>
              <Button kind="quiet" icon="undo" onClick={() => undoStep(saved.step)}>{t('common.undo')}</Button>
            </>
          )}
        </div>
        {rows.length > 0 ? (
          <>
            <div id={help} class="alike-help">
              <p>{tx('endings.gridHelp', { word: theirs })}</p>
              <p class="soft small">
                {t('endings.gridKey')} <span class="with-keyboard">{t('endings.gridKeys')}</span>
              </p>
            </div>
            <FormGrid
              language={language}
              pattern={pattern}
              rows={rows}
              markOf={markOf}
              onMark={(row, mark) => checking.mark(row, mark, pattern, project)}
              describedBy={help}
            />
            <div class="row">
              <Button kind="primary" icon="check" onClick={accept}>
                {out === rows.length
                  ? t('endings.leave', { count: out })
                  : out > 0
                    ? t('endings.acceptAndLeave', { count: rows.length - out, out })
                    : t('endings.accept', { count: rows.length })}
              </Button>
              <Button
                kind="quiet"
                onClick={() => {
                  checking.pass(pattern);
                  toFirstRow();
                }}
              >
                {t('endings.others')}
              </Button>
            </div>
            <p class="soft small">
              {t('endings.alikeCount', { count: left })} {t('endings.leaveHint')}
            </p>
          </>
        ) : !isAbout ? (
          <Progress label={t('endings.looking')} />
        ) : left > 0 ? (
          <div class="row">
            <p>{t('endings.nonePassed', { count: left })}</p>
            <Button onClick={() => checking.passedBack()}>{t('endings.passedBack', { count: left })}</Button>
          </div>
        ) : (
          <p class="reading">{t('endings.noneLeft')}</p>
        )}
      </section>
      {found && left > rows.length && <Rest project={project} pattern={pattern} found={found} isWaiting={!isCurrent} />}
    </>
  );
}

/** The likely ones among the rest, all at once, when what was checked speaks for it. */
function Rest({ project, pattern, found, isWaiting }: Omit<Props, 'facts'> & { found: PatternRows; isWaiting: boolean }) {
  const looking = useSignal(false);
  const looked = pattern.members.filter(({ via }) => via !== 'bulk');
  const right = looked.filter(({ verdict, except }) => verdict === 'yes' && except.length === 0).length;
  // The advice may be from before the last answers. Then some of its words have one by now.
  const answered = new Set(pattern.members.map(({ word }) => word));
  const members = found.bulk?.members.filter(({ word }) => !answered.has(word)) ?? [];
  const count = members.length;
  return (
    <section class="rest">
      <h2>{t('endings.bulkTitle')}</h2>
      {looked.length < ENOUGH_CHECKED ? (
        <p class="reading">{t('endings.bulkSoon', { done: looked.length, needed: ENOUGH_CHECKED })}</p>
      ) : right < looked.length * ENOUGH_RIGHT ? (
        <p class="reading">{t('endings.bulkNot', { checked: looked.length, right })}</p>
      ) : count === 0 ? (
        isWaiting ? <Progress label={t('endings.looking')} /> : <p class="reading progress-room">{t('endings.bulkNone')}</p>
      ) : (
        <>
          <p class="reading">{t('endings.bulk', { checked: looked.length, share: formatPercent(right / looked.length, 0), count })}</p>
          <p class="reading">{t('endings.bulkHonest')}</p>
          <div class="row">
            <Button
              onClick={() => changePattern(pattern.id, withMembers(pattern, members), { key: 'endings.stepBulk', values: { count } })}
            >
              {t('endings.bulkAccept', { count })}
            </Button>
            <Button kind="quiet" onClick={() => (looking.value = true)}>{t('endings.bulkShow')}</Button>
          </div>
        </>
      )}
      {looking.value && <BulkList project={project} pattern={pattern} members={members} onClose={() => (looking.value = false)} />}
    </section>
  );
}
