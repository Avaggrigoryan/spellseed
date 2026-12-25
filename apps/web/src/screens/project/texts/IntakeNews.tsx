import type { LanguageSettings } from '@spellseed/core';
import { t, tx } from '../../../i18n/index.ts';
import { openInRepair } from '../../../state/files.ts';
import { store } from '../../../state/index.ts';
import { Button, Notice, Progress, UserText } from '../../../ui/index.ts';
import { EncodingChoice } from './EncodingChoice.tsx';
import { problemText, type intake } from './intake.ts';
import type { ListFile } from './WordListDialog.tsx';

interface Props {
  news: ReturnType<typeof intake>;
  language: LanguageSettings;
  /** Opens a file as a list of words. */
  onList: (file: ListFile) => void;
}

/** What came of the files somebody added: progress, questions, and what could not be read and why. */
export function IntakeNews({ news, language, onList }: Props) {
  const { work, problems, questions, already, damaged, lists } = news;
  const [question] = questions.value;
  const name = (text: string) => <strong translate={false}>{text}</strong>;
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  const listTexts = store.project.value!.sources.filter(({ id }) => lists.value.includes(id));
  return (
    <>
      {work.value && <Progress label={t('texts.reading', { count: work.value.files })} share={work.value.share} onCancel={() => news.cancel()} />}
      {problems.value.length > 0 && (
        <Notice kind="problem" title={t('texts.problemsTitle', { count: problems.value.length })} onClose={() => (problems.value = [])}>
          <ul class="stack intake-list">
            {problems.value.map(({ file, problem, detail }, index) => (
              <li key={index}>
                <p>
                  {name(file.name)}
                  <br />
                  {problemText(problem, detail)}
                </p>
                {/\.dic$/i.test(file.name) && problem === 'word-list' && (
                  <Button kind="quiet" onClick={() => void openAsList(file, onList)}>
                    {t('texts.openAsList')}
                  </Button>
                )}{' '}
                {(problem === 'word-list' || problem === 'dictionary') && (
                  <Button kind="quiet" onClick={() => void openInRepair(file)}>
                    {t('repair.openThere')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {already.value.length > 0 && (
        <Notice onClose={() => (already.value = [])}>
          <p>{t('texts.already', { count: already.value.length })}</p>
          <ul>
            {already.value.map((title, index) => (
              <li key={index}>{theirs(title)}</li>
            ))}
          </ul>
        </Notice>
      )}
      {damaged.value.map(({ title, count }, index) => (
        <Notice key={title} onClose={() => (damaged.value = damaged.value.filter((_, other) => other !== index))}>
          <p>{tx('texts.damaged', { title: theirs(title), count })}</p>
        </Notice>
      ))}
      {listTexts.map((source) => (
        <Notice key={source.id} onClose={() => (lists.value = lists.value.filter((id) => id !== source.id))}>
          <p>{tx('texts.looksLikeList', { title: theirs(source.title) })}</p>
          <div class="row">
            <Button
              onClick={() => {
                const bytes = new TextEncoder().encode(source.text);
                onList({ name: `${source.title}.txt`, bytes, replaces: source.id });
              }}
            >
              {t('texts.openAsList')}
            </Button>
          </div>
        </Notice>
      ))}
      {question && (
        <EncodingChoice
          key={question.file.name}
          title={tx('texts.encodingQuestion', { file: name(question.file.name) })}
          language={language}
          previews={question.previews}
          others={questions.value.length - 1}
          onChoose={(encoding, forAll) => void news.choose(encoding, forAll)}
          onNone={() => news.skip()}
        />
      )}
    </>
  );
}

async function openAsList(file: File, onList: Props['onList']): Promise<void> {
  onList({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
}
