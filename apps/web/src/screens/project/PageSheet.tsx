import { batch, useSignal } from '@preact/signals';
import { wordKey, type LanguageSettings } from '@spellseed/core';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { formatPercent, t, tx } from '../../i18n/index.ts';
import { href } from '../../router.ts';
import { overview, store, useLive, worker } from '../../state/index.ts';
import { pageWord } from '../../state/page-word.ts';
import { Button, Progress, Sheet, Squiggle } from '../../ui/index.ts';
import type { Page, PagePiece } from '../../worker/passage.ts';
import './page-sheet.css';

/** Long enough to see the squiggle let go before the page is turned. */
const TURN_AFTER = 1100;

/** These lines are as long as they get, with the longest of the plurals in every language. */
const LONGEST = [{ pages: 1, underlined: 103, words: 140 }, { pages: 1, underlined: 0, words: 140 }];
/** Nobody says no to more words of one page. */
const MANY_REFUSED = 99;

/** False for what is folded away. Safari has checkVisibility only since 17.4. */
const isShown = (element: HTMLElement): boolean => element.checkVisibility?.() ?? element.getClientRects().length > 0;

/**
 * A page of the user's own text with a squiggle under every word the dictionary does not know. It follows
 * the project, so each accepted word and each taught ending shows here at once, and it follows the word that
 * the place "Words" is asking about.
 */
export function PageSheet() {
  const at = useSignal(0);
  const word = useSignal<string | null>(null);
  const open = useSignal(false);
  const body = useRef<HTMLDivElement>(null);
  const page = useLive(
    () => store.project.value && { at: at.value, word: word.value },
    (question) => worker.call('page', question),
  );
  const { language, sources } = store.project.value!;
  const hasText = sources.some(({ text }) => text !== undefined);
  const current = page.value.value;
  const hasPage = current !== undefined && current.pages > 0;
  const refused = current?.refused ?? 0;
  const wanted = pageWord.value;
  const isThere = Boolean(wanted && current?.pieces.some((piece) => isWord(piece, wanted, language)));
  /** The passage that was there when somebody unfolded the page, and the one with the word had to be fetched. */
  const old = useSignal<Page | undefined>(undefined);
  const isOld = page.busy.value && current !== undefined && current === old.value;

  /** The word that was asked about when somebody turned the page themselves. For that one it does not turn back. */
  const left = useRef<string | null>(null);

  useEffect(() => {
    if (left.current !== wanted) left.current = null;
    if (!wanted || isThere || left.current) return;
    const timer = setTimeout(() => {
      // Folded away, the page stays as it is: its count should only ever go down.
      if (!left.current && isShown(body.current!)) word.value = wanted;
    }, TURN_AFTER);
    return () => clearTimeout(timer);
  }, [wanted, isThere]);

  useLayoutEffect(() => {
    const box = body.current!;
    const mark = box.querySelector<HTMLElement>('[data-here]');
    if (!mark || !isShown(box)) return;
    const [inner, outer] = [mark.getBoundingClientRect(), box.getBoundingClientRect()];
    if (inner.top < outer.top || inner.bottom > outer.bottom) box.scrollBy({ top: inner.top - outer.top - outer.height / 3 });
  }, [wanted, isThere, current?.source, open.value]);

  const another = () => {
    left.current = wanted;
    batch(() => {
      word.value = null;
      at.value = current!.at + 1;
    });
    body.current!.scrollTo({ top: 0 });
  };

  const unfold = () => {
    open.value = !open.value;
    // Whoever unfolds it while a word is asked about wants to see where that stands, and no other passage before: it would
    // be gone as soon as somebody reaches for a word in it.
    if (open.value && wanted && !isThere && word.value !== wanted) {
      word.value = wanted;
      old.value = current;
    }
  };

  return (
    <aside class="page-sheet" aria-label={t('page.title')} data-open={open.value || undefined}>
      <div class="page-sheet-head">
        <p class="page-sheet-line turns">
          <span class="page-sheet-count"><PageCount page={current} error={page.error.value} /></span>
          {/* On a small screen all this stands above everything else, and changes with every answer and with the first text. */}
          {LONGEST.map((longest, twin) => (
            <span key={twin} data-hidden><PageCount page={longest} error={null} /></span>
          ))}
        </p>
        <p class="soft small turns page-sheet-refused" data-hidden={refused === 0 || undefined}>
          <span>{t('page.refused', { count: refused || 1 })}</span>
          <span data-hidden>{t('page.refused', { count: MANY_REFUSED })}</span>
        </p>
        <KnownShare />
      </div>
      <button
        type="button"
        class="button-quiet page-sheet-fold"
        data-hidden={(!hasPage && !open.value) || undefined}
        aria-expanded={open.value}
        onClick={unfold}
      >
        {open.value ? t('page.hide') : t('page.show')}
      </button>
      {/* Reachable with the keyboard, because a long page scrolls here. */}
      <div class="page-sheet-body" ref={body} tabIndex={0} role="group" aria-label={t('page.passage')} data-hidden={isOld || undefined}>
        {hasPage && (
          <div class="page-sheet-source">
            <p class="soft small">{tx('page.from', { source: current.source })}</p>
            {current.pages > 1 && (
              <Button kind="quiet" onClick={another}>
                {t('page.another')}
              </Button>
            )}
          </div>
        )}
        <Sheet direction={language.direction}>
          {hasPage ? (
            <Passage page={current} language={language} here={isThere ? wanted : null} onFollow={() => (open.value = false)} />
          ) : (
            <p class="page-sheet-text page-sheet-blank" dir="auto">
              {(current || !hasText) && t(sources.length > 0 && !hasText ? 'page.noText' : 'page.empty')}
            </p>
          )}
        </Sheet>
        {current && current.underlined > 0 && <p class="soft small page-sheet-hint">{t('page.hint')}</p>}
      </div>
      {hasText && (!current || isOld) && !page.error.value && page.busy.value && <Progress label={t('page.reading')} />}
    </aside>
  );
}

const isWord = ([, , word]: PagePiece, wanted: string, { casing }: LanguageSettings) =>
  word !== undefined && wordKey(word, casing) === wordKey(wanted, casing);

/** How much of all texts is known: the number that keeps growing, whichever page is shown. */
function KnownShare() {
  const numbers = overview.value.value;
  const share = numbers && numbers.textWords > 0 ? numbers.known : undefined;
  return (
    <p class="soft small page-sheet-share" data-hidden={share === undefined || undefined}>
      {t('page.coverage', { share: formatPercent(share ?? 1, 1) })}
    </p>
  );
}

function PageCount({ page, error }: { page: Pick<Page, 'pages' | 'underlined' | 'words'> | undefined; error: Error | null }) {
  if (error) return <>{t('page.failed', { reason: error.message })}</>;
  if (!page || page.pages === 0) return <>{t('page.title')}</>;
  const { underlined, words } = page;
  if (underlined === 0) return <>{t('page.allKnown', { count: words })}</>;
  return <>{t('page.underlined', { count: underlined, total: words })}</>;
}

interface PassageProps {
  page: Page;
  language: LanguageSettings;
  /** The word somebody is looking at. */
  here: string | null;
  onFollow: () => void;
}

/** The text itself. All its links are one stop for the Tab key; the arrows go from one to the next. */
function Passage({ page, language, here, onFollow }: PassageProps) {
  const box = useRef<HTMLParagraphElement>(null);
  const stop = useSignal(-1);
  const fresh = useFresh(page);
  const { id } = store.summary.value!;
  const underlined = page.pieces.flatMap(([, known], index) => (known === false ? [index] : []));
  const tabStop = underlined.includes(stop.value) ? stop.value : underlined[0];

  const onKeyDown = (event: KeyboardEvent) => {
    const links = [...box.current!.querySelectorAll<HTMLElement>('a[href]')];
    const from = links.indexOf(document.activeElement as HTMLElement);
    const forward = language.direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const back = language.direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const target = { [forward]: from + 1, [back]: from - 1, Home: 0, End: links.length - 1 }[event.key];
    if (from < 0 || target === undefined) return;
    event.preventDefault();
    links[Math.min(links.length - 1, Math.max(0, target))]!.focus();
  };

  return (
    <p class="page-sheet-text" ref={box} lang={language.tag} translate={false} onKeyDown={onKeyDown}>
      {page.pieces.map((piece, index) => {
        const [text, known, word] = piece;
        if (word === undefined) return text;
        // The same element before and after, so that the squiggle can let go. Without an address it is no link.
        return (
          <a
            key={index}
            class="page-word"
            href={known ? undefined : href({ name: 'project', id, place: 'words', word })}
            tabIndex={known ? undefined : index === tabStop ? 0 : -1}
            data-fresh={fresh.has(index) || undefined}
            data-here={(here !== null && isWord(piece, here, language)) || undefined}
            onFocus={() => (stop.value = index)}
            onClick={known ? undefined : onFollow}
          >
            <Squiggle known={known === true}>{text}</Squiggle>
          </a>
        );
      })}
    </p>
  );
}

/** Which words of the passage have become known with the last change. */
function useFresh(page: Page): ReadonlySet<number> {
  const last = useRef<{ page: Page; fresh: ReadonlySet<number> }>({ page, fresh: new Set() });
  if (last.current.page !== page) {
    const before = last.current.page.pieces;
    const isSame = before.length === page.pieces.length && before.every(([text], index) => text === page.pieces[index]![0]);
    const fresh = page.pieces.flatMap(([, known], index) => (isSame && known && before[index]![1] === false ? [index] : []));
    last.current = { page, fresh: new Set(fresh) };
  }
  return last.current.fresh;
}
