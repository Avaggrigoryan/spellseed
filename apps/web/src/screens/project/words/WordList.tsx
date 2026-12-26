import { batch, signal, useSignal } from '@preact/signals';
import type { Project, Verdict } from '@spellseed/core';
import { useEffect, useMemo } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { unexpectedText } from '../../../state/errors.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { announce, Button, LongList, Notice, Progress, SelectField, TextField, toast, UserText } from '../../../ui/index.ts';
import type { FoundWord, RowQuery, Standing, WordRow } from '../../../worker/word-rows.ts';
import { forStep } from '../steps.ts';
import { answerOn } from './answers.ts';
import { forget, recordMany } from './record.ts';
import { chosenIn, everythingIn, NOTHING, selectionIn, type Selection } from './selection.ts';
import { WordDialog } from './WordDialog.tsx';

const SHOWN = {
  all: 'words.showAll',
  open: 'words.showOpen',
  later: 'words.showLater',
  yes: 'words.showYes',
  auto: 'words.showAuto',
  ending: 'words.showEnding',
  parts: 'words.showParts',
  no: 'words.showNo',
} as const satisfies Record<RowQuery['standing'], string>;

const STANDING = {
  open: 'words.standingOpen',
  later: 'words.standingLater',
  yes: 'words.standingYes',
  auto: 'words.standingAuto',
  ending: 'words.standingEnding',
  parts: 'words.standingParts',
  no: 'words.standingNo',
} as const satisfies Record<Standing, string>;

const ANYTHING = { search: '', standing: 'all', order: 'often' } as const;
/** What the list shows. Kept while the project is open, so that one finds it as it was. */
const query = signal<RowQuery>({ ...ANYTHING, visit: 0 });
const selection = signal<Selection>(NOTHING);

/** Puts the list together anew. While somebody works in it, it stays as it is. */
function ask(change: Partial<Omit<RowQuery, 'visit'>>): void {
  const { visit, ...before } = query.peek();
  query.value = { ...before, ...change, visit: visit + 1 };
}

/** Asks for other words. What is no longer in sight should not be changed by a button that is. */
const askFor = (change: Partial<Omit<RowQuery, 'visit'>>): void =>
  batch(() => {
    ask(change);
    selection.value = NOTHING;
  });

/** Starts with all words, or with those of one kind. */
export const showWords = (standing: RowQuery['standing'] = 'all'): void => askFor({ ...ANYTHING, standing });

/** Rows fetched around those in view, so that slow scrolling never waits. */
const AROUND = 60;

export function WordList({ project, onAdd }: { project: Project; onAdd: () => void }) {
  // Whoever comes back finds what the answers have made of it.
  useMemo(() => askFor({}), []);
  const window = useSignal({ first: 0, last: 30 });
  const answer = useLive(
    () =>
      store.project.value && {
        project: store.project.value,
        query: query.value,
        from: Math.max(0, window.value.first - AROUND),
        count: window.value.last - window.value.first + 2 * AROUND,
        chosen: chosenIn(selection.value),
      },
    async ({ project: about, ...question }) => ({ about, asked: question.query, ...(await worker.call('wordRows', question)) }),
  );
  const opened = useSignal<string | null>(null);
  const found = answer.value.value;
  const { search, standing, order } = query.value;

  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(() => announce(t('words.found', { count: found.fitting })), 700);
    return () => clearTimeout(timer);
  }, [found?.fitting, search, standing]);

  if (answer.error.value) {
    return <Notice kind="problem"><p>{t('words.failed', { reason: answer.error.value.message })}</p></Notice>;
  }
  if (!found) return <Progress label={t('words.reading')} />;

  const every = Object.values(found.standings).reduce((sum, count) => sum + count, 0);
  const { asked } = found;
  const { all, isTicked, count, isEverything, toggle, words } = selectionIn(found, selection.value, project);

  const change = (verdict: Verdict | null, chosen: readonly FoundWord[]) => {
    if (verdict) recordMany(verdict, chosen);
    else if (forget(chosen) === 0) toast(t('words.forgotNothing'));
  };
  const changeSelected = async (verdict: Verdict | null) => {
    const before = selection.value;
    // At once, and with it the buttons, which take up room: on a slow computer the rest can take a while.
    selection.value = NOTHING;
    if (!all) return change(verdict, words());
    try {
      const allFound = await forStep(worker.call('wordsFound', { query: asked }));
      if (allFound) change(verdict, words(allFound));
    } catch (error) {
      if (selection.value === NOTHING) selection.value = before;
      toast(unexpectedText(error));
    }
  };

  return (
    <div class="word-list">
      <div class="word-list-tools">
        <TextField
          label={t('words.search')}
          hint={t('words.searchHint')}
          user={{ lang: project.language.tag, dir: project.language.direction }}
          value={search}
          onValue={(value) => askFor({ search: value })}
        />
        <SelectField
          label={t('words.show')}
          value={standing}
          onValue={(value) => askFor({ standing: value as RowQuery['standing'] })}
          options={Object.entries(SHOWN).map(([value, key]) => ({
            value,
            label: t(key, { count: value === 'all' ? every : found.standings[value as Standing] }),
          }))}
        />
        <SelectField
          label={t('words.order')}
          value={order}
          onValue={(value) => ask({ order: value as RowQuery['order'] })}
          options={[
            { value: 'often', label: t('words.orderOften') },
            { value: 'alphabet', label: t('words.orderAlphabet') },
            { value: 'odd', label: t('words.orderOdd') },
          ]}
        />
      </div>
      <div class="row word-list-count">
        <p data-focus-stop>
          <strong>
            {found.total === 0
              ? t('words.foundNone')
              : count > 0
                ? t('words.selected', { selected: count, count: found.total })
                : t('words.found', { count: found.fitting })}
          </strong>
        </p>
        {!isEverything && (
          <Button kind="quiet" onClick={() => (selection.value = everythingIn(found))}>
            {t('words.selectAll', { count: found.fitting })}
          </Button>
        )}
        {count > 0 && <Button kind="quiet" onClick={() => (selection.value = NOTHING)}>{t('words.clear')}</Button>}
        <Button kind="quiet" onClick={onAdd}>{t('words.add')}</Button>
      </div>
      {/* A new question starts at the top of its answer. Without words, the room stays: the answer comes late. */}
      <LongList<undefined>
        key={`${search}/${standing}/${order}`}
        label={t('words.list')}
        items={{ length: found.total }}
        keyOf={(_, index) => found.rows[index - found.from]?.word ?? `#${index}`}
        rowHeight={64}
        onView={(first, last) => (window.value = { first, last })}
      >
        {(_, index) => {
          const row = found.rows[index - found.from] && sinceThen(found.rows[index - found.from]!, found.about, project);
          return row && (
            <Row
              project={project}
              row={row}
              selected={isTicked(row)}
              onSelect={() => (selection.value = toggle(row))}
              onOpen={() => (opened.value = row.word)}
            />
          );
        }}
      </LongList>
      {count > 0 && (
        <div class="word-list-change" role="group" aria-label={t('words.selection')}>
          <Button icon="check" onClick={() => void changeSelected('yes')}>{t('words.accept', { count })}</Button>
          <Button icon="cross" onClick={() => void changeSelected('no')}>{t('words.refuse', { count })}</Button>
          <Button onClick={() => void changeSelected('later')}>{t('words.postpone', { count })}</Button>
          <Button kind="quiet" onClick={() => void changeSelected(null)}>{t('words.forget')}</Button>
        </div>
      )}
      {opened.value !== null && <WordDialog project={project} word={opened.value} onClose={() => (opened.value = null)} />}
    </div>
  );
}

/** A row after an answer that the worker has not counted yet. What stands there without the answer only the worker knows. */
export function sinceThen(row: WordRow, before: Project, now: Project): WordRow {
  if (before === now) return row;
  const said = answerOn(now, row);
  if (!said || said === answerOn(before, row)) return row;
  const { word, settling, count, apart } = row;
  return {
    word, settling, count,
    ...(apart && { apart }),
    standing: said.verdict,
    ...(said.verdict === 'yes' && said.word !== word && { as: said.word }),
    ...(said.fix !== undefined && { fix: said.fix }),
  };
}

interface RowProps {
  project: Project;
  row: WordRow;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}

function Row({ project, row: { word, as = word, count, standing, fix }, selected, onSelect, onOpen }: RowProps) {
  const theirs = (text: string) => <UserText language={project.language} size="plain">{text}</UserText>;
  return (
    <>
      <label class="choice word-row-select">
        <input type="checkbox" checked={selected} onChange={onSelect} aria-label={t('words.select', { word: as })} />
      </label>
      <button type="button" class="word-row-word" onClick={onOpen}>
        <UserText language={project.language}>{as}</UserText>
      </button>
      <span class="word-row-count">{count > 0 && t('words.count', { count })}</span>
      <span class="word-row-standing" data-standing={standing}>
        {fix ? tx('words.standingFix', { word: theirs(fix) }) : t(STANDING[standing])}
      </span>
    </>
  );
}
