import type { Project, ReviewSettings } from '@spellseed/core';
import { useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { overview, store } from '../../../state/index.ts';
import { Button, Checkbox } from '../../../ui/index.ts';
import { useTyped } from '../use-typed.ts';
import { SeenTwice, useSeenTwice } from './SeenTwice.tsx';

/** One occurrence is no evidence, so the rule starts at two. */
const LEAST = 2;
const MOST = 999;
/** With so many words the sentence is as long as it gets. */
const MANY = 100_000;

/** How words get into the dictionary without anybody looking at them, and the numbers to change that. */
export function Rule({ project, onShow }: { project: Project; onShow: () => void }) {
  const { autoAccept, autoMinCount, includeOpen } = project.review;
  const states = overview.value.value?.states;
  const twice = useSeenTwice();
  // It comes as a whole. Piece by piece, the last ones would move away from under the hand.
  const isWhole = useRef(false);
  isWhole.current ||= [overview, twice].every(({ value, busy }) => value.value !== undefined || !busy.value);
  const set = (change: Partial<ReviewSettings>) =>
    store.edit({ set: { review: { ...store.project.value!.review, ...change } } }, { key: 'words.stepRule' });

  if (!isWhole.current) return null;
  return (
    <section class="rule">
      <h2>{t('words.ruleTitle')}</h2>
      <Checkbox label={t('words.ruleOn')} checked={autoAccept} onChecked={(checked) => set({ autoAccept: checked })} />
      {autoAccept ? (
        <>
          <p class="rule-sentence">{tx('words.rule', { number: <RuleNumber value={autoMinCount} onValue={(value) => set({ autoMinCount: value })} /> })}</p>
          {states && (
            <div class="turns">
              <p class="reading" data-hidden={states.auto > 0 || undefined}>{t('words.ruleNone')}</p>
              {[states.auto, MANY].map((count, twin) => (
                <p key={twin} class="reading" data-hidden={twin === 1 || count === 0 || undefined}>
                  {t('words.ruleCount', { count })} {t('words.ruleHonest')}{' '}
                  <Button kind="quiet" onClick={onShow}>{t('words.ruleShow', { count })}</Button>
                </p>
              ))}
            </div>
          )}
        </>
      ) : (
        <p class="reading">{t('words.ruleOff')}</p>
      )}
      <Checkbox
        label={t('words.includeOpen')}
        hint={states && t('words.includeOpenHint', { count: states.open })}
        checked={includeOpen}
        onChecked={(checked) => set({ includeOpen: checked })}
      />
      {autoAccept && twice.value.value && <SeenTwice project={project} facts={twice.value.value} onSet={set} />}
    </section>
  );
}

/** A number that makes no sense goes back to what it was. */
function RuleNumber({ value, onValue }: { value: number; onValue: (value: number) => void }) {
  const typed = useTyped(String(value), (text) => {
    const number = Math.round(Number(text));
    if (number >= LEAST && number <= MOST && number !== value) onValue(number);
  });
  return (
    <input
      class="input rule-number"
      type="number"
      min={LEAST}
      max={MOST}
      aria-label={t('words.ruleNumber')}
      value={typed.value}
      onInput={(event) => typed.onValue(event.currentTarget.value)}
      onBlur={typed.onBlur}
      // Comes with Enter and with its own arrows, too, and in some browsers when only the window is left.
      onChange={typed.onBlur}
    />
  );
}
