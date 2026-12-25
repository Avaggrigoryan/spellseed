import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { locale, t } from '../../i18n/index.ts';
import { useLive } from '../../state/index.ts';
import { Button, Dialog, Main, Notice, PageHead, Progress } from '../../ui/index.ts';
import { EditWords } from './EditWords.tsx';
import { Facts } from './Facts.tsx';
import { FreshText } from './FreshText.tsx';
import { Issues } from './Issues.tsx';
import { Open } from './Open.tsx';
import { Save } from './Save.tsx';
import { about, askAbout, canUndo, closeDictionary, isUnsaved, opened, problemText, undo, type Opened } from './state.ts';
import './repair.css';

/** For dictionaries that exist already: see what is wrong, put it right, try it, save it. */
export function Repair() {
  const dictionary = opened.value;
  const name = dictionary?.pkg.name;
  useEffect(() => {
    document.title = `${name ?? t('repair.title')} – ${t('common.appName')}`;
  }, [locale.value, name]);
  return (
    <>
      <PageHead />
      <Main class="wide repair">{dictionary ? <Workbench key={dictionary.files.id} dictionary={dictionary} /> : <Open />}</Main>
    </>
  );
}

function Workbench({ dictionary }: { dictionary: Opened }) {
  const facts = useLive(about, (question) => askAbout('dictionaryFacts', question));
  const isLeaving = useSignal(false);
  const now = facts.value.value;
  const hasUnsaved = isUnsaved.value && Boolean(now?.isChanged.aff || now?.isChanged.dic);
  useUndoKey();
  useUnloadGuard(hasUnsaved);

  return (
    <>
      <header class="repair-head">
        <h1>{t('repair.heading', { name: dictionary.pkg.name })}</h1>
        {now && <Facts facts={now} />}
        <div class="row">
          <Button kind="quiet" icon="undo" disabled={!canUndo.value} onClick={undo}>
            {t('repair.undo')}
          </Button>
          <Button kind="quiet" onClick={() => (hasUnsaved ? (isLeaving.value = true) : closeDictionary())}>
            {t('repair.another')}
          </Button>
        </div>
      </header>
      {facts.error.value && (
        <Notice kind="problem" title={t('repair.checkFailed')}>
          <p>{problemText(facts.error.value)}</p>
        </Notice>
      )}
      {now ? (
        <>
          <Issues dictionary={dictionary} facts={now} />
          <FreshText language={now.language} />
          <EditWords facts={now} />
          <Save dictionary={dictionary} facts={now} />
        </>
      ) : (
        !facts.error.value && <Progress label={t('repair.checking')} />
      )}
      {isLeaving.value && (
        <Dialog title={t('repair.leaveTitle')} onClose={() => (isLeaving.value = false)}>
          <p>{t('repair.leaveBody')}</p>
          <div class="dialog-actions">
            <Button kind="primary" onClick={closeDictionary}>
              {t('repair.leaveConfirm')}
            </Button>
            <Button kind="quiet" onClick={() => (isLeaving.value = false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function useUndoKey(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      // Text fields have an undo of their own.
      if ((event.target instanceof Element && event.target.closest('input, textarea')) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      undo();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** The browser asks before it closes the page while something would be lost. */
function useUnloadGuard(isNeeded: boolean): void {
  useEffect(() => {
    if (!isNeeded) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', guard);
    return () => removeEventListener('beforeunload', guard);
  }, [isNeeded]);
}
