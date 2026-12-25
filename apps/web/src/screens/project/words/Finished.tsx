import { t } from '../../../i18n/index.ts';
import { href, type Place } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Button, ButtonLink } from '../../../ui/index.ts';
import type { Which } from './review.ts';

interface Props {
  which: Which;
  /** Whether words were passed by without an answer. The rule may have accepted them since. */
  hasPassed: boolean;
  /** Words that wait: those nobody decided, and those put off. */
  open: number;
  later: number;
  /** How many of those gone through were not there before, or have come back. */
  left: number;
  onGoOn: () => void;
  onStart: (which: Which) => void;
}

const NEXT = [
  ['endings', 'words.doneEndings'],
  ['texts', 'words.doneTexts'],
  ['try', 'words.doneTry'],
] as const satisfies readonly (readonly [Place, string])[];

/** With so many words the line about them is as long as it gets. */
const MANY = 100_000;

/** When no word is left: what that means, what is still lying around, and where to go from here. */
export function Finished({ which, hasPassed, open, later, left, onGoOn, onStart }: Props) {
  const passed = open - left;
  const isComplete = which === 'open' && !hasPassed && later === 0;
  return (
    <section class="finished">
      {/* In one place, because words come back while somebody changes the rule below. */}
      <div class="turns">
        <div class="stack" data-hidden={left > 0 || undefined}>
          <h2>{t(which === 'later' ? 'words.doneLaterTitle' : isComplete ? 'words.doneTitle' : 'words.donePutOffTitle')}</h2>
          {isComplete && <p class="reading">{t('words.doneBody')}</p>}
          {which === 'open' && hasPassed && (
            <div class="row" data-hidden={passed === 0 || undefined}>
              <p>{t('words.donePassed', { count: passed })}</p>
              <Button onClick={() => onStart('open')}>{t('words.donePassedBack', { count: passed })}</Button>
            </div>
          )}
          {later > 0 && (
            <div class="row">
              <p>{t('words.putOff', { count: later })}</p>
              <Button onClick={() => onStart('later')}>{t('words.lookAtLater', { count: later })}</Button>
            </div>
          )}
          {which === 'later' && (
            <div class="row" data-hidden={open === 0 || undefined}>
              <Button kind="primary" onClick={() => onStart('open')}>{t('words.backToOpen')}</Button>
            </div>
          )}
        </div>
        {[left, MANY].map((count, twin) => (
          <div key={twin} class="stack" data-hidden={twin === 1 || count === 0 || undefined}>
            <h2>{t('words.waiting', { count })}</h2>
            <div class="row">
              <Button kind="primary" onClick={onGoOn}>{t('words.goOn')}</Button>
            </div>
          </div>
        ))}
      </div>
      <ul class="ruled finished-next">
        {NEXT.map(([place, text]) => (
          <li key={place}>
            <p>{t(text)}</p>
            <ButtonLink href={href({ name: 'project', id: store.summary.value!.id, place })}>{t(`shell.place_${place}`)}</ButtonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
