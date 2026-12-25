import { batch, useSignal } from '@preact/signals';
import type { LanguageSettings, Project } from '@spellseed/core';
import { useContext, useEffect, useLayoutEffect } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, worker, type ChangeLabel } from '../../../state/index.ts';
import { announce, Button, Progress, UserText } from '../../../ui/index.ts';
import type { CleaningDraft, Effect } from '../../../worker/effect.ts';
import { Counting } from './counting.ts';

/** With another `key` for another wish. */
interface Props {
  /** Made from the settings there are, so that it may become another one while this is on the screen. */
  draft: CleaningDraft;
  /** The step, if it is taken. */
  label: ChangeLabel;
  language: LanguageSettings;
  /** After it was applied or given up. */
  onDone: () => void;
}

/** What the lines of a preview tell about. Of the language, only another preview changes what they depend on, and `clean` with it. */
const TOLD = ['sources', 'clean', 'decisions', 'patterns'] as const satisfies (keyof Project)[];

/** What a setting would do to the texts, before it does it. */
export function EffectPreview({ draft, label, language, onDone }: Props) {
  /** What was found, and in which project. */
  const effect = useSignal<{ found: Effect; project: Project } | null>(null);
  const failed = useSignal<string | null>(null);
  const isApplied = useSignal(false);
  const isCounting = useContext(Counting).value;
  const project = store.project.value!;
  useEffect(() => {
    if (isApplied.value) return;
    const abort = new AbortController();
    failed.value = null;
    worker
      .call('cleaningEffect', draft, { signal: abort.signal })
      .then((found) => {
        const before = effect.value;
        effect.value = { found, project };
        // Said once, and not again with every other change of the project.
        if (before?.found.places === found.places) return;
        announce(found.places > 0 ? t('letters.effect', { count: found.places }) : t('letters.noEffect'));
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) failed.value = error instanceof Error ? error.message : String(error);
      });
    return () => abort.abort();
    // Asked again when the project changes meanwhile: the step is made for the project as it was.
  }, [project]);

  const apply = () => {
    batch(() => {
      isApplied.value = true;
      store.edit(effect.value!.found.change, label);
    });
    announce(t('letters.applied'));
  };
  // Then all letters are counted anew, and much on the page may change. Until that is there, what stands below waits.
  useLayoutEffect(() => {
    if (isApplied.value && !isCounting) onDone();
  }, [isApplied.value, isCounting]);

  const cancel = <Button onClick={onDone}>{t('common.cancel')}</Button>;
  if (failed.value !== null) {
    return (
      <div class="stack effect">
        <p>{t('common.unexpected', { reason: failed.value })}</p>
        <div>{cancel}</div>
      </div>
    );
  }
  if (isApplied.value) return <Progress label={t('letters.working')} />;
  if (!effect.value) return <Progress label={t('letters.working')} onCancel={onDone} />;
  const { found, project: before } = effect.value;
  const { places, distinct, examples, answers, outdatedEndings } = found;
  const theirs = (words: string[]) => (words.length > 0 ? <UserText language={language}>{words.join('  ')}</UserText> : <span>{t('letters.nothing')}</span>);
  return (
    <div class="stack effect" data-outdated={TOLD.some((part) => before[part] !== project[part]) || undefined}>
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
        {/* While something else has changed the project, the step is one for the project from before. */}
        <Button kind="primary" onClick={apply} disabled={before !== project}>
          {places > 0 ? t('letters.apply', { count: places }) : t('letters.applyAnyway')}
        </Button>
        {cancel}
      </div>
    </div>
  );
}
