import { createProject, writingFit } from '@spellseed/core';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { locale, t } from '../../i18n/index.ts';
import { go } from '../../router.ts';
import { store } from '../../state/index.ts';
import { Button, Combobox, Dialog, Notice, RadioGroup, SelectField, TextField, type ComboboxOption } from '../../ui/index.ts';
import {
  languageOf, readTag, scriptName, scriptOf, SCRIPTS, searchLanguages, settingsFor, tagForName, useLanguages, withScript,
} from './languages.ts';
import './new.css';

interface Choice {
  /** Without a script that goes without saying. */
  tag: string;
  englishName: string;
  /** The name was typed and is not in the list, so its code is only a guess. */
  typed: boolean;
}

/** Asks for the language and makes an empty project. Lives at #/new, on top of the front page. */
export function NewProject() {
  const languages = useLanguages(locale.value);
  const entries = languages ?? [];
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [ownName, setOwnName] = useState('');
  const [script, setScript] = useState('Latn');
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const isCreating = useRef(false);
  const isShown = useRef(true);
  useEffect(() => () => void (isShown.current = false), []);

  const found = useMemo(() => searchLanguages(entries, query), [languages, query]);
  const typedTag = readTag(query);
  const typed = query.trim();
  const isKnownTag = found.some((entry) => entry.tag === typedTag?.toLowerCase());

  const options: ComboboxOption[] = found.map((entry) => ({
    id: entry.tag,
    label: entry.name,
    note: (
      <>
        {entry.own && entry.own !== entry.name && (
          <bdi lang={entry.tag} translate={false}>
            {entry.own}
          </bdi>
        )}{' '}
        <code>{entry.tag}</code>
      </>
    ),
  }));
  // While the list is on its way nobody can say that a language is not in it.
  if (languages && typedTag && !isKnownTag && /^[a-z]{2,3}(-|$)/.test(typed)) options.push({ id: '#tag', label: t('new.useTag', { tag: typedTag }) });
  if (languages && typed && !choice && (found.length === 0 || found.every((entry) => entry.name.toLowerCase() !== typed.toLowerCase()))) {
    options.push({ id: '#name', label: t('new.useTyped', { name: typed }), note: t('new.useTypedNote') });
  }

  /** `shown` is what the field says from now on. */
  const take = (next: Choice, shown: string, own: string) => {
    setChoice(next);
    setQuery(shown);
    setOwnName(own);
    setCode(next.tag);
    setScript(scriptOf(next.tag));
    setDirection(settingsFor(next.tag).direction);
  };

  const choose = (id: string) => {
    if (id === '#name') return take({ tag: tagForName(typed), englishName: typed, typed: true }, typed, typed);
    const tag = id === '#tag' ? typedTag! : id;
    const entry = entries.find((candidate) => candidate.tag === languageOf(tag));
    if (entry) take({ tag, englishName: entry.englishName, typed: false }, entry.name, entry.own || entry.name);
    else take({ tag, englishName: '', typed: false }, tag, '');
  };

  const base = choice?.typed ? readTag(code) : (choice?.tag ?? null);
  const usual = base ? scriptOf(base) : 'Latn';
  const tag = base && script !== usual ? readTag(withScript(base, script)) : base;
  const poor = tag !== null && writingFit(tag).fit === 'poor';

  const chooseScript = (next: string) => {
    setScript(next);
    if (base) setDirection(settingsFor(next === usual ? base : withScript(base, next)).direction);
  };

  // A code typed for a language without one may bring its own script along.
  useEffect(() => {
    if (choice?.typed && base) setScript(scriptOf(base));
  }, [base]);

  const nameMissing = ownName.trim() === '';
  const create = async (event: Event) => {
    event.preventDefault();
    setTried(true);
    // Two quick presses come before `busy` is on the screen.
    if (!choice || !tag || nameMissing || isCreating.current) return;
    isCreating.current = true;
    setBusy(true);
    const language = { ...settingsFor(tag), name: ownName.trim(), englishName: choice.englishName || undefined, direction };
    // Asks the browser not to clear the storage when space runs low. It may say no, and nothing depends on it.
    void navigator.storage?.persist?.();
    const id = await store.add(createProject(language));
    // Closed meanwhile: the project is in the list, and the address belongs to somebody else now.
    if (!isShown.current) return;
    go({ name: 'project', id, place: 'texts' }, { replace: true });
  };

  return (
    <Dialog title={t('new.title')} onClose={() => go({ name: 'front' }, { replace: true })}>
      <form class="stack new-project" onSubmit={(event) => void create(event)} noValidate>
        <Combobox
          label={t('new.language')}
          hint={t('new.languageHint')}
          error={tried && !choice ? t('new.languageMissing') : undefined}
          value={query}
          onValue={(value) => {
            setQuery(value);
            setChoice(null);
          }}
          options={options}
          onChoose={choose}
          status={!languages ? t('common.loading') : found.length > 0 ? t('new.results', { count: found.length }) : t('new.noResults')}
        />

        {choice && (
          <>
            {choice.typed ? (
              <TextField
                label={t('new.tag')}
                hint={t('new.tagHint')}
                error={base ? undefined : t('new.tagWrong', { tag: code })}
                value={code}
                onValue={setCode}
              />
            ) : (
              <p class="soft small">{t('new.chosen', { tag: tag ?? choice.tag })}</p>
            )}
            <TextField
              label={t('new.ownName')}
              hint={t('new.ownNameHint')}
              error={tried && nameMissing ? t('new.nameMissing') : undefined}
              value={ownName}
              onValue={setOwnName}
              user={{ lang: tag ?? '', dir: direction }}
            />
            <SelectField
              label={t('new.script')}
              value={script}
              onValue={chooseScript}
              options={[
                { value: usual, label: t('new.scriptUsual', { script: scriptName(usual, locale.value) }) },
                ...SCRIPTS.filter((other) => other !== usual).map((other) => ({ value: other, label: scriptName(other, locale.value) })),
              ]}
            />
            <RadioGroup
              legend={t('new.direction')}
              value={direction}
              onValue={setDirection}
              options={[
                { value: 'ltr', label: t('new.ltr') },
                { value: 'rtl', label: t('new.rtl') },
              ]}
            />
            {poor && (
              <Notice kind="problem" title={t('new.poorTitle')}>
                <p>{t('new.poorSpaces', { script: scriptName(script, locale.value) })}</p>
              </Notice>
            )}
          </>
        )}

        <div class="dialog-actions">
          <Button kind="primary" type="submit" disabled={busy}>
            {poor ? t('new.createAnyway') : t('new.create')}
          </Button>
          <Button kind="quiet" onClick={() => go({ name: 'front' }, { replace: true })}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
