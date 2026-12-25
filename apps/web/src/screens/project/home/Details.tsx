import { useSignal } from '@preact/signals';
import type { Project, ProjectInfo } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { RadioGroup, TextArea, TextField } from '../../../ui/index.ts';
import { useTyped } from '../use-typed.ts';

/** The ones that say in a sentence what people usually want. Every other one can be written in. */
const LICENCES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0'] as const;
type Choice = '' | (typeof LICENCES)[number] | 'other';

const isListed = (licence: string): licence is '' | (typeof LICENCES)[number] => licence === '' || (LICENCES as readonly string[]).includes(licence);

export function setInfo(change: Partial<ProjectInfo>): void {
  const { info } = store.project.value!;
  store.edit({ set: { info: { ...info, ...change } } }, { key: 'home.stepDetails' });
}

/** What stands on the dictionary: what it is called, who made it, and what others may do with it. */
export function Details({ project, usualTitle }: { project: Project; usualTitle: string }) {
  const { info } = project;
  const problems = useLive(
    () => store.project.value?.info,
    () => worker.call('problems'),
  );
  const hasBadVersion = problems.value.value?.some(({ code }) => code === 'bad-version');
  const title = useTyped(info.title, (value) => setInfo({ title: value.trim() }));
  const authors = useTyped(info.authors.join('\n'), (value) => setInfo({ authors: value.split('\n').map((name) => name.trim()).filter(Boolean) }));
  const version = useTyped(info.version, (value) => setInfo({ version: value.trim() }));
  const description = useTyped(info.description, (value) => setInfo({ description: value.trim() }));
  const homepage = useTyped(info.homepage ?? '', (value) => {
    const { homepage: _, ...rest } = store.project.value!.info;
    store.edit({ set: { info: value.trim() ? { ...rest, homepage: value.trim() } : rest } }, { key: 'home.stepDetails' });
  });

  return (
    <section class="details" aria-labelledby="details-title">
      <div class="stack">
        <h2 id="details-title">{t('home.detailsTitle')}</h2>
        <p>{t('home.detailsIntro')}</p>
      </div>
      <div class="details-fields">
        <TextField label={t('home.fieldTitle')} hint={t('home.fieldTitleHint', { title: usualTitle })} {...title} />
        <TextArea label={t('home.fieldAuthors')} hint={t('home.fieldAuthorsHint')} rows={3} {...authors} />
        <Licence licence={info.licence} />
        <TextField
          label={t('home.fieldVersion')}
          hint={t('home.fieldVersionHint')}
          error={hasBadVersion ? t('home.badVersion', { version: info.version }) : undefined}
          {...version}
        />
        <TextArea label={t('home.fieldDescription')} hint={t('home.fieldDescriptionHint')} optional rows={3} {...description} />
        <TextField label={t('home.fieldContact')} hint={t('home.fieldContactHint')} optional {...homepage} />
      </div>
    </section>
  );
}

function Licence({ licence }: { licence: string }) {
  /** "Something else" was chosen, and nothing is written there yet. */
  const wantsOther = useSignal(false);
  const other = useTyped(isListed(licence) ? '' : licence, (value) => setInfo({ licence: value.trim() }));
  const choice: Choice = wantsOther.value || !isListed(licence) ? 'other' : licence;
  const choose = (next: Choice) => {
    wantsOther.value = next === 'other';
    if (next !== 'other' && next !== licence) setInfo({ licence: next });
  };
  return (
    <div class="licence">
      <RadioGroup<Choice>
        legend={t('home.fieldLicence')}
        value={choice}
        onValue={choose}
        options={[
          { value: '', label: t('home.licenceNone') },
          ...LICENCES.map((value) => ({ value, label: <LicenceLabel name={value} /> })),
          { value: 'other', label: t('home.licenceOther') },
        ]}
      />
      {choice === 'other' && <TextField label={t('home.licenceName')} hint={t('home.licenceNameHint')} {...other} />}
      {licence === '' && <p>{t('home.licenceMissing')}</p>}
      <p class="soft small">{t('home.licenceTexts')}</p>
    </div>
  );
}

function LicenceLabel({ name }: { name: (typeof LICENCES)[number] }) {
  return (
    <>
      <strong translate={false}>{name}</strong> {t(`home.licence_${name}`)}
    </>
  );
}
