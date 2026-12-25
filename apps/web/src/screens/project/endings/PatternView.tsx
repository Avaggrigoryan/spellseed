import { batch, useSignal } from '@preact/signals';
import { ENOUGH_CHECKED, ENOUGH_RIGHT, type Pattern, type Project } from '@spellseed/core';
import { useEffect, useId, useRef } from 'preact/hooks';
import { formatPercent, t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Button, focusSoon, Notice, Progress, UserText } from '../../../ui/index.ts';
import type { PatternFacts, PatternRows } from '../../../worker/endings.ts';
import { undo } from '../steps.ts';
import { BulkList } from './BulkList.tsx';
import { changePattern } from './change.ts';
import { AT_ONCE, checkingOf } from './checking.ts';
import { Facts } from './Facts.tsx';
import { FormGrid } from './FormGrid.tsx';
import { Members } from './Members.tsx';
import { OpWord } from './OpWord.tsx';
import { toMember, withMembers } from './patterns.ts';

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
  const checked = useSignal(0);
  const known = useRef(pattern);
  const answer = useLive(
    () => store.project.value && { id, now: checking.now.value, passed: checking.passed.value, count: AT_ONCE },
    async (question) => {
      const found = await worker.call('patternRows', question);
      const now = store.project.peek()?.patterns.find((other) => other.id === id);
      // First the words, then the rest of the answer. Until then the page would say that none is left.
      if (now) checking.receive(found, now, question.now);
      return found;
    },
  );

  useEffect(() => {
    if (known.current === pattern) return;
    checking.follow(known.current, pattern);
    known.current = pattern;
    checked.value = 0;
  }, [pattern]);

  const found = answer.value.value;
  const rows = checking.rows.value;
  const out = rows.filter((row) => checking.markOf(row).out).length;
  const theirs = <UserText language={language} size="plain">{example.base}</UserText>;

  const toFirstRow = () => focusSoon(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
    return box.current?.querySelector<HTMLElement>('[data-at="0/0"]') ?? box.current;
  }, { preventScroll: true });
  const accept = () => {
    const next = withMembers(pattern, rows.map((row) => toMember(row, checking.markOf(row))));
    known.current = next;
    // Together. Otherwise the worker is first asked about the new answers with the words from before.
    batch(() => {
      changePattern(id, next, { key: 'endings.stepCheck', values: { count: rows.length } });
      checked.value = rows.length;
      checking.next(next);
    });
    toFirstRow();
  };

  if (answer.error.value) {
    return <Notice kind="problem"><p>{t('endings.failed', { reason: answer.error.value.message })}</p></Notice>;
  }
  return (
    <>
      <section class="alike" ref={box} tabIndex={-1} aria-labelledby={`${help}-title`}>
        <h2 id={`${help}-title`}>{tx('endings.alike', { word: theirs })}</h2>
        <div class="row" role="status">
          {checked.value > 0 && (
            <>
              <p>{t(rows.length > 0 ? 'endings.saved' : 'endings.savedLast', { count: checked.value })}</p>
              <Button kind="quiet" icon="undo" onClick={undo}>{t('common.undo')}</Button>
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
            <FormGrid language={language} pattern={pattern} rows={rows} markOf={checking.markOf} onMark={checking.mark} describedBy={help} />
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
              {found && t('endings.alikeCount', { count: found.candidates })} {t('endings.leaveHint')}
            </p>
          </>
        ) : !found || answer.busy.value ? (
          <Progress label={t('endings.looking')} />
        ) : found.candidates > 0 ? (
          <div class="row">
            <p>{t('endings.nonePassed', { count: found.candidates })}</p>
            <Button onClick={() => checking.passedBack()}>{t('endings.passedBack', { count: found.candidates })}</Button>
          </div>
        ) : (
          <p class="reading">{t('endings.noneLeft')}</p>
        )}
      </section>
      {found && found.candidates > rows.length && <Rest project={project} pattern={pattern} found={found} />}
    </>
  );
}

/** The likely ones among the rest, all at once, when what was checked speaks for it. */
function Rest({ project, pattern, found }: Omit<Props, 'facts'> & { found: PatternRows }) {
  const looking = useSignal(false);
  const looked = pattern.members.filter(({ via }) => via !== 'bulk');
  const right = looked.filter(({ verdict, except }) => verdict === 'yes' && except.length === 0).length;
  // An advice from before the last answers may name words that have one by now.
  const members = found.bulk?.checked === looked.length ? found.bulk.members : [];
  const count = members.length;
  return (
    <section class="rest">
      <h2>{t('endings.bulkTitle')}</h2>
      {looked.length < ENOUGH_CHECKED ? (
        <p class="reading">{t('endings.bulkSoon', { done: looked.length, needed: ENOUGH_CHECKED })}</p>
      ) : right < looked.length * ENOUGH_RIGHT ? (
        <p class="reading">{t('endings.bulkNot', { checked: looked.length, right })}</p>
      ) : count === 0 ? (
        <p class="reading">{t('endings.bulkNone')}</p>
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
