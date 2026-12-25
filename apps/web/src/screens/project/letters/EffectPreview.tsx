import { useSignal } from '@preact/signals';
import type { LanguageSettings } from '@spellseed/core';
import { useEffect } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, worker, type ChangeLabel } from '../../../state/index.ts';
import { announce, Button, Progress, UserText } from '../../../ui/index.ts';
import type { CleaningDraft, Effect } from '../../../worker/effect.ts';

interface Props {
  draft: CleaningDraft;
  /** The step, if it is taken. */
  label: ChangeLabel;
  language: LanguageSettings;
  /** After it was applied or given up. */
  onDone: () => void;
}

/** What a setting would do to the texts, before it does it. */
export function EffectPreview({ draft, label, language, onDone }: Props) {
  const effect = useSignal<Effect | null>(null);
  const failed = useSignal<string | null>(null);
  const project = store.project.value;
  const wish = JSON.stringify(draft);
  useEffect(() => {
    const abort = new AbortController();
    effect.value = null;
    failed.value = null;
    worker
      .call('cleaningEffect', draft, { signal: abort.signal })
      .then((found) => {
        effect.value = found;
        announce(found.places > 0 ? t('letters.effect', { count: found.places }) : t('letters.noEffect'));
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) failed.value = error instanceof Error ? error.message : String(error);
      });
    return () => abort.abort();
    // Asked again when the project changes meanwhile: the step is made for the project as it was.
  }, [wish, project]);

  const apply = () => {
    store.edit(effect.value!.change, label);
    announce(t('letters.applied'));
    onDone();
  };

  const cancel = <Button onClick={onDone}>{t('common.cancel')}</Button>;
  if (failed.value !== null) {
    return (
      <div class="stack effect">
        <p>{t('common.unexpected', { reason: failed.value })}</p>
        <div>{cancel}</div>
      </div>
    );
  }
  if (!effect.value) return <Progress label={t('letters.working')} onCancel={onDone} />;
  const { places, distinct, examples, answers, outdatedEndings } = effect.value;
  const theirs = (words: string[]) => (words.length > 0 ? <UserText language={language}>{words.join('  ')}</UserText> : <span>{t('letters.nothing')}</span>);
  return (
    <div class="stack effect">
      <p class="effect-count">{places > 0 ? t('letters.effect', { count: places }) : t('letters.noEffect')}</p>
      {examples.length > 0 && (
        <ul class="effect-examples">
          {examples.map(({ before, after }, index) => (
            <li key={index}>{tx('letters.beforeAfter', { before: theirs(before), after: theirs(after) })}</li>
          ))}
        </ul>
      )}
      {distinct[0] !== distinct[1] && <p>{t('letters.distinct', { before: distinct[0], after: distinct[1] })}</p>}
      {answers > 0 && <p>{t('letters.answersMove', { count: answers })}</p>}
      {outdatedEndings > 0 && <p>{t('letters.endingsStay', { count: outdatedEndings })}</p>}
      <div class="row">
        <Button kind="primary" onClick={apply}>
          {places > 0 ? t('letters.apply', { count: places }) : t('letters.applyAnyway')}
        </Button>
        {cancel}
      </div>
    </div>
  );
}
