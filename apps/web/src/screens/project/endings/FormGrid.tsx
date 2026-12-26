import { useSignal } from '@preact/signals';
import { applyOp, type LanguageSettings, type Pattern } from '@spellseed/core';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { t } from '../../../i18n/index.ts';
import { UserText } from '../../../ui/index.ts';
import type { FormCell, FormRow } from '../../../worker/endings.ts';
import { OpWord } from './OpWord.tsx';
import type { RowMark } from './patterns.ts';

interface Props {
  language: LanguageSettings;
  pattern: Pattern;
  rows: FormRow[];
  markOf: (row: FormRow) => RowMark;
  onMark: (row: FormRow, mark: RowMark) => void;
  /** Id of the text that says how it works. */
  describedBy: string;
}

/**
 * Words and what the pattern makes of them. As a table when all forms fit side by side; otherwise each word is a
 * block with its forms below it, so that nothing has to be scrolled sideways. Arrow keys move in both.
 */
export function FormGrid({ language, pattern, rows, markOf, onMark, describedBy }: Props) {
  const box = useRef<HTMLDivElement>(null);
  /** Row and column of the one button that the Tab key stops at. Column 0 is the word itself. */
  const at = useSignal<[number, number]>([0, 0]);
  const [row, column] = at.value;
  const stopRow = Math.min(row, rows.length - 1);
  // A form that does not fit is no button, so the word itself takes its place.
  const stop = [stopRow, column > 0 && !rows[stopRow]?.forms[column - 1] ? 0 : column];
  /** What decides how much room it takes, in the language of the interface too. */
  const content = JSON.stringify([
    t('endings.word'), t('endings.rowOut'), pattern.example.base, pattern.ops, rows.map(({ word, forms }) => [word, forms.map((form) => form?.text)]),
  ]);

  useLayoutEffect(() => {
    const element = box.current!;
    const fit = () => {
      // Measured as a table each time: only that says whether it would fit. A table is lower, and a page that gets shorter
      // even for a moment is moved by Safari when somebody has scrolled down to its end.
      element.style.minBlockSize = `${element.offsetHeight}px`;
      delete element.dataset.stacked;
      if (element.scrollWidth > element.clientWidth) element.dataset.stacked = 'true';
      element.style.minBlockSize = '';
    };
    fit();
    let width = element.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      // Not at once: browsers call it an error when what is watched changes its size again while they tell of it.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [content]);

  const cellAt = (y: number, x: number) => box.current!.querySelector<HTMLElement>(`[data-at="${y}/${x}"]`);

  const onKeyDown = (event: KeyboardEvent) => {
    const place = (event.target as HTMLElement).dataset.at?.split('/').map(Number);
    if (!place || event.ctrlKey || event.metaKey || event.altKey) return;
    const [y, x] = place as [number, number];
    const forward = getComputedStyle(box.current!).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
    const target = {
      [forward]: [y, x + 1], [back]: [y, x - 1], ArrowDown: [y + 1, x], ArrowUp: [y - 1, x], Home: [y, 0], End: [y, pattern.ops.length],
    }[event.key] as [number, number] | undefined;
    if (!target) return;
    event.preventDefault();
    cellAt(...target)?.focus();
  };

  const toggle = (row: FormRow, column: number | null) => {
    const mark = markOf(row);
    if (column === null) return onMark(row, { ...mark, out: !mark.out });
    const off = new Set(mark.off);
    // Whoever says something about a form of the word means the word to belong. All forms of one that is left out are struck out.
    if (!off.delete(column) && !mark.out) off.add(column);
    onMark(row, { out: false, off });
  };

  const buttonProps = (y: number, x: number) => ({
    type: 'button' as const,
    'data-at': `${y}/${x}`,
    tabIndex: y === stop[0] && x === stop[1] ? 0 : -1,
    onFocus: () => (at.value = [y, x]),
  });

  return (
    <div class="form-grid-frame" ref={box} dir={language.direction}>
      <div class="form-grid" role="grid" aria-label={t('endings.grid')} aria-describedby={describedBy} onKeyDown={onKeyDown}>
        <div role="row" class="form-grid-head">
          <div role="columnheader">
            {t('endings.word')}
            <span class="form-note" data-hidden>{t('endings.rowOut')}</span>
          </div>
          {pattern.ops.map((op, index) => (
            <div role="columnheader" key={index}>
              {applyOp(pattern.example.base, op) !== null && <OpWord language={language} op={op} base={pattern.example.base} size="plain" />}
            </div>
          ))}
        </div>
        {rows.map((row, y) => {
          const { out, off } = markOf(row);
          return (
            <div role="row" key={row.word} class="form-grid-row" data-out={out || undefined}>
              <div role="rowheader">
                <button {...buttonProps(y, 0)} class="form-word" aria-pressed={!out} onClick={() => toggle(row, null)}>
                  <UserText language={language}>{row.word}</UserText>
                  {out && <span class="form-note">{t('endings.rowOut')}</span>}
                </button>
              </div>
              {row.forms.map((form, index) => (
                <div role="gridcell" key={index}>
                  {form ? (
                    <button
                      {...buttonProps(y, index + 1)}
                      class="form-cell"
                      data-standing={form.standing}
                      aria-pressed={!out && !off.has(index)}
                      onClick={() => toggle(row, index)}
                    >
                      <UserText language={language} size="plain">{form.text}</UserText>
                      <span class="visually-hidden">, {t(STANDING[form.standing])}</span>
                    </button>
                  ) : (
                    <span data-at={`${y}/${index + 1}`} tabIndex={-1} class="form-none">
                      <span aria-hidden="true">–</span>
                      <span class="visually-hidden">{t('endings.noSuchForm')}</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const STANDING = {
  seen: 'endings.cellSeen',
  guessed: 'endings.cellGuessed',
  refused: 'endings.cellRefused',
} as const satisfies Record<FormCell['standing'], string>;
