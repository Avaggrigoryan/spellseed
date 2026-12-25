import { useSignal } from '@preact/signals';
import type { Project, ReviewSettings } from '@spellseed/core';
import { formatNumber, t } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Button, Dialog, LongList, UserText } from '../../../ui/index.ts';

/** From this many words of text on, words seen twice let more slips in and bring little. Measured in bench/RESULTS.md, part 7. */
const LONG_TEXT = 100_000;
const USUAL = 3;
const TWICE = 2;

/** Offers to accept words seen twice, with what that brings and costs, and advises against it once the text is long. */
export function SeenTwice({ project, onSet }: { project: Project; onSet: (change: Partial<ReviewSettings>) => void }) {
  const isOpen = useSignal(false);
  const { autoMinCount } = project.review;
  const live = useLive(
    () => {
      const now = store.project.value;
      return now && [TWICE, USUAL].includes(now.review.autoMinCount) ? now : null;
    },
    () => worker.call('seenTwice'),
  );
  const facts = live.value.value;
  if (!facts) return null;
  const { textWords, words } = facts;
  const isLong = textWords >= LONG_TEXT;
  if (autoMinCount === TWICE && isLong) {
    return (
      <div class="seen-twice">
        <p class="reading">{t('words.twiceLong', { limit: formatNumber(LONG_TEXT) })}</p>
        <Button onClick={() => onSet({ autoMinCount: USUAL })}>{t('words.twiceBack')}</Button>
      </div>
    );
  }
  if (autoMinCount !== USUAL || isLong || words.length === 0) return null;
  const count = words.length;
  const accept = () => {
    isOpen.value = false;
    onSet({ autoMinCount: TWICE });
  };
  return (
    <div class="seen-twice">
      <h3>{t('words.twiceTitle')}</h3>
      <p class="reading">{t('words.twiceBody', { count })}</p>
      <p class="reading soft">{t('words.twiceScanned')}</p>
      <div class="row">
        <Button onClick={accept}>{t('words.twiceAccept')}</Button>
        <Button kind="quiet" onClick={() => (isOpen.value = true)}>{t('words.ruleShow', { count })}</Button>
      </div>
      {isOpen.value && (
        <Dialog title={t('words.twiceListTitle', { count })} onClose={() => (isOpen.value = false)}>
          <p>{t('words.twiceListBody')}</p>
          <div class="seen-twice-list">
            <LongList label={t('words.list')} items={words} keyOf={(word) => word} rowHeight={48} height="40dvh">
              {(word) => <UserText language={project.language}>{word}</UserText>}
            </LongList>
          </div>
          <div class="dialog-actions">
            <Button icon="check" onClick={accept}>{t('words.twiceAccept')}</Button>
            <Button kind="quiet" onClick={() => (isOpen.value = false)}>{t('common.cancel')}</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
