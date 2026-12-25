import { useSignal } from '@preact/signals';
import type { EncodingPreview, LanguageSettings } from '@spellseed/core';
import { ENOUGH_TEXT, IMPORT_EXTENSIONS, inHundred, writingFit } from '@spellseed/core';
import { useEffect, useId, useLayoutEffect, useRef } from 'preact/hooks';
import { formatNumber, t, tx } from '../../i18n/index.ts';
import { chooseFile } from '../../state/files.ts';
import { useLive, worker } from '../../state/index.ts';
import { AS_TYPED, announce, Button, focusSoon, Notice, Progress, Sheet, UserText } from '../../ui/index.ts';
import type { Audit } from '../../worker/dictionary.ts';
import { EncodingChoice } from '../project/texts/EncodingChoice.tsx';
import { problemText as fileProblem } from '../project/texts/intake.ts';
import { MarkedText } from '../project/try/marked-text.ts';
import { about, addWord, askAbout, changes, freshText, leftOut, problemText, setText } from './state.ts';
import '../project/texts/texts.css';
import '../project/try/try-text.css';

/** A longer text would make the box slow, and nobody reads it there. */
const LONGEST_SHOWN = 100_000;
const isLong = (text: { text: string } | null) => text !== null && text.text.length > LONGEST_SHOWN;
/** The numbers follow when the typing pauses. */
const PAUSE = 700;
const ACCEPT = IMPORT_EXTENSIONS.join(',');

interface OldFile {
  file: File;
  bytes: Uint8Array;
  previews: EncodingPreview[];
}

/** Tries the dictionary on a text it was not made from. */
export function FreshText({ language }: { language: LanguageSettings }) {
  const text = freshText.value;
  const problem = useSignal<string | null>(null);
  const oldFile = useSignal<OldFile | null>(null);
  const audit = useLive(
    () => {
      const question = about();
      return question && freshText.value ? { ...question, text: freshText.value.id } : null;
    },
    (question) => askAbout('auditFresh', question),
  );
  const report = text ? audit.value.value : undefined;

  const read = async (file: File, encoding?: string) => {
    problem.value = null;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const answer = await worker.call('readFreshText', { name: file.name, bytes, encoding });
      oldFile.value = 'previews' in answer ? { file, bytes, previews: answer.previews } : null;
      if ('problem' in answer) problem.value = fileProblem(answer.problem);
      else if ('text' in answer) setText(answer.text, file.name);
    } catch (error) {
      problem.value = problemText(error);
    }
  };

  return (
    <section class="repair-part">
      <h2>{t('repair.textTitle')}</h2>
      <p class="reading">{t('repair.textBody')}</p>
      {writingFit(language.tag).fit === 'poor' && <p class="reading">{t('repair.noSpaces')}</p>}
      {problem.value && (
        <Notice kind="problem" title={t('repair.openFailed')}>
          <p>{problem.value}</p>
        </Notice>
      )}
      {oldFile.value ? (
        <EncodingChoice
          title={tx('texts.encodingQuestion', { file: oldFile.value.file.name })}
          language={language}
          previews={oldFile.value.previews}
          others={0}
          onChoose={(encoding) => void read(oldFile.value!.file, encoding)}
          onNone={() => (oldFile.value = null)}
        />
      ) : (
        <>
          {isLong(text) ? <p class="reading">{t('repair.textLarge', { file: text!.file ?? t('repair.textLabel') })}</p> : <TextBox language={language} />}
          <div class="row">
            <Button icon="file" onClick={() => chooseFile(ACCEPT, (file) => void read(file))}>
              {t('repair.textFile')}
            </Button>
            {text && (
              <Button kind="quiet" onClick={() => setText('')}>
                {t('repair.textDrop')}
              </Button>
            )}
          </div>
        </>
      )}
      {audit.error.value && (
        <Notice kind="problem" title={t('repair.auditFailed')}>
          <p>{problemText(audit.error.value)}</p>
        </Notice>
      )}
      {text && audit.busy.value && !report && <Progress label={t('repair.counting')} />}
      {report && (
        <div class="repair-part" aria-busy={audit.busy.value}>
          <Numbers report={report} />
          <Unknown report={report} language={language} />
        </div>
      )}
    </section>
  );
}

function TextBox({ language }: { language: LanguageSettings }) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const marked = useRef<MarkedText | null>(null);
  const pause = useRef(0);
  const failure = useSignal<string | null>(null);

  useLayoutEffect(() => {
    marked.current = new MarkedText(box.current!, copy.current!, {
      language,
      check: (words) => askAbout('checkFresh', { ...about()!, words }),
      onChecked: () => (failure.value = null),
      onError: (error) => (failure.value = problemText(error)),
    });
    return () => marked.current!.stop();
  }, [language]);

  // A text from a file or from before a look at another page. What is being typed is in the box already.
  useLayoutEffect(() => {
    const { text = '' } = freshText.value ?? {};
    if (box.current!.value === text || (text === '' && !/\p{L}/u.test(box.current!.value))) return;
    box.current!.value = text;
    marked.current!.read();
  }, [freshText.value]);

  const known = useRef(changes.value);
  useEffect(() => {
    if (known.current !== changes.value) marked.current!.recheck();
    known.current = changes.value;
  }, [changes.value]);

  const take = () => {
    clearTimeout(pause.current);
    pause.current = 0;
    const { value } = box.current!;
    if (value !== (freshText.peek()?.text ?? '')) setText(value);
  };
  // Whoever goes to another page in the middle of a word finds all of it again. When the box goes because a long text came
  // from a file, that one stays.
  useLayoutEffect(() => () => {
    if (pause.current && !isLong(freshText.peek())) take();
    clearTimeout(pause.current);
    // Some browsers say only now that the box has lost the focus.
    pause.current = 0;
  }, []);

  return (
    <div class="try-write">
      <label class="field-label" for={id}>
        {t('repair.textLabel')}
      </label>
      <p class="soft small" id={`${id}-hint`}>
        {t('repair.textHint')}
      </p>
      <div class="try-frame">
        <Sheet direction={language.direction}>
          <div class="try-page" lang={language.tag} translate={false}>
            <textarea
              id={id}
              ref={box}
              class="try-box"
              aria-describedby={`${id}-hint`}
              {...AS_TYPED}
              onInput={() => {
                clearTimeout(pause.current);
                pause.current = window.setTimeout(take, PAUSE);
              }}
              onBlur={() => pause.current && take()}
            />
            <div class="try-copy" ref={copy} aria-hidden="true" />
          </div>
        </Sheet>
      </div>
      {failure.value && (
        <Notice kind="problem" title={t('repair.auditFailed')}>
          <p>{failure.value}</p>
        </Notice>
      )}
    </div>
  );
}

function Numbers({ report }: { report: Audit }) {
  const { running, textWords, distinctWords, falseAlarmsPerPage, typosCaught, gained, lost } = report;
  const known = inHundred(running.value);
  const underlined = Math.round(falseAlarmsPerPage);
  return (
    <div class="stack" role="status">
      <p class="repair-known">{running.value === 1 ? t('repair.knownAll') : t('repair.known', { known: formatNumber(known) })}</p>
      <ul class="repair-numbers">
        <li>{t('repair.ofWords', { count: textWords, distinct: formatNumber(distinctWords) })}</li>
        {gained > 0 && (
          <li>
            <mark>{t('repair.gained', { count: gained })}</mark>
          </li>
        )}
        {lost > 0 && <li>{t('repair.lost', { count: lost })}</li>}
        <li>{underlined > 0 ? t('repair.perPage', { count: underlined }) : t('repair.perPageNone')}</li>
        <li>{t('repair.slips', { count: inHundred(typosCaught) })}</li>
      </ul>
      {textWords < ENOUGH_TEXT && <p class="soft reading">{t('repair.small', { enough: formatNumber(ENOUGH_TEXT) })}</p>}
    </div>
  );
}

/** Rows that are added with each press. */
const ROWS = 50;

function Unknown({ report: { unknown, unknownCount }, language }: { report: Audit; language: LanguageSettings }) {
  const shown = useSignal(ROWS);
  const list = useRef<HTMLUListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { add } = changes.value;
  const left = leftOut.value;
  // An added word goes at once. The count follows when the dictionary has been written again.
  const words = unknown.filter(({ word }) => !left.has(word) && !add.includes(word));
  const isCut = unknownCount > unknown.length;
  const count = unknownCount - (unknown.length - words.length);

  /** The row is about to go, so its neighbour gets the focus: the same button, for whoever presses Enter again means the same again. */
  const answer = (index: number, button: 'button:first-child' | 'button:last-child', act: () => void, message: string) => {
    act();
    announce(message);
    focusSoon(() => {
      const rows = list.current?.querySelectorAll<HTMLElement>('li');
      return rows?.[Math.min(index, rows.length - 1)]?.querySelector<HTMLElement>(button) ?? title.current;
    });
  };

  if (unknownCount === 0) return null;
  return (
    <div class="stack">
      <h3 ref={title} tabIndex={-1}>
        {words.length > 0 ? t('repair.unknownTitle', { count }) : t('repair.allDone')}
      </h3>
      {words.length > 0 && <p class="reading">{t('repair.unknownBody')}</p>}
      {isCut && <p class="soft">{t('repair.unknownFirst', { count: formatNumber(unknown.length) })}</p>}
      <ul class="ruled repair-words" ref={list}>
        {words.slice(0, shown.value).map(({ word, count: times }, index) => (
          <li key={word}>
            <span class="repair-word">
              <UserText language={language}>{word}</UserText> <span class="soft small">{t('repair.times', { count: times })}</span>
            </span>
            <span class="row">
              <Button
                label={t('repair.addLabel', { word })}
                onClick={() => answer(index, 'button:first-child', () => addWord(word), t('repair.wordAdded', { word }))}
              >
                {t('repair.add')}
              </Button>
              <Button
                kind="quiet"
                label={t('repair.leaveLabel', { word })}
                onClick={() => answer(index, 'button:last-child', () => (leftOut.value = new Set([...left, word])), t('repair.wordLeft', { word }))}
              >
                {t('repair.leave')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <div class="row">
        {words.length > shown.value && (
          <Button onClick={() => (shown.value += ROWS)}>{t('repair.showMore', { count: Math.min(ROWS, words.length - shown.value) })}</Button>
        )}
        {left.size > 0 && (
          <p class="soft">
            {t('repair.leftOut', { count: left.size })}{' '}
            <Button kind="quiet" onClick={() => (leftOut.value = new Set())}>
              {t('repair.showAgain')}
            </Button>
          </p>
        )}
      </div>
    </div>
  );
}
