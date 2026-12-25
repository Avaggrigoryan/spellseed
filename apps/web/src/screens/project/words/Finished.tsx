import { t } from '../../../i18n/index.ts';
import { href, type Place } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Button, ButtonLink } from '../../../ui/index.ts';
import type { Which } from './review.ts';

interface Props {
  which: Which;
  /** Words passed by without an answer. */
  passed: number;
  /** Words that wait, those nobody decided and those put off. */
  open: number;
  later: number;
  onStart: (which: Which) => void;
}

const NEXT = [
  ['endings', 'words.doneEndings'],
  ['texts', 'words.doneTexts'],
  ['try', 'words.doneTry'],
] as const satisfies readonly (readonly [Place, string])[];

/** When no word is left: what that means, what is still lying around, and where to go from here. */
export function Finished({ which, passed, open, later, onStart }: Props) {
  const isComplete = which === 'open' && passed === 0 && later === 0;
  return (
    <section class="finished">
      <h2>{t(which === 'later' ? 'words.doneLaterTitle' : isComplete ? 'words.doneTitle' : 'words.donePutOffTitle')}</h2>
      {isComplete && <p class="reading">{t('words.doneBody')}</p>}
      {which === 'later' && open > 0 && (
        <div class="row">
          <Button kind="primary" onClick={() => onStart('open')}>{t('words.backToOpen')}</Button>
        </div>
      )}
      {which === 'open' && passed > 0 && (
        <div class="row">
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
