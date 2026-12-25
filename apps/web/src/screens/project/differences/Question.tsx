import type { Decision, Difference, DifferenceChoice, DifferenceSide, MemberAnswer, Project, Source } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { t, tx } from '../../../i18n/index.ts';
import { Button, Squiggle, UserText } from '../../../ui/index.ts';
import { keysOn } from '../words/keys.ts';
import { showDate } from '../words/WordFacts.tsx';
import { sidesInOrder } from './settle.ts';
import { SettingName, SettingValue, settingValue } from './settings.tsx';

/** One way to settle a difference. */
export interface Option {
  choice: DifferenceChoice;
  /** What stands above the button when the button alone does not say it. */
  content?: ComponentChildren;
  button: ComponentChildren;
  /** What tells two buttons that read the same apart for those who cannot see what is above them. */
  about?: string;
  facts?: ComponentChildren;
}

export function headingOf(difference: Difference): string {
  switch (difference.kind) {
    case 'word':
      return t(isAboutFix(difference.sides) ? 'differences.askFix' : 'differences.askWord');
    case 'member':
      return t('differences.askMember');
    case 'setting':
      return t('differences.askSetting');
    case 'source':
      return t('differences.askSource');
  }
}

/** Both refuse the word and only disagree on what it should be. */
const isAboutFix = ([a, b]: [DifferenceSide<Decision>, DifferenceSide<Decision>]) => a.answer!.verdict === b.answer!.verdict;

/** The ways to settle it, in the order of the number keys. */
export function optionsOf(project: Project, difference: Difference): Option[] {
  const theirs = (text: string) => <UserText language={project.language} size="plain">{text}</UserText>;
  switch (difference.kind) {
    case 'word':
      return sidesInOrder(difference).map((side) => {
        const { answer, from } = difference.sides[side];
        return { choice: side, button: wordAnswer(answer!, isAboutFix(difference.sides), theirs), facts: <Facts from={from} decision={answer!} /> };
      });
    case 'member':
      return sidesInOrder(difference).map((side) => {
        const { answer, from } = difference.sides[side];
        return {
          choice: side,
          content: <Forms project={project} answer={answer!} />,
          button: t(answer!.verdict === 'yes' ? 'differences.memberYes' : 'differences.memberNo'),
          facts: <Facts from={from} />,
        };
      });
    case 'setting':
      return sidesInOrder(difference).map((side) => {
        const { answer, from } = difference.sides[side];
        return {
          choice: side,
          content: <SettingValue path={difference.path} value={answer} />,
          button: t('differences.take'),
          about: settingValue(difference.path, answer).text,
          facts: <Facts from={from} />,
        };
      });
    case 'source': {
      const only = (choice: 0 | 1, id: string): Option => {
        const source = project.sources.find((entry) => entry.id === id)!;
        return {
          choice,
          content: <TextBeginning project={project} source={source} />,
          button: t('differences.keepOne'),
          about: `${source.title}, ${t('differences.textWords', { count: source.words })}`,
        };
      };
      return [only(0, difference.id), only(1, difference.renamed), { choice: 'both', button: t('differences.keepBoth') }];
    }
  }
}

function wordAnswer({ verdict, fix, noSuggest }: Decision, isAboutFix: boolean, theirs: (text: string) => ComponentChildren): ComponentChildren {
  if (verdict === 'yes') return t(noSuggest ? 'differences.wordYesHidden' : 'differences.wordYes');
  if (fix !== undefined) return <span>{tx('differences.wordFix', { fix: theirs(fix) })}</span>;
  return t(isAboutFix ? 'differences.noFix' : 'differences.wordNo');
}

/** What the question is about, very large when it is a word. */
export function Subject({ project, difference }: { project: Project; difference: Difference }) {
  const { language, patterns } = project;
  switch (difference.kind) {
    case 'word':
    case 'member': {
      const example = difference.kind === 'member' && patterns.find(({ id }) => id === difference.pattern)!.example.base;
      return (
        <>
          <p class="ask-word">
            <UserText language={language} size="word">
              <Squiggle key={difference.word} known={difference.kind === 'member'}>{difference.word}</Squiggle>
            </UserText>
          </p>
          {example && example !== difference.word && (
            <p class="soft ask-times">{tx('differences.taughtWith', { example: <UserText language={language} size="plain">{example}</UserText> })}</p>
          )}
        </>
      );
    }
    case 'setting':
      return <p class="difference-setting"><SettingName project={project} path={difference.path} /></p>;
    case 'source':
      return <p class="reading">{t('differences.sourceBody')}</p>;
  }
}

export function Sides({ options, onChoose }: { options: Option[]; onChoose: (choice: DifferenceChoice) => void }) {
  return (
    <ul class="sides">
      {options.map(({ choice, content, button, about, facts }, index) => (
        <li key={index} class="side" data-both={choice === 'both' || undefined}>
          <div class="side-content">{content}</div>
          <Button onClick={() => onChoose(choice)}>
            {button}
            {about !== undefined && <span class="visually-hidden" dir="auto" translate={false}>{about}</span>}
            {keysOn.value && <kbd aria-hidden="true" translate={false}>{index + 1}</kbd>}
          </Button>
          <div class="side-facts soft">{facts}</div>
        </li>
      ))}
    </ul>
  );
}

/** Who gave the answer, when, and where it came from, as far as anybody wrote that down. */
function Facts({ from, decision }: { from: string | undefined; decision?: Decision }) {
  const name = decision?.by && <bdi translate={false}>{decision.by}</bdi>;
  return (
    <>
      {name && <p>{decision?.at ? tx('differences.by', { name, date: showDate(decision.at) }) : name}</p>}
      <p>{from === undefined ? t('differences.fromHere') : tx('differences.fromFile', { file: <bdi translate={false}>{from}</bdi> })}</p>
      {decision?.note && <p dir="auto" translate={false}>{decision.note}</p>}
    </>
  );
}

function Forms({ project, answer: { forms } }: { project: Project; answer: MemberAnswer }) {
  if (forms.length === 0) return null;
  return (
    <ul class="side-forms">
      {forms.map((form) => (
        <li key={form}><UserText language={project.language}>{form}</UserText></li>
      ))}
    </ul>
  );
}

/** Enough to recognise a text by. */
const BEGINNING = 160;

function TextBeginning({ project, source: { title, text, words } }: { project: Project; source: Source }) {
  const start = text?.trimStart().slice(0, BEGINNING);
  return (
    <>
      <p><strong><bdi translate={false}>{title}</bdi></strong></p>
      <p class="soft small">{t('differences.textWords', { count: words })}</p>
      {start === undefined ? (
        <p>{t('differences.textHidden')}</p>
      ) : (
        <UserText language={project.language} size="plain" block>{start.length === BEGINNING ? `${start.replace(/\s\S*$/, '')} …` : start}</UserText>
      )}
    </>
  );
}
