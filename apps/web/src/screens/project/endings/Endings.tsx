import { signal } from '@preact/signals';
import type { Pattern, Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Button, Checkbox, PlaceHead, toast, UserText } from '../../../ui/index.ts';
import type { PatternFacts } from '../../../worker/endings.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';
import { undo } from '../steps.ts';
import { changePattern } from './change.ts';
import { forgetChecking } from './checking.ts';
import { Facts } from './Facts.tsx';
import { OpWord } from './OpWord.tsx';
import { newPattern, reshape } from './patterns.ts';
import { PatternView } from './PatternView.tsx';
import { Suggested } from './Suggested.tsx';
import { Teach } from './Teach.tsx';
import './endings.css';

type View =
  | { name: 'list' }
  | { name: 'teach'; start?: { base: string; forms: string[] } }
  | { name: 'pattern'; id: string }
  | { name: 'edit'; id: string };

/** Kept while other places are open, so that one comes back to the same words. */
const view = signal<View>({ name: 'list' });
let lastProject = '';

export function Endings({ project }: { project: Project }) {
  const { id } = store.summary.value!;
  if (id !== lastProject) {
    lastProject = id;
    view.value = { name: 'list' };
    forgetChecking();
  }
  const { patterns } = project;
  const facts = useLive(
    () => store.project.value && {},
    () => worker.call('patternFacts'),
  ).value.value;
  const shown = view.value;
  const pattern = 'id' in shown ? patterns.find((other) => other.id === shown.id) : undefined;

  if (!hasWords(project) && patterns.length === 0) {
    return (
      <>
        <PlaceHead title={t('endings.title')}>{t('endings.intro')}</PlaceHead>
        <NeedsText title={t('endings.emptyTitle')}>{t('endings.emptyBody')}</NeedsText>
      </>
    );
  }

  const showList = () => (view.value = { name: 'list' });
  if (pattern && shown.name === 'edit') {
    const showPattern = () => (view.value = { name: 'pattern', id: pattern.id });
    const { base } = pattern.example;
    return (
      <Page key={`edit ${pattern.id}`} title={tx('endings.editTitle', { word: <Theirs project={project}>{base}</Theirs> })}>
        <Teach
          project={project}
          pattern={pattern}
          onSave={(lesson, toAll) => {
            changePattern(pattern.id, reshape(pattern, lesson, toAll), { key: 'endings.stepEdit', values: { word: base } });
            showPattern();
          }}
          onCancel={showPattern}
        />
      </Page>
    );
  }
  if (pattern) {
    return (
      <Page key={pattern.id} title={<Theirs project={project}>{pattern.name}</Theirs>} onBack={showList}>
        <PatternView project={project} pattern={pattern} facts={facts?.find((each) => each.id === pattern.id)} />
        <div class="row">
          <InUse pattern={pattern} />
          <Button onClick={() => (view.value = { name: 'edit', id: pattern.id })}>{t('endings.change')}</Button>
          <Button
            onClick={() => {
              changePattern(pattern.id, null, { key: 'endings.stepDelete', values: { name: pattern.name } });
              showList();
              toast(t('endings.deleted', { name: pattern.name }), { label: t('common.undo'), run: undo });
            }}
          >
            {t('endings.delete')}
          </Button>
        </div>
      </Page>
    );
  }

  const isFirst = patterns.length === 0;
  const start = shown.name === 'teach' ? shown.start : undefined;
  const teach = (
    <Teach
      key={start ? `${start.base} ${start.forms.join(' ')}` : ''}
      project={project}
      {...(start && { start })}
      onSave={(lesson) => {
        const taught = newPattern(project, lesson);
        changePattern(taught.id, taught, { key: 'endings.stepTeach', values: { word: lesson.base } });
        view.value = { name: 'pattern', id: taught.id };
      }}
      onCancel={isFirst && !start ? undefined : showList}
    />
  );
  const suggested = <Suggested project={project} onTeach={(from) => (view.value = { name: 'teach', start: from })} />;
  if (shown.name === 'teach') {
    return <Page key="teach" title={t('endings.teachTitle')}>{teach}</Page>;
  }
  return (
    <>
      <PlaceHead title={t('endings.title')}>{t('endings.intro')}</PlaceHead>
      {isFirst ? (
        teach
      ) : (
        <section class="taught" aria-label={t('endings.list')}>
          <ul class="ruled">
            {patterns.map((each) => (
              <PatternItem key={each.id} project={project} pattern={each} facts={facts?.find((other) => other.id === each.id)} />
            ))}
          </ul>
          <div class="row">
            <Button kind="primary" onClick={() => (view.value = { name: 'teach' })}>{t('endings.teachOther')}</Button>
          </div>
        </section>
      )}
      {suggested}
    </>
  );
}

function Theirs({ project, children }: { project: Project; children: string }) {
  return <UserText language={project.language} size="plain">{children}</UserText>;
}

/** One of the views behind the list. Its title gets the focus, so that nobody is left where a button used to be. */
function Page({ title, onBack, children }: { title: ComponentChildren; onBack?: () => void; children: ComponentChildren }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    // A form that starts in one of its fields has the focus already.
    if (!heading.current!.parentElement!.contains(document.activeElement)) heading.current!.focus();
    scrollTo({ top: 0 });
  }, []);
  return (
    <div class="ending-page">
      {onBack && <Button kind="quiet" onClick={onBack}>{t('endings.back')}</Button>}
      <h1 tabIndex={-1} ref={heading}>{title}</h1>
      {children}
    </div>
  );
}

function InUse({ pattern }: { pattern: Pattern }) {
  const { id, name, enabled } = pattern;
  return (
    <Checkbox
      label={t('endings.inUse')}
      checked={enabled}
      onChecked={(checked) => changePattern(id, { ...pattern, enabled: checked }, { key: checked ? 'endings.stepOn' : 'endings.stepOff', values: { name } })}
    />
  );
}

function PatternItem({ project, pattern, facts }: { project: Project; pattern: Pattern; facts: PatternFacts | undefined }) {
  const { language } = project;
  const { id, name, example, ops } = pattern;
  return (
    <li class="taught-item">
      <h2>
        <button type="button" class="button-quiet" onClick={() => (view.value = { name: 'pattern', id })}>
          <UserText language={language}>{name}</UserText>
        </button>
      </h2>
      <p class="taught-forms">
        {name !== example.base && <UserText language={language} size="plain">{example.base}</UserText>}
        {ops.map((op, index) => (
          <OpWord key={index} language={language} op={op} base={example.base} size="plain" />
        ))}
      </p>
      <Facts pattern={pattern} facts={facts} />
      <InUse pattern={pattern} />
    </li>
  );
}
