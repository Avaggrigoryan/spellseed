import { useSignal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { Button, TextField } from '../../../ui/index.ts';
import { withReplacement } from './draft.ts';
import { EffectPreview } from './EffectPreview.tsx';

interface Props {
  project: Project;
  char: string;
  /** What it was probably meant to be. */
  meant?: string | undefined;
  onDone: () => void;
}

/** "This was meant to be another letter": which one, and what that would change. */
export function MeantForm({ project, char, meant, onDone }: Props) {
  const { language, clean } = project;
  const to = useSignal(meant ?? '');
  const chosen = useSignal(meant ?? null);
  const submit = (event: Event) => {
    event.preventDefault();
    const typed = to.value.normalize('NFC').trim();
    if (typed !== '' && typed !== char) chosen.value = typed;
  };
  return (
    <div class="stack meant">
      <form class="row meant-form" onSubmit={submit}>
        <TextField
          label={t('letters.meantLabel')}
          value={to.value}
          onValue={(value) => {
            to.value = value;
            chosen.value = null;
          }}
          user={{ lang: language.tag, dir: language.direction }}
          maxLength={12}
        />
        {chosen.value === null && (
          <>
            <Button type="submit">{t('letters.showEffect')}</Button>
            <Button kind="quiet" onClick={onDone}>
              {t('common.cancel')}
            </Button>
          </>
        )}
      </form>
      {chosen.value !== null && (
        <EffectPreview
          key={chosen.value}
          draft={{ clean: { replacements: withReplacement(clean.replacements, char, chosen.value, language) } }}
          label={{ key: 'letters.stepMeant', values: { from: char, to: chosen.value } }}
          language={language}
          onDone={onDone}
        />
      )}
    </div>
  );
}
