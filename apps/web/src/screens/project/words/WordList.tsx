import { batch, signal, useSignal } from '@preact/signals';
import type { Project, Verdict } from '@spellseed/core';
import { useEffect } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { announce, Button, LongList, Notice, Progress, SelectField, TextField, toast, UserText } from '../../../ui/index.ts';
import type { RowQuery, Standing, WordRow } from '../../../worker/word-rows.ts';
import { forStep } from '../steps.ts';
import { forget, recordMany } from './record.ts';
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

export const ANYTHING: RowQuery = { search: '', standing: 'all', order: 'often' };
/** What the list shows. Kept while the project is open, so that one finds it as it was. */
export const query = signal(ANYTHING);

/** Either single words, or everything the question finds but for some. */
type Selection = { all: boolean; words: ReadonlySet<string> };
const NONE: Selection = { all: false, words: new Set() };

/** Rows fetched around those in view, so that slow scrolling never waits. */
const AROUND = 60;

export function WordList({ project, onAdd }: { project: Project; onAdd: () => void }) {
  const window = useSignal({ first: 0, last: 30 });
  const answer = useLive(
    () => store.project.value && { query: query.value, from: Math.max(0, window.value.first - AROUND), count: window.value.last - window.value.first + 2 * AROUND },
    (question) => worker.call('wordRows', question),
  );
  const selection = useSignal<Selection>(NONE);
  const opened = useSignal<string | null>(null);
  const found = answer.value.value;
  const { search, standing, order } = query.value;

  const ask = (change: Partial<RowQuery>) =>
    batch(() => {
      query.value = { ...query.value, ...change };
      // What is no longer in sight should not be changed by a button that is.
      if (!('order' in change)) selection.value = NONE;
    });

  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(() => announce(t('words.found', { count: found.total })), 700);
    return () => clearTimeout(timer);
  }, [found?.total, search, standing]);

  if (answer.error.value) {
    return <Notice kind="problem"><p>{t('words.failed', { reason: answer.error.value.message })}</p></Notice>;
  }
  if (!found) return <Progress label={t('words.reading')} />;

  const all = Object.values(found.standings).reduce((sum, count) => sum + count, 0);
  const { all: isAll, words } = selection.value;
  const selected = isAll ? found.total - words.size : words.size;
  const toggle = (word: string) => {
    const next = new Set(words);
    if (!next.delete(word)) next.add(word);
    selection.value = { all: isAll, words: next };
  };

  /** The words themselves. When everything is selected, only the worker has them all. */
  const chosen = async () => {
    if (!isAll) return [...words];
    return (await worker.call('wordsFound', { query: query.value })).filter((word) => !words.has(word));
  };
  const change = async (verdict: Verdict | null) => {
    const list = await forStep(chosen());
    if (!list) return;
    if (verdict) recordMany(verdict, list);
    else if (forget(list) === 0) toast(t('words.forgotNothing'));
    selection.value = NONE;
  };

  return (
    <div class="word-list">
      <div class="word-list-tools">
        <TextField
          label={t('words.search')}
          hint={t('words.searchHint')}
          user={{ lang: project.language.tag, dir: project.language.direction }}
          value={search}
          onValue={(value) => ask({ search: value })}
        />
        <SelectField
          label={t('words.show')}
          value={standing}
          onValue={(value) => ask({ standing: value as RowQuery['standing'] })}
          options={Object.entries(SHOWN).map(([value, key]) => ({
            value,
            label: t(key, { count: value === 'all' ? all : found.standings[value as Standing] }),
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
              : selected > 0
                ? t('words.selected', { selected, count: found.total })
                : t('words.found', { count: found.total })}
          </strong>
        </p>
        {found.total > 0 && selected < found.total && (
          <Button kind="quiet" onClick={() => (selection.value = { all: true, words: new Set() })}>
            {t('words.selectAll', { count: found.total })}
          </Button>
        )}
        {selected > 0 && <Button kind="quiet" onClick={() => (selection.value = NONE)}>{t('words.clear')}</Button>}
        <Button kind="quiet" onClick={onAdd}>{t('words.add')}</Button>
      </div>
      {found.total > 0 && (
        // A new question starts at the top of its answer.
        <LongList<undefined>
          key={`${search}/${standing}/${order}`}
          label={t('words.list')}
          items={{ length: found.total }}
          keyOf={(_, index) => index}
          rowHeight={64}
          onView={(first, last) => (window.value = { first, last })}
        >
          {(_, index) => {
            const row = found.rows[index - found.from];
            return (
              row && <Row project={project} row={row} selected={isAll !== words.has(row.word)} onSelect={() => toggle(row.word)} onOpen={() => (opened.value = row.word)} />
            );
          }}
        </LongList>
      )}
      {selected > 0 && (
        <div class="word-list-change" role="group" aria-label={t('words.selection')}>
          <Button icon="check" onClick={() => void change('yes')}>{t('words.accept', { count: selected })}</Button>
          <Button icon="cross" onClick={() => void change('no')}>{t('words.refuse', { count: selected })}</Button>
          <Button onClick={() => void change('later')}>{t('words.postpone', { count: selected })}</Button>
          <Button kind="quiet" onClick={() => void change(null)}>{t('words.forget')}</Button>
        </div>
      )}
      {opened.value !== null && <WordDialog project={project} word={opened.value} onClose={() => (opened.value = null)} />}
    </div>
  );
}

interface RowProps {
  project: Project;
  row: WordRow;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}

function Row({ project, row: { word, count, standing, fix }, selected, onSelect, onOpen }: RowProps) {
  const theirs = (text: string) => <UserText language={project.language} size="plain">{text}</UserText>;
  return (
    <>
      <label class="choice word-row-select">
        <input type="checkbox" checked={selected} onChange={onSelect} aria-label={t('words.select', { word })} />
      </label>
      <button type="button" class="word-row-word" onClick={onOpen}>
        <UserText language={project.language}>{word}</UserText>
      </button>
      <span class="word-row-count">{count > 0 && t('words.count', { count })}</span>
      <span class="word-row-standing" data-standing={standing}>
        {fix ? tx('words.standingFix', { word: theirs(fix) }) : t(STANDING[standing])}
      </span>
    </>
  );
}
