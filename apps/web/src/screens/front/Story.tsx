import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { t, tx } from '../../i18n/index.ts';
import { Button, Icon, Sheet, Squiggle, UserText, WordPage } from '../../ui/index.ts';
import { splitWords } from './split-words.ts';
import { ALIKE, FORMS, ODD, STORY, TALORI } from './talori.ts';
import './story.css';

/**
 * What happens, told with pieces of the interface that work: the word can be answered and the forms tapped.
 * Nothing of it is stored.
 */
export function Story() {
  return (
    <section class="story wide">
      <div class="story-head">
        <h2>{t('front.howTitle')}</h2>
        <p class="reading">{t('front.howIntro')}</p>
      </div>
      <ol class="story-steps">
        <Step title={t('front.stepTexts')} body={t('front.stepTextsBody')}>
          <Sheet direction={TALORI.direction}>
            <p lang={TALORI.tag} translate={false}>
              {splitWords(STORY).map((piece, index) =>
                piece.isWord ? <Squiggle key={index} known={false}>{piece.text}</Squiggle> : piece.text,
              )}
            </p>
          </Sheet>
        </Step>
        <Step title={t('front.stepWords')} body={t('front.stepWordsBody')}>
          <OddWord />
        </Step>
        <Step title={t('front.stepEndings')} body={t('front.stepEndingsBody')}>
          <Forms />
        </Step>
        <Step title={t('front.stepMeasure')} body={t('front.stepMeasureBody')}>
          <div class="story-page">
            <WordPage underlined={9} label={t('front.stepMeasurePage', { count: 9 })} />
            <div>
              <p class="story-page-count" aria-hidden="true">
                {t('front.stepMeasurePage', { count: 9 })}
              </p>
              <p class="soft small">{t('front.stepMeasureInvented')}</p>
            </div>
          </div>
        </Step>
        <Step title={t('front.stepHome')} body={t('front.stepHomeBody')}>
          <ul class="ruled story-files">
            {FILES.map(([file, where]) => (
              <li key={file}>
                <Icon name="file" />
                <span class="story-file" translate={false}>
                  <bdi>{file}</bdi>
                </span>
                <span>{t(where)}</span>
              </li>
            ))}
          </ul>
        </Step>
      </ol>
    </section>
  );
}

const FILES = [
  ['talori.oxt', 'front.stepHomeLibreOffice'],
  ['talori.xpi', 'front.stepHomeFirefox'],
  ['talori.html', 'front.stepHomeHtml'],
  ['talori.zip', 'front.stepHomeZip'],
  ['talori.tsv', 'front.stepHomeKeyman'],
] as const;

function Step({ title, body, children }: { title: string; body: string; children: ComponentChildren }) {
  return (
    <li class="story-step">
      <div class="story-text">
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
      <div class="story-piece">{children}</div>
    </li>
  );
}

function OddWord() {
  const [answer, setAnswer] = useState<'yes' | 'no' | 'near' | null>(null);
  const shown = answer === 'near' ? ODD.near : ODD.word;
  const known = answer === 'yes' || answer === 'near';
  const near = <UserText language={TALORI} size="plain">{ODD.near}</UserText>;
  return (
    <div class="odd-word">
      <p class="soft">{t('front.stepWordsAsk')}</p>
      <p class="odd-word-shown">
        <UserText language={TALORI} size="word">
          <Squiggle known={known}>{shown}</Squiggle>
        </UserText>
      </p>
      <p>
        <UserText language={TALORI}>
          {ODD.before}
          <mark>{shown}</mark>
          {ODD.after}
        </UserText>
      </p>
      <p>{tx('front.stepWordsNear', { word: near, count: ODD.nearCount })}</p>
      <div class="row">
        <Button icon="check" pressed={answer === 'yes'} onClick={() => setAnswer(answer === 'yes' ? null : 'yes')}>
          {t('front.stepWordsYes')}
        </Button>
        <Button icon="cross" pressed={answer === 'no'} onClick={() => setAnswer(answer === 'no' ? null : 'no')}>
          {t('front.stepWordsNo')}
        </Button>
        <Button pressed={answer === 'near'} onClick={() => setAnswer(answer === 'near' ? null : 'near')}>
          <span>{tx('front.stepWordsShould', { word: near })}</span>
        </Button>
      </div>
      <p class="odd-word-answer" aria-live="polite">
        {answer === 'yes' && tx('front.stepWordsDoneYes', { word: <UserText language={TALORI} size="plain">{ODD.word}</UserText> })}
        {answer === 'no' && tx('front.stepWordsDoneNo', { word: <UserText language={TALORI} size="plain">{ODD.word}</UserText> })}
        {answer === 'near' && tx('front.stepWordsDoneNear', { word: near })}
      </p>
    </div>
  );
}

function Forms() {
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const toggle = (form: string) => {
    const next = new Set(wrong);
    if (!next.delete(form)) next.add(form);
    setWrong(next);
  };
  return (
    <div class="forms">
      <p class="forms-label">{t('front.stepEndingsForms')}</p>
      <p class="forms-typed" lang={TALORI.tag} dir={TALORI.direction} translate={false}>
        {FORMS.map((parts) => (
          <span key={parts.length}>
            {parts.map((part, index) => (index === 0 ? part : <mark key={index}>{part}</mark>))}
          </span>
        ))}
      </p>
      <p class="forms-label">{t('front.stepEndingsAlike')}</p>
      <div class="forms-grid" lang={TALORI.tag} dir={TALORI.direction} translate={false}>
        {ALIKE.flatMap(({ base, seen }) =>
          FORMS.map((parts, column) => {
            const form = [base, ...parts.slice(1)].join('');
            return (
              <button
                key={form}
                type="button"
                class="form"
                data-guessed={!seen[column] || undefined}
                aria-pressed={!wrong.has(form)}
                onClick={() => toggle(form)}
              >
                {form}
              </button>
            );
          }),
        )}
      </div>
      <p class="soft small">{t('front.stepEndingsKey')}</p>
    </div>
  );
}
