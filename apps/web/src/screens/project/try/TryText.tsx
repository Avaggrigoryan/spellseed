import { useSignal } from '@preact/signals';
import { passingSpellings, type Project } from '@spellseed/core';
import { useEffect, useId, useLayoutEffect, useRef } from 'preact/hooks';
import { formatNumber, t, tx } from '../../../i18n/index.ts';
import { errorText } from '../../../state/errors.ts';
import { store, worker } from '../../../state/index.ts';
import { AS_TYPED, announce, Button, Notice, Sheet, toast, UserText } from '../../../ui/index.ts';
import { asWritten, deciding } from '../words/answers.ts';
import { signature } from '../words/reviewer.ts';
import { MarkedText, type Findings, type Place } from './marked-text.ts';
import { WordPopover } from './WordPopover.tsx';
import './try-text.css';

/** What was written, by project. Kept as long as the page is open, so that a look at another place loses nothing. */
const drafts = new Map<string, string>();
/** More buttons than this would be a list to scroll, not one to look over. */
const SHOWN_WORDS = 60;
/** Readers hear the result when the person has stopped typing. */
const SPEAK_AFTER = 1200;

interface OpenWord {
  place: Place;
  /** Gets the focus back. */
  opener: HTMLElement;
  /** With the mouse one goes on writing, with the keyboard one wants to go into the popover. */
  takesFocus: boolean;
}

/** A box to write in, with a red line under every word the finished dictionary would not know. */
export function TryText({ project }: { project: Project }) {
  const { language } = project;
  const { id, texts } = store.summary.value!;
  const boxId = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const marked = useRef<MarkedText | null>(null);
  const speaking = useRef(0);
  const findings = useSignal<Findings | null>(null);
  const failure = useSignal<string | null>(null);
  const passage = useSignal<{ at: number; source: string } | null>(null);
  const open = useSignal<OpenWord | null>(null);

  useLayoutEffect(() => {
    box.current!.value = drafts.get(id) ?? '';
    marked.current = new MarkedText(box.current!, copy.current!, {
      language,
      check: (words) => worker.call('checkWords', { words }),
      onChecked: (found) => {
        failure.value = null;
        findings.value = found;
        clearTimeout(speaking.current);
        speaking.current = window.setTimeout(() => announce(resultText(found, language.name)), SPEAK_AFTER);
      },
      onError: (error) => (failure.value = errorText(error)),
    });
    return () => {
      clearTimeout(speaking.current);
      marked.current!.stop();
    };
  }, [language]);

  const checked = useRef(project);
  useEffect(() => {
    if (checked.current !== project) marked.current!.recheck();
    checked.current = project;
  }, [project]);

  const openAtCaret = () => {
    const element = box.current;
    if (!element || element.selectionStart !== element.selectionEnd) return;
    const place = marked.current!.placeAt(element.selectionStart);
    open.value = place ? { place, opener: element, takesFocus: false } : null;
  };

  const goTo = (place: Place, opener: HTMLElement) => {
    // Scrolling closes the popover, and the browser tells of it a frame later.
    place.mark.scrollIntoView({ block: 'nearest' });
    requestAnimationFrame(() => requestAnimationFrame(() => (open.value = { place, opener, takesFocus: true })));
  };
  const close = (focus: HTMLElement | null = null) => {
    open.value = null;
    focus?.focus();
  };

  /** As if it had been typed, so that Ctrl+Z in the box takes it back. */
  const type = (text: string, start: number, end: number) => {
    const element = box.current!;
    element.focus();
    element.setSelectionRange(start, end);
    if (!document.execCommand(text === '' ? 'delete' : 'insertText', false, text)) {
      element.setRangeText(text, start, end, 'end');
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const typeAll = (text: string) => {
    type(text, 0, box.current!.value.length);
    box.current!.setSelectionRange(0, 0);
    box.current!.closest('.try-frame')!.scrollTop = 0;
  };

  const showPassage = async () => {
    try {
      const at = passage.value ? passage.value.at + 1 : 0;
      const before = box.current!.value;
      const { pieces, source } = await worker.call('page', { at });
      // Somebody may have gone elsewhere, or written something meanwhile.
      if (box.current?.value !== before) return;
      typeAll(pieces.map(([text]) => text).join(''));
      passage.value = { at, source };
    } catch (error) {
      toast(t('common.unexpected', { reason: errorText(error) }));
    }
  };

  const add = (word: string) => {
    // "Tóbi" and "TÓBI" pass once "tóbi" is in the list.
    marked.current!.expect((written) => passingSpellings(written, language.casing).includes(word));
    close(box.current);
    store.edit({ decisions: deciding(project, [asWritten(project, word)], { verdict: 'yes', ...signature() }) }, { key: 'try.stepAdd', values: { word } });
  };

  const showFirst = (word: string, opener: HTMLElement) => {
    const place = [...marked.current!.places()].find((other) => other.word === word);
    if (place) goTo(place, opener);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // The key that Word and LibreOffice have for the spelling.
    if (event.key !== 'F7' || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const place = marked.current!.nextPlace();
    if (!place) return announce(t('try.noneLeft'));
    box.current!.setSelectionRange(place.start, place.end);
    goTo(place, box.current!);
  };

  const found = findings.value;
  const isEmpty = !found || found.words === 0;
  const invitation = t('try.write', { language: language.name });
  return (
    <section class="try" aria-label={t('try.boxTitle')}>
      <p class="try-result turns">
        <span>{found ? resultText(found, language.name) : invitation}</span>
        {/* The longest ones keep their room, so that the box below stays where it is while somebody writes. */}
        <span data-hidden>{invitation}</span>
        <span data-hidden>{t('try.unlisted', { count: 999, total: formatNumber(9999) })}</span>
      </p>
      {failure.value && (
        <Notice kind="problem" title={t('try.failedTitle')}>
          <p>{t('try.failedBody', { reason: failure.value })}</p>
          <div class="row">
            <Button onClick={() => marked.current!.recheck()}>{t('try.again')}</Button>
          </div>
        </Notice>
      )}
      <div class="try-body">
        <div class="try-write">
          <label class="visually-hidden" for={boxId}>
            {t('try.boxLabel', { language: language.name })}
          </label>
          <div class="try-frame" onScroll={() => open.value && close()}>
            <Sheet direction={language.direction}>
              <div class="try-page" lang={language.tag} translate={false}>
                <textarea
                  id={boxId}
                  ref={box}
                  class="try-box"
                  aria-describedby={`${boxId}-keys`}
                  {...AS_TYPED}
                  onInput={(event) => {
                    drafts.set(id, event.currentTarget.value);
                    if (event.currentTarget.value === '') passage.value = null;
                    close();
                  }}
                  // A click on selected text moves the caret only after this event.
                  onClick={() => setTimeout(openAtCaret)}
                  onKeyDown={onKeyDown}
                />
                <div class="try-copy" ref={copy} aria-hidden="true" />
              </div>
            </Sheet>
          </div>
          {open.value && (
            <WordPopover
              key={`${open.value.place.start}/${open.value.place.word}`}
              place={open.value.place}
              language={language}
              takesFocus={open.value.takesFocus}
              onReplace={(word) => {
                const { start, end } = open.value!.place;
                close();
                type(word, start, end);
              }}
              onAdd={add}
              onClose={(isLeaving) => close(isLeaving ? null : open.value!.opener)}
            />
          )}
          <div class="row">
            {texts > 0 && (
              <Button onClick={() => void showPassage()}>{t(passage.value ? 'try.anotherPassage' : 'try.passage')}</Button>
            )}
            {!isEmpty && (
              <Button kind="quiet" onClick={() => typeAll('')}>
                {t('try.clear')}
              </Button>
            )}
          </div>
          {passage.value && <p class="soft small">{tx('try.passageFrom', { source: passage.value.source })}</p>}
          <p class="soft small" id={`${boxId}-keys`}>
            {t('try.boxHint')}
          </p>
        </div>
        <div class="try-side">
          <Added onUndone={() => box.current!.focus()} />
          {found && found.unlisted.size > 0 && (
            <>
              <h2 class="try-side-title">{t('try.listTitle')}</h2>
              <ul class="try-words">
                {[...found.unlisted.keys()].slice(0, SHOWN_WORDS).map((word) => (
                  <li key={word}>
                    <button type="button" class="try-word" onClick={(event) => showFirst(word, event.currentTarget)}>
                      <UserText language={language} size="plain">
                        {word}
                      </UserText>
                    </button>
                  </li>
                ))}
              </ul>
              {found.unlisted.size > SHOWN_WORDS && <p class="soft">{t('try.more', { count: found.unlisted.size - SHOWN_WORDS })}</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function resultText({ unlisted, words }: Findings, language: string): string {
  if (words === 0) return t('try.write', { language });
  if (unlisted.size === 0) return t('try.allListed', { count: words });
  const count = [...unlisted.values()].reduce((sum, times) => sum + times, 0);
  return t('try.unlisted', { count, total: formatNumber(words) });
}

/** Says what has just gone into the list, as long as it is the last thing that happened. */
function Added({ onUndone }: { onUndone: () => void }) {
  const last = store.canUndo.value;
  return (
    <div role="status">
      {last?.key === 'try.stepAdd' && (
        <p class="try-added">
          <span>{tx('try.added', { word: <mark>{last.values!.word}</mark> })}</span>
          <Button
            kind="quiet"
            onClick={() => {
              store.undo();
              onUndone();
            }}
          >
            {t('common.undo')}
          </Button>
        </p>
      )}
    </div>
  );
}
