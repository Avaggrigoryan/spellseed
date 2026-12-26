import { useSignal } from '@preact/signals';
import type { LanguageSettings, Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { t, tx } from '../../../i18n/index.ts';
import { store, type ChangeLabel } from '../../../state/index.ts';
import { Button, Checkbox, FieldError, RadioGroup, SelectField, TextField, UserText } from '../../../ui/index.ts';
import type { CleaningDraft } from '../../../worker/effect.ts';
import type { FoundMark, LetterFacts } from '../../../worker/letters.ts';
import { roleOf, withApostrophe, withIgnored, withoutCapitals, withoutReplacement, withReplacement, withRole, type Role } from './draft.ts';
import { EffectPreview } from './EffectPreview.tsx';
import { Examples, Glyph } from './Glyph.tsx';
import { nameOf, nameOrCode, visible } from './names.ts';

interface Wish {
  draft: CleaningDraft;
  label: ChangeLabel;
}

/** What a wish makes of the settings there are. The effect of another one may be applied before it, and has to hold. */
type Draft = (now: Project) => CleaningDraft;
type Wanted = (draft: Draft, label: ChangeLabel) => void;

interface SettingProps {
  title: string;
  project: Project;
  children: (want: Wanted, wish: Wish | null) => ComponentChildren;
}

/** One question about the spelling. What is chosen shows its effect first and holds only when it is applied. */
function Setting({ title, project, children }: SettingProps) {
  const wanted = useSignal<{ number: number; draft: Draft; label: ChangeLabel } | null>(null);
  const want: Wanted = (draft, label) => (wanted.value = { number: (wanted.value?.number ?? 0) + 1, draft, label });
  const wish = wanted.value && { draft: wanted.value.draft(project), label: wanted.value.label };
  return (
    <div class="stack letter-setting">
      <h3 class="letter-setting-title">{title}</h3>
      {children(want, wish)}
      {wish && <EffectPreview key={wanted.value!.number} {...wish} language={project.language} onDone={() => (wanted.value = null)} />}
    </div>
  );
}

const ROLES = ['ends', 'inside', 'edge'] as const;
const CASINGS = ['default', 'turkic', 'none'] as const;

export function Settings({ project, facts, apostrophes }: { project: Project; facts: LetterFacts; apostrophes: readonly string[] }) {
  const { language, clean } = project;
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  const signs = facts.inner.filter(({ char }) => !apostrophes.includes(char));
  const { capitals, marks, mixed, hyphen } = facts;
  // Inside á the acute cannot be told apart by the program, so there is no choice to offer.
  const isFixed = ({ char, partOf }: FoundMark) => partOf.length > 0 && !language.ignoreChars.includes(char);
  const fixedMarks = marks.filter(isFixed);
  const freeMarks = marks.filter((mark) => !isFixed(mark) && mark.count > 0);
  const absentMarks = marks.filter(({ count }) => count === 0);
  return (
    <section class="stack" aria-labelledby="spelling">
      <h2 id="spelling" class="letters-heading">
        {t('letters.settingsTitle')}
      </h2>
      <p class="reading">{t('letters.settingsBody')}</p>

      <Setting title={t('letters.apostropheTitle')} project={project}>
        {(want, wish) => <Apostrophe language={language} facts={facts} all={apostrophes} want={want} wish={wish} />}
      </Setting>

      <Setting title={t('letters.signsTitle')} project={project}>
        {(want, wish) => (
          <>
            <p class="reading">{t('letters.signsBody')}</p>
            <ul class="stack signs">
              {signs.map(({ char, examples, edge }) => (
                <li key={char} class="odd-letter">
                  <Glyph char={char} language={language} />
                  <div class="stack">
                    <SelectField
                      label={tx('letters.sign', { sign: nameOf(char) ?? theirs(char) })}
                      value={roleOf(char, { ...language, ...(wish?.label.values?.sign === char ? wish.draft.language : {}) })}
                      onValue={(role) =>
                        want((now) => ({ language: withRole(char, role as Role, now.language) }), { key: 'letters.stepSign', values: { sign: char } })
                      }
                      options={ROLES.map((role) => ({ value: role, label: t(`letters.role_${role}`) }))}
                    />
                    <Examples words={[...new Set([...examples, ...edge.examples])].slice(0, 4)} chars={[char]} language={language} />
                  </div>
                </li>
              ))}
            </ul>
            <AddSign language={language} known={signs.map(({ char }) => char)} want={want} />
          </>
        )}
      </Setting>

      <HyphenSetting language={language} hyphen={hyphen} />

      {marks.length > 0 && (
        <Setting title={t('letters.marksTitle')} project={project}>
          {(want, wish) => (
            <>
              <p class="reading">{t('letters.marksBody')}</p>
              <ul class="stack signs">
                {freeMarks.map(({ char, count, examples }) => (
                  <li key={char} class="odd-letter">
                    <Glyph char={char} language={language} />
                    <div class="stack">
                      <Checkbox
                        label={t('letters.markIgnored', { count, name: nameOrCode(char) })}
                        checked={(wish?.label.values?.sign === visible(char) ? wish.draft : { language }).language!.ignoreChars!.includes(char)}
                        onChecked={(ignored) =>
                          want((now) => ({ language: withIgnored(char, ignored, now.language) }), { key: 'letters.stepMark', values: { sign: visible(char) } })
                        }
                      />
                      <Examples words={examples} chars={[char]} language={language} />
                    </div>
                  </li>
                ))}
              </ul>
              {absentMarks.length > 0 && (
                <p class="reading">{tx('letters.marksAbsent', { marks: theirs(absentMarks.map(({ char }) => visible(char)).join('  ')) })}</p>
              )}
              {fixedMarks.length > 0 && (
                <p class="reading">
                  {tx('letters.marksFixed', {
                    marks: theirs(fixedMarks.map(({ char }) => visible(char)).join('  ')),
                    letters: theirs(fixedMarks.flatMap(({ partOf }) => partOf.slice(0, 2)).slice(0, 4).join('  ')),
                  })}
                </p>
              )}
            </>
          )}
        </Setting>
      )}

      {capitals && (
        <Setting title={t('letters.capitalsTitle')} project={project}>
          {(want, wish) => (
            <>
              {capitals.example && (
                <p class="reading">{tx('letters.capitalsExample', { word: <UserText language={language}>{capitals.example}</UserText> })}</p>
              )}
              <RadioGroup
                legend={<span class="visually-hidden">{t('letters.capitalsTitle')}</span>}
                value={wish?.draft.language?.casing ?? language.casing}
                onValue={(casing) => want(() => ({ language: { casing } }), { key: 'letters.stepCapitals' })}
                options={CASINGS.map((casing) => ({ value: casing, label: t(`letters.casing_${casing}`) }))}
              />
            </>
          )}
        </Setting>
      )}

      {(mixed.words > 0 || !clean.fixMixedScripts) && (
        <Setting title={t('letters.repairTitle')} project={project}>
          {(want, wish) => (
            <Checkbox
              label={t('letters.repair')}
              hint={t('letters.repairHint', { count: mixed.words })}
              checked={wish?.draft.clean?.fixMixedScripts ?? clean.fixMixedScripts}
              onChecked={(fixMixedScripts) => want(() => ({ clean: { fixMixedScripts } }), { key: 'letters.stepRepair' })}
            />
          )}
        </Setting>
      )}

      <Setting title={t('letters.replaceTitle')} project={project}>
        {(want) => <Replacements project={project} want={want} />}
      </Setting>
    </section>
  );
}

const AS_TYPED = 'as-typed';

function Apostrophe({ language, facts, all, want, wish }: { language: LanguageSettings; facts: LetterFacts; all: readonly string[]; want: Wanted; wish: Wish | null }) {
  const typed = facts.apostrophes.map(({ char }) => char);
  const offered = [...new Set([...(language.apostrophe ? [language.apostrophe] : []), ...typed, "'", '’', 'ʼ'])];
  const now = wish?.draft.language?.apostrophe !== undefined ? wish.draft.language.apostrophe : language.apostrophe;
  /** What one of them may do, all of them may. */
  const own = now ?? typed[0] ?? "'";
  return (
    <>
      <p class="reading">{t('letters.apostropheBody')}</p>
      {facts.apostrophes.length > 0 && (
        <ul class="stack signs">
          {facts.apostrophes.map(({ char, count, examples }) => (
            <li key={char} class="odd-letter">
              <Glyph char={char} language={language} />
              <div class="stack">
                <p>{t('letters.apostropheFound', { count, name: nameOf(char) ?? char })}</p>
                <Examples words={examples} chars={[char]} language={language} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <SelectField
        label={t('letters.apostropheChoose')}
        value={now ?? AS_TYPED}
        onValue={(value) => {
          const apostrophe = value === AS_TYPED ? null : value;
          want((now) => ({ language: withApostrophe(apostrophe, typed, all, now.language) }), { key: 'letters.stepApostrophe' });
        }}
        options={[...offered.map((char) => ({ value: char, label: `${char}  ${nameOf(char) ?? ''}` })), { value: AS_TYPED, label: t('letters.apostropheAsTyped') }]}
      />
      <SelectField
        label={t('letters.apostropheRole')}
        value={roleOf(own, { ...language, ...wish?.draft.language })}
        onValue={(role) => want((now) => ({ language: withRole(own, role as Role, now.language) }), { key: 'letters.stepSign', values: { sign: own } })}
        options={ROLES.map((role) => ({ value: role, label: t(`letters.role_${role}`) }))}
      />
      {facts.apostropheEdges.length > 0 && <Examples words={facts.apostropheEdges} chars={all} language={language} />}
    </>
  );
}

function AddSign({ language, known, want }: { language: LanguageSettings; known: string[]; want: Wanted }) {
  const text = useSignal('');
  const error = useSignal<string | undefined>(undefined);
  const add = (event: Event) => {
    event.preventDefault();
    const sign = text.value.normalize('NFC').trim();
    if ([...sign].length !== 1 || /[\p{L}\p{M}\s]/u.test(sign)) error.value = t('letters.addSignOne');
    else if (known.includes(sign)) error.value = t('letters.addSignKnown');
    else {
      error.value = undefined;
      want((now) => ({ language: withRole(sign, 'inside', now.language) }), { key: 'letters.stepSign', values: { sign } });
    }
  };
  return (
    <form class="row meant-form" onSubmit={add}>
      <TextField label={t('letters.addSign')} value={text.value} onValue={(value) => (text.value = value)} error={error.value} user={{ lang: language.tag, dir: language.direction }} maxLength={4} />
      <Button type="submit">{t('letters.showEffect')}</Button>
    </form>
  );
}

/** Only about what counts as known. The words in the texts stay as they are, so there is nothing to count again. */
function HyphenSetting({ language, hyphen }: { language: LanguageSettings; hyphen: LetterFacts['hyphen'] }) {
  if (!language.wordChars.includes('-')) return null;
  const { words, examples } = hyphen;
  return (
    <div class="stack letter-setting">
      <h3 class="letter-setting-title">{t('letters.hyphenTitle')}</h3>
      <Checkbox
        label={t('letters.hyphen')}
        hint={words > 0 ? t(language.splitAtHyphen ? 'letters.hyphenNow' : 'letters.hyphenWould', { count: words }) : t('letters.hyphenNone')}
        checked={language.splitAtHyphen}
        onChecked={(splitAtHyphen) =>
          store.edit({ set: { language: { ...store.project.value!.language, splitAtHyphen } } }, { key: 'letters.stepHyphen' })
        }
      />
      {examples.length > 0 && <Examples words={examples} chars={['-']} language={language} />}
    </div>
  );
}

function Replacements({ project, want }: { project: Project; want: Wanted }) {
  const { language, clean } = project;
  const from = useSignal('');
  const to = useSignal('');
  const error = useSignal<string | undefined>(undefined);
  const user = { lang: language.tag, dir: language.direction };
  const theirs = (text: string) => <UserText language={language}>{visible(text)}</UserText>;
  const add = (event: Event) => {
    event.preventDefault();
    const [before, after] = [from.value, to.value].map((text) => text.normalize('NFC').trim()) as [string, string];
    error.value = before === '' ? t('letters.replaceEmpty') : before === after ? t('letters.replaceSame') : undefined;
    if (error.value === undefined) {
      want((now) => ({ clean: { replacements: withReplacement(now.clean.replacements, before, after, now.language) } }), {
        key: 'letters.stepMeant',
        values: { from: before, to: after },
      });
    }
  };
  return (
    <>
      <p class="reading">{t('letters.replaceBody')}</p>
      {clean.replacements.length > 0 && (
        <ul class="ruled">
          {withoutCapitals(clean.replacements, language).map((entry, index) => (
            <li key={index} class="row replacement">
              <span>{tx('letters.replaceEntry', { from: theirs(entry.from), to: entry.to === '' ? <span>{t('letters.nothing')}</span> : theirs(entry.to) })}</span>
              <Button
                kind="quiet"
                label={t('letters.replaceRemoveOne', { from: visible(entry.from) })}
                onClick={() =>
                  want((now) => ({ clean: { replacements: withoutReplacement(now.clean.replacements, entry, now.language) } }), {
                    key: 'letters.stepReplaceBack',
                    values: { from: entry.from },
                  })
                }
              >
                {t('letters.replaceRemove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form class="row meant-form" onSubmit={add}>
        <TextField label={t('letters.replaceFrom')} value={from.value} onValue={(value) => (from.value = value)} user={user} maxLength={40} />
        <TextField label={t('letters.replaceTo')} value={to.value} onValue={(value) => (to.value = value)} user={user} maxLength={40} />
        <Button type="submit">{t('letters.showEffect')}</Button>
      </form>
      <FieldError id="replace-error" text={error.value} />
    </>
  );
}
