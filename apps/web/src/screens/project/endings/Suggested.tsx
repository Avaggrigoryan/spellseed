import { signal, useSignal } from '@preact/signals';
import { describeOp, titleCase, type EndingSuggestion, type LanguageSettings, type Project } from '@spellseed/core';
import { t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Button, Progress, UserText } from '../../../ui/index.ts';

const SHOWN = 5;

/** Endings somebody said no to. Only until the page is closed: it is a matter of taste, not part of the dictionary. */
const dismissed = signal<ReadonlySet<string>>(new Set());
const keyOf = ({ op }: EndingSuggestion) => describeOp(op).short;

interface Props {
  project: Project;
  onTeach: (start: { base: string; forms: string[] }) => void;
}

/** What the texts themselves suggest, as questions. Counted only when somebody opens the drawer. */
export function Suggested({ project, onTeach }: Props) {
  const isOpen = useSignal(false);
  const shown = useSignal(SHOWN);
  const answer = useLive(
    () => (isOpen.value && store.project.value ? {} : null),
    () => worker.call('suggestions'),
  );
  const found = answer.value.value?.filter((suggestion) => !dismissed.value.has(keyOf(suggestion)));
  return (
    <details class="drawer" onToggle={(event) => (isOpen.value = event.currentTarget.open)}>
      <summary>{t('endings.suggested')}</summary>
      <p class="reading">{t('endings.suggestedBody')}</p>
      {!found ? (
        <Progress label={t('endings.suggestedLooking')} />
      ) : found.length === 0 ? (
        <p>{t('endings.suggestedNone')}</p>
      ) : (
        <>
          <ul class="ruled">
            {found.slice(0, shown.value).map((suggestion) => (
              <Question
                key={keyOf(suggestion)}
                language={project.language}
                suggestion={suggestion}
                onTeach={onTeach}
                onNo={() => (dismissed.value = new Set(dismissed.value).add(keyOf(suggestion)))}
              />
            ))}
          </ul>
          {found.length > shown.value && <Button onClick={() => (shown.value += SHOWN)}>{t('endings.suggestedMore')}</Button>}
        </>
      )}
    </details>
  );
}

interface QuestionProps {
  language: LanguageSettings;
  suggestion: EndingSuggestion;
  onTeach: Props['onTeach'];
  onNo: () => void;
}

function Question({ language, suggestion, onTeach, onNo }: QuestionProps) {
  const { op, pairs, examples, doubtful } = suggestion;
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  // Names seldom take all the forms that other words take.
  const first = examples.find(({ base }) => base !== titleCase(base, language.casing)) ?? examples[0];
  if (!first) return null;
  return (
    <li class="suggestion">
      <h2>{tx('endings.suggestedAsk', { ending: theirs(describeOp(op).short) })}</h2>
      <p>{t('endings.suggestedPairs', { count: pairs })}</p>
      <Pairs language={language} pairs={examples} />
      {doubtful.length > 0 && (
        <>
          <p class="soft">{t('endings.suggestedDoubtful')}</p>
          <Pairs language={language} pairs={doubtful} />
        </>
      )}
      <div class="row">
        <Button onClick={() => onTeach({ base: first.base, forms: [first.form] })}>
          <span>{tx('endings.suggestedTeach', { word: theirs(first.base) })}</span>
        </Button>
        <Button label={`${t('endings.suggestedNo')}, ${describeOp(op).short}`} onClick={onNo}>{t('endings.suggestedNo')}</Button>
      </div>
    </li>
  );
}

function Pairs({ language, pairs }: { language: LanguageSettings; pairs: { base: string; form: string }[] }) {
  return (
    <ul class="pairs">
      {pairs.map(({ base, form }) => (
        <li key={base}>
          <UserText language={language} size="plain">{`${base} – ${form}`}</UserText>
        </li>
      ))}
    </ul>
  );
}
