import { useSignal } from '@preact/signals';
import { lowerCase, titleCase, type LanguageSettings } from '@spellseed/core';
import { useEffect, useId, useLayoutEffect, useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { errorText } from '../../../state/errors.ts';
import { worker } from '../../../state/index.ts';
import { CrossButton, UserText } from '../../../ui/index.ts';
import type { LookedUp } from '../../../worker/calls/try.ts';
import type { Place } from './marked-text.ts';

interface Props {
  place: Place;
  language: LanguageSettings;
  takesFocus: boolean;
  /** The person chose another word for this place. */
  onReplace: (word: string) => void;
  onAdd: (word: string) => void;
  /** `isLeaving`: the person has already gone on to something else, which keeps the focus. */
  onClose: (isLeaving: boolean) => void;
}

/** What one can do about a word that is not in the list. Lies beside the word. */
export function WordPopover({ place, language, takesFocus, onReplace, onAdd, onClose }: Props) {
  const { word, sentenceStart, mark } = place;
  const element = useRef<HTMLDivElement>(null);
  const id = useId();
  const found = useSignal<LookedUp | null>(null);
  const failure = useSignal<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    worker.call('lookUp', { word, sentenceStart }, { signal: abort.signal }).then(
      (answer) => (found.value = answer),
      (error: unknown) => !abort.signal.aborted && (failure.value = errorText(error)),
    );
    return () => abort.abort();
  }, []);

  useLayoutEffect(() => {
    const popover = element.current!;
    // Beside the word, but never outside the page. In physical pixels, so that it works in both directions.
    const page = popover.offsetParent!.getBoundingClientRect();
    const line = mark.getClientRects()[0] ?? mark.getBoundingClientRect();
    const start = language.direction === 'rtl' ? line.right - popover.offsetWidth : line.left;
    popover.style.left = `${Math.max(0, Math.min(start - page.left, page.width - popover.offsetWidth))}px`;
    popover.style.top = `${line.bottom - page.top + 6}px`;
  }, [found.value]);
  // Before the answer it is as high as it usually becomes. So the page moves at once, and not under the hand later on.
  useLayoutEffect(() => element.current!.scrollIntoView({ block: 'nearest' }), []);

  // Not only at first: a word that was clicked shows this as well, and F7 leads into it from there.
  useLayoutEffect(() => {
    if (takesFocus) element.current!.focus();
  }, [takesFocus]);

  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose(false);
    };
    const onPointerDown = ({ target }: PointerEvent) => {
      if (target instanceof Element && !element.current!.contains(target) && !target.matches('.try-box')) onClose(true);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  });

  const { similar = [], spellings = [], refused } = found.value ?? {};
  const small = spellings.find((spelling) => spelling === lowerCase(spelling, language.casing));
  const title = spellings.find((spelling) => spelling === titleCase(spelling, language.casing));
  return (
    <div
      class="try-popover"
      data-waiting={(!found.value && !failure.value) || undefined}
      role="dialog"
      aria-labelledby={`${id}-word`}
      aria-describedby={`${id}-about`}
      ref={element}
      tabIndex={-1}
      onFocusOut={({ relatedTarget }) => {
        if (relatedTarget instanceof Element && !element.current?.contains(relatedTarget)) onClose(true);
      }}
    >
      <div class="try-popover-head">
        <p id={`${id}-word`} class="try-popover-word">
          <UserText language={language} size="plain">
            {word}
          </UserText>
        </p>
        <CrossButton onClick={() => onClose(false)} />
      </div>
      <div id={`${id}-about`}>
        {failure.value ? (
          <p>{t('common.unexpected', { reason: failure.value })}</p>
        ) : (
          <p>{t(refused ? 'try.refusedBefore' : found.value && spellings.length === 0 ? 'try.tooLong' : 'try.notListed')}</p>
        )}
        {found.value ? (
          <p class="soft small">{t(similar.length > 0 ? 'try.similar' : 'try.noSimilar')}</p>
        ) : (
          !failure.value && <p class="try-popover-wait soft small">{t('try.lookingUp')}</p>
        )}
      </div>
      {similar.length > 0 && (
        <ul class="try-words">
          {similar.map((other) => (
            <li key={other}>
              <button type="button" class="try-word" onClick={() => onReplace(other)}>
                <UserText language={language} size="plain">
                  {other}
                </UserText>
              </button>
            </li>
          ))}
        </ul>
      )}
      {spellings.length > 0 && (
        <div class="try-popover-add">
          {spellings.map((spelling) => (
            <button type="button" class="button-quiet" key={spelling} onClick={() => onAdd(spelling)}>
              <span>
                {tx('try.add', {
                  word: (
                    <UserText language={language} size="plain">
                      {spelling}
                    </UserText>
                  ),
                })}
              </span>
            </button>
          ))}
          {small && title && small !== title && <p class="soft small">{t('try.capitals', { title, small })}</p>}
        </div>
      )}
    </div>
  );
}
