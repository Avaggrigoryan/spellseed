import { useSignal } from '@preact/signals';
import { deriveOp, type Pattern, type Project } from '@spellseed/core';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import type { Live } from '../../../state/live.ts';
import { AS_TYPED, Button, Field, focusSoon, Progress, RadioGroup, TextField, UserText } from '../../../ui/index.ts';
import type { Starter } from '../../../worker/endings.ts';
import { readWord } from '../words/answers.ts';
import { OpWord } from './OpWord.tsx';
import { newOps, type Lesson } from './patterns.ts';

const RELATIVES = 14;
const STARTERS = 8;

interface Props {
  project: Project;
  /** The pattern to change. Without one, a new one is taught. */
  pattern?: Pattern;
  /** What stands in the fields at first. */
  start?: Pick<Lesson, 'base' | 'forms'>;
  onSave: (lesson: Lesson, toAll: boolean) => void;
  onCancel?: (() => void) | undefined;
}

/** What stands in the fields. */
interface Draft {
  base: string;
  forms: string[];
  name: string;
  toAll: boolean;
}

/** What somebody had typed before they went to look at another place, by what they were teaching. */
const unfinished = new Map<string, Draft>();
export const forgetUnfinished = (): void => unfinished.clear();

/** One word and its forms. What each form adds or takes off lights up while it is typed. */
export function Teach({ project, pattern, start, onSave, onCancel }: Props) {
  const { language } = project;
  const about = pattern?.id ?? JSON.stringify(start ?? null);
  const first = useMemo((): Draft => {
    const { base, forms } = pattern?.example ?? start ?? { base: '', forms: [] };
    return { base, forms: [...forms, ''], name: pattern && pattern.name !== base ? pattern.name : '', toAll: false };
  }, []);
  const begun = useMemo(() => unfinished.get(about) ?? first, []);
  const base = useSignal(begun.base);
  const forms = useSignal(begun.forms);
  const name = useSignal(begun.name);
  const toAll = useSignal(begun.toAll);
  const isFinished = useRef(false);
  useLayoutEffect(() => () => {
    const draft: Draft = { base: base.value, forms: forms.value, name: name.value, toAll: toAll.value };
    if (isFinished.current || JSON.stringify(draft) === JSON.stringify(first)) unfinished.delete(about);
    else unfinished.set(about, draft);
  }, []);
  const tried = useSignal(false);
  const baseField = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const starters = useLive(
    () => (pattern || !store.project.value ? null : { count: STARTERS }),
    (question) => worker.call('starters', question),
  );
  const relatives = useLive(
    () => store.project.value && { word: base.value, count: RELATIVES },
    (question) => worker.call('relatives', question),
  );
  // They stand above the fields for the forms and the button, and would push both away under the hand. So a word that is there
  // from the beginning waits for them. With a new word they come in as long as no form is written, or while somebody is still
  // at the word itself. For whoever has gone on by then there is a
  // button, which has its room from the start.
  const related = relatives.value.value;
  const isWaiting = begun.base !== '' && !related && !relatives.error.value;
  const shownRelated = useRef(begun.base === '' ? [] : undefined as string[] | undefined);
  const [, setAsked] = useState(0);
  const isAtForms = forms.value.some((form) => form.trim() !== '') && !baseField.current?.contains(document.activeElement);
  if (!shownRelated.current || !isAtForms) shownRelated.current = related;

  const showRelated = () => {
    shownRelated.current = related;
    setAsked((times) => times + 1);
    focusSoon(() => list.current!.parentElement!.querySelector<HTMLElement>('.pick'));
  };

  useLayoutEffect(() => {
    // The page begins with the focus on its heading. Whoever has gone on from there meanwhile is left alone.
    if (isWaiting || pattern || !start || !document.activeElement?.matches('body, h1')) return;
    const field = list.current!.querySelector<HTMLInputElement>('li:last-child input')!;
    // Safari scrolls to a field all the same as long as it does not know where that stands.
    field.getBoundingClientRect();
    field.focus({ preventScroll: true });
  }, [isWaiting]);

  const word = readWord(base.value, language);
  const read = forms.value.map((form) => readWord(form, language));
  const good = [...new Set(read.filter((form) => form !== null && form !== word))] as string[];
  const isReady = word !== null && good.length > 0 && forms.value.every((form, index) => form.trim() === '' || read[index] !== null);
  const lesson: Lesson = { base: word ?? '', forms: good, name: name.value.trim() };
  const added = pattern && isReady ? newOps(pattern, lesson).length : 0;
  const others = pattern ? pattern.members.filter(({ word: member, verdict }) => verdict === 'yes' && member !== word).length : 0;

  const setForm = (index: number, text: string) => {
    const next = [...forms.value];
    next[index] = text;
    // There is always an empty one to go on with.
    if (next.at(-1)!.trim() !== '') next.push('');
    forms.value = next;
  };
  /** Adds the form, or takes it out again. */
  const toggleForm = (text: string) => {
    const written = forms.value.filter((form) => form.trim() !== '');
    const others = written.filter((form) => readWord(form, language) !== text);
    forms.value = others.length < written.length ? [...others, ''] : [...written, text, ''];
  };
  const tidy = () => {
    forms.value = [...forms.value.filter((form) => form.trim() !== ''), ''];
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    tried.value = true;
    isFinished.current = isReady;
    if (isReady) onSave(lesson, toAll.value);
    else focusSoon(() => (event.target as HTMLElement).querySelector<HTMLElement>('[aria-invalid=true]'));
  };
  const cancel = () => {
    isFinished.current = true;
    onCancel!();
  };

  const formError = (index: number): string | undefined => {
    if (!tried.value) return undefined;
    if (forms.value[index]!.trim() !== '' && read[index] === null) return t('endings.notAWord');
    return index === 0 && good.length === 0 ? t('endings.noForms') : undefined;
  };

  if (isWaiting) return <div class="teach"><div class="teach-base"><Progress label={t('endings.looking')} /></div></div>;
  return (
    <form class="teach" onSubmit={submit}>
      <div class="teach-base" ref={baseField}>
        <TextField
          label={t('endings.base')}
          hint={t('endings.baseHint')}
          error={tried.value && word === null ? t('endings.notAWord') : undefined}
          user={{ lang: language.tag, dir: language.direction }}
          value={base.value}
          onValue={(value) => (base.value = value)}
        />
        {!pattern && base.value === '' && (
          <Starters
            project={project}
            found={starters}
            onPick={(starter) => {
              base.value = starter;
              list.current!.querySelector('input')!.focus();
            }}
          />
        )}
      </div>
      <fieldset class="field teach-forms">
        <legend>{t('endings.forms')}</legend>
        {word && <Relatives project={project} base={base.value} found={shownRelated.current ?? []} typed={good} onPick={toggleForm} />}
        {word && !shownRelated.current?.length && (
          <p data-hidden={!related?.length || undefined}>
            <Button kind="quiet" onClick={showRelated}>{t('endings.relativesShow')}</Button>
          </p>
        )}
        <p class="field-hint">{t('endings.formsHint')}</p>
        <ol ref={list}>
          {forms.value.map((form, index) => {
            const error = formError(index);
            return (
              <li key={index}>
                <Field label={<span class="visually-hidden">{t('endings.formNumber', { number: index + 1 })}</span>} error={error}>
                  {(control) => (
                    <div class="teach-form">
                      <input
                        {...control}
                        class="input input-user"
                        lang={language.tag}
                        dir={language.direction}
                        {...AS_TYPED}
                        value={form}
                        aria-describedby={[control['aria-describedby'], `${control.id}-made`].filter(Boolean).join(' ')}
                        onInput={(event) => setForm(index, event.currentTarget.value)}
                        onBlur={(event) => {
                          // Not while another of the fields is about to be used: they would move under the hand.
                          // Browsers send this event also when the form goes away; then there is no list any more.
                          if (list.current && !list.current.contains(event.relatedTarget as Node | null)) tidy();
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' || form.trim() === '') return;
                          event.preventDefault();
                          list.current!.querySelectorAll('input')[index + 1]?.focus();
                        }}
                      />
                      <div class="teach-made" id={`${control.id}-made`}>
                        <Made project={project} base={word} form={read[index]!} />
                      </div>
                    </div>
                  )}
                </Field>
              </li>
            );
          })}
        </ol>
        {word && good.length > 0 && <p class="soft small">{t('endings.key')}</p>}
      </fieldset>
      {pattern && (
        <TextField label={t('endings.name')} hint={t('endings.nameHint')} optional maxLength={80} value={name.value} onValue={(value) => (name.value = value)} />
      )}
      {added > 0 && others > 0 && (
        <RadioGroup
          legend={t('endings.newForms', { count: added })}
          value={toAll.value ? 'all' : 'later'}
          onValue={(value) => (toAll.value = value === 'all')}
          options={[
            { value: 'later', label: t('endings.newFormsLater') },
            { value: 'all', label: t('endings.newFormsAll', { count: others }) },
          ]}
        />
      )}
      <div class="row">
        <Button kind="primary" large={!pattern} type="submit">{t(pattern ? 'endings.save' : 'endings.find')}</Button>
        {onCancel && <Button kind="quiet" onClick={cancel}>{t('common.cancel')}</Button>}
      </div>
    </form>
  );
}

/** What became of the word in this form. */
function Made({ project: { language }, base, form }: { project: Project; base: string | null; form: string | null }) {
  if (!base || !form) return null;
  if (form === base) return <>{t('endings.sameWord')}</>;
  const result = deriveOp(base, form);
  if ('op' in result) return <OpWord language={language} op={result.op} base={base} />;
  return <>{tx('endings.irregular', { word: <UserText language={language} size="plain">{base}</UserText> })}</>;
}

interface PickProps {
  project: Project;
  onPick: (word: string) => void;
}

/** Words of the texts that could be forms of the one being taught. */
function Relatives({ project: { language }, base, found, typed, onPick }: PickProps & { base: string; found: string[]; typed: string[] }) {
  if (found.length === 0) return null;
  return (
    <div class="picks">
      <p>{tx('endings.relatives', { word: <UserText language={language} size="plain">{base}</UserText> })}</p>
      <Picks language={language} words={found} picked={typed} onPick={onPick} />
    </div>
  );
}

/** Words that occur in many forms, for those who do not know where to begin. */
function Starters({ project: { language }, found: { value, busy }, onPick }: PickProps & { found: Live<Starter[]> }) {
  // The fields for the forms wait for it, too.
  if (!value.value && busy.value) return <Progress label={t('words.reading')} />;
  const words = value.value?.map(({ word }) => word) ?? [];
  if (words.length === 0) return null;
  return (
    <div class="picks">
      <p>{t('endings.startersTitle')}</p>
      <Picks language={language} words={words} onPick={onPick} />
    </div>
  );
}

interface PicksProps {
  language: Project['language'];
  words: string[];
  /** Those that are taken already, when a second tap gives them back. */
  picked?: string[];
  onPick: (word: string) => void;
}

function Picks({ language, words, picked, onPick }: PicksProps) {
  return (
    <ul>
      {words.map((word) => (
        <li key={word}>
          <button type="button" class="pick" aria-pressed={picked?.includes(word)} onClick={() => onPick(word)}>
            <UserText language={language} size="plain">{word}</UserText>
          </button>
        </li>
      ))}
    </ul>
  );
}
