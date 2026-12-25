import { useSignal } from '@preact/signals';
import type { Project, Source } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { store } from '../../../state/index.ts';
import { Button, Checkbox, Dialog, TextField } from '../../../ui/index.ts';

const hasCredit = ({ author, licence, permission }: Source) => Boolean(author || licence || permission);

/** Who wrote a text, what may be done with it, and whether it may leave this device. */
export function TextDetails({ project, source, onClose }: { project: Project; source: Source; onClose: () => void }) {
  const title = useSignal(source.title);
  const author = useSignal(source.author ?? '');
  const licence = useSignal(source.licence ?? '');
  const permission = useSignal(source.permission ?? '');
  const keepOut = useSignal(!source.shareText);
  const forOthers = useSignal(false);
  const others = project.sources.filter((other) => other.id !== source.id && !hasCredit(other)).length;
  const user = { lang: project.language.tag, dir: project.language.direction };

  const save = (event: Event) => {
    event.preventDefault();
    const credit: Partial<Source> = {};
    for (const [key, field] of [['author', author], ['licence', licence], ['permission', permission]] as const) {
      if (field.value.trim() !== '') credit[key] = field.value.trim();
    }
    const change = (other: Source): Source => {
      const { author: _a, licence: _l, permission: _p, ...rest } = other;
      if (other.id === source.id) return { ...rest, ...credit, title: title.value.trim() || source.title, shareText: !keepOut.value };
      return forOthers.value && !hasCredit(other) ? { ...rest, ...credit } : other;
    };
    store.edit({ set: { sources: store.project.value!.sources.map(change) } }, { key: 'texts.stepDetails', values: { title: source.title } });
    onClose();
  };

  return (
    <Dialog title={t('texts.detailsTitle')} onClose={onClose}>
      <form class="stack" onSubmit={save}>
        <TextField label={t('texts.fieldTitle')} value={title.value} onValue={(value) => (title.value = value)} user={user} maxLength={200} />
        <TextField label={t('texts.fieldAuthor')} optional value={author.value} onValue={(value) => (author.value = value)} user={user} maxLength={500} />
        <TextField
          label={t('texts.fieldLicence')}
          hint={t('texts.fieldLicenceHint')}
          optional
          value={licence.value}
          onValue={(value) => (licence.value = value)}
          maxLength={500}
        />
        <TextField
          label={t('texts.fieldPermission')}
          hint={t('texts.fieldPermissionHint')}
          optional
          value={permission.value}
          onValue={(value) => (permission.value = value)}
          maxLength={2000}
        />
        {others > 0 && (author.value.trim() || licence.value.trim() || permission.value.trim()) !== '' && (
          <Checkbox label={t('texts.creditOthers', { count: others })} checked={forOthers.value} onChecked={(checked) => (forOthers.value = checked)} />
        )}
        <Checkbox label={t('texts.keepOut')} hint={t('texts.keepOutHint')} checked={keepOut.value} onChecked={(checked) => (keepOut.value = checked)} />
        <div class="dialog-actions">
          <Button type="submit" kind="primary">
            {t('texts.detailsSave')}
          </Button>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
