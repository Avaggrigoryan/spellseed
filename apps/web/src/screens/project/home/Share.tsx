import type { Project } from '@spellseed/core';
import { formatNumber, t } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { errorText } from '../../../state/errors.ts';
import { download, fileName, saveAsFile } from '../../../state/files.ts';
import { store, worker } from '../../../state/index.ts';
import { Button, Icon, toast } from '../../../ui/index.ts';

async function saveWithoutTexts({ info, language }: Project): Promise<void> {
  const file = fileName(`${info.title || language.name}-${t('home.withoutTextsName')}`, '.spellseed');
  try {
    download(file, await worker.call('packToShare', { texts: false }), 'application/zip');
    toast(t('shell.savedFile', { file }));
  } catch (error) {
    toast(t('common.unexpected', { reason: errorText(error) }));
  }
}

/** The project itself as a file: to go on with it elsewhere, or for others to carry on. */
export function Share({ project }: { project: Project }) {
  const texts = project.sources.filter(({ text }) => text !== undefined);
  const open = texts.filter(({ shareText }) => shareText);
  const withoutPermission = open.filter(({ permission, licence }) => !permission?.trim() && !licence?.trim()).length;
  const hasNames = [...project.decisions.values()].some(({ by }) => by);
  /** What goes into both files. */
  const always = [
    t('home.goesWords'),
    t('home.goesAnswers'),
    ...(hasNames ? [t('home.goesNames')] : []),
    t('home.goesTitles'),
    t('home.goesDetails'),
  ];
  return (
    <section class="share" aria-labelledby="share-title">
      <h2 id="share-title">{t('home.shareTitle')}</h2>
      <p class="reading">{t('home.shareIntro')}</p>
      <div class="table-frame">
        <table class="table share-table">
          <thead>
            <tr>
              <th scope="col">{t('home.goesIn')}</th>
              <th scope="col">{t('home.withTexts')}</th>
              <th scope="col">{t('home.withoutTexts')}</th>
            </tr>
          </thead>
          <tbody>
            {always.map((text) => (
              <tr key={text}>
                <th scope="row">{text}</th>
                <Inside />
                <Inside />
              </tr>
            ))}
            <tr>
              <th scope="row">{t('home.goesTexts')}</th>
              <td>{textsInside(open.length, project.sources.length)}</td>
              <td>{t('home.noTexts')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {texts.length > open.length && <p class="reading">{t('home.privateStay', { count: texts.length - open.length })}</p>}
      {withoutPermission > 0 && (
        <p class="reading">
          {t('home.noPermission', { count: withoutPermission })}{' '}
          <a href={href({ name: 'project', id: store.summary.value!.id, place: 'texts' })}>{t('home.goToTexts')}</a>
        </p>
      )}
      <div class="row">
        <Button onClick={() => void saveAsFile()}>{t('home.saveProject')}</Button>
        <Button onClick={() => void saveWithoutTexts(project)}>{t('home.shareProject')}</Button>
      </div>
      <p class="soft small reading">{t('home.shareOpen')}</p>
    </section>
  );
}

/** Of all texts the project knows of. Some may only be on somebody else's device. */
function textsInside(some: number, all: number): string {
  if (some === 0) return t('home.noTexts');
  return some === all ? t('home.allTexts', { count: all }) : t('home.someTexts', { some: formatNumber(some), count: all });
}

function Inside() {
  return (
    <td>
      <span class="share-inside">
        <Icon name="check" /> <span>{t('home.inside')}</span>
      </span>
    </td>
  );
}
