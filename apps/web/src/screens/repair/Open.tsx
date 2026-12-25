import { t, tx } from '../../i18n/index.ts';
import { Button, FileDrop, Notice, PlaceHead, Progress } from '../../ui/index.ts';
import { choice, choose, closeDictionary, isReading, openFiles, openProblem, waiting } from './state.ts';

/** Before there is a dictionary: choose a file, and which one when it holds several. */
export function Open() {
  const pkg = choice.value;
  if (pkg) return <Choice />;
  const half = waiting.value[0];
  return (
    <>
      <PlaceHead title={t('repair.title')}>{t('repair.intro')}</PlaceHead>
      {openProblem.value && (
        <Notice kind="problem" title={t('repair.openFailed')}>
          <p>{openProblem.value}</p>
          {half && <p>{t('repair.waitingFor', { file: half.name })}</p>}
        </Notice>
      )}
      {isReading.value ? (
        <Progress label={t('repair.reading')} />
      ) : (
        <div class="repair-open">
          <FileDrop title={t('repair.dropTitle')} hint={t('repair.dropHint')} accept=".aff,.dic,.oxt,.xpi,.zip" multiple onFiles={(files) => void openFiles(files)} />
          <div class="stack">
            <p class="repair-private">{t('repair.private')}</p>
            <h2>{t('repair.whereTitle')}</h2>
            <p>{t('repair.whereBody')}</p>
          </div>
        </div>
      )}
    </>
  );
}

function Choice() {
  const { name, dictionaries } = choice.value!;
  return (
    <>
      <PlaceHead title={t('repair.chooseTitle')}>{t('repair.chooseBody', { file: name })}</PlaceHead>
      {openProblem.value && (
        <Notice kind="problem" title={t('repair.openFailed')}>
          <p>{openProblem.value}</p>
        </Notice>
      )}
      <ul class="repair-choice">
        {dictionaries.map((found) => (
          <li key={found.dic}>
            <Button onClick={() => void choose(found)}>{tx('repair.openThis', { name: <bdi translate={false}>{found.name}</bdi> })}</Button>
            <span class="soft small" translate={false}>
              {found.dic}
            </span>
          </li>
        ))}
      </ul>
      <Button kind="quiet" onClick={closeDictionary}>
        {t('repair.another')}
      </Button>
    </>
  );
}
