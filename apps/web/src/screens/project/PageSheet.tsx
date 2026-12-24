import { useSignal } from '@preact/signals';
import { formatPercent, t, tx } from '../../i18n/index.ts';
import { overview, store, useLive, worker } from '../../state/index.ts';
import { Button, Progress, Sheet, Squiggle } from '../../ui/index.ts';
import type { Page } from '../../worker/passage.ts';
import './page-sheet.css';

/**
 * A page of the user's own text with a squiggle under every word the dictionary does not know. It follows
 * the project, so each accepted word and each taught ending shows here at once.
 */
export function PageSheet() {
  const at = useSignal(0);
  const open = useSignal(false);
  const page = useLive(
    () => store.project.value && { at: at.value },
    (question) => worker.call('page', question),
  );
  const { language } = store.project.value!;
  const current = page.value.value;
  const numbers = overview.value.value;

  return (
    <aside class="page-sheet" aria-label={t('page.title')} data-open={open.value || undefined}>
      <p class="page-sheet-count">
        <PageCount page={current} error={page.error.value} />
      </p>
      {current && current.pages > 0 && (
        <button type="button" class="button-quiet page-sheet-fold" aria-expanded={open.value} onClick={() => (open.value = !open.value)}>
          {open.value ? t('page.hide') : t('page.show')}
        </button>
      )}
      {/* Reachable with the keyboard, because a long page scrolls here. */}
      <div class="page-sheet-body" tabIndex={0}>
        <Sheet direction={language.direction}>
          {current && current.pages > 0 ? (
            <p class="page-sheet-text" lang={language.tag} translate={false}>
              {current.pieces.map(([text, isKnown], index) =>
                isKnown === undefined ? text : <Squiggle key={`${at.value}/${index}`} known={isKnown}>{text}</Squiggle>,
              )}
            </p>
          ) : (
            <p class="page-sheet-text page-sheet-blank" dir="auto">
              {current && t(store.project.value!.sources.length > 0 ? 'page.noText' : 'page.empty')}
            </p>
          )}
        </Sheet>
        {current && current.pages > 0 && (
          <div class="page-sheet-foot">
            <p class="soft small">{tx('page.from', { source: current.source })}</p>
            {numbers && numbers.textWords > 0 && (
              <p class="soft small">{t('page.coverage', { share: formatPercent(numbers.known, 1) })}</p>
            )}
            {current.pages > 1 && (
              <Button kind="quiet" onClick={() => at.value++}>
                {t('page.another')}
              </Button>
            )}
          </div>
        )}
      </div>
      {!current && !page.error.value && page.busy.value && <Progress label={t('page.reading')} />}
    </aside>
  );
}

function PageCount({ page, error }: { page: Page | undefined; error: Error | null }) {
  if (error) return <>{t('page.failed', { reason: error.message })}</>;
  if (!page || page.pages === 0) return <>{t('page.title')}</>;
  const { underlined, words } = page;
  if (underlined === 0) return <>{t('page.allKnown', { count: words })}</>;
  return <>{t('page.underlined', { count: underlined, total: words })}</>;
}
