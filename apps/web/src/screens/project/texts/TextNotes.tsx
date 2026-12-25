import { useSignal } from '@preact/signals';
import type { CleanSettings, Project, SourceNote } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { locale, t, tx } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { store, worker, type ChangeLabel } from '../../../state/index.ts';
import { announce, Button, ButtonLink, Checkbox, Icon, UserText } from '../../../ui/index.ts';
import type { TextLine } from '../../../worker/text-facts.ts';
import { setSeen } from './seen-notes.ts';

/** More lines than anybody reads. The rest is counted. */
const SHOWN = 100;

function changeClean(change: Partial<CleanSettings>, label: ChangeLabel): void {
  store.edit({ set: { clean: { ...store.project.value!.clean, ...change } } }, label);
}

function leaveOut(lines: readonly string[]): void {
  const { excludedLines } = store.project.value!.clean;
  changeClean({ excludedLines: [...new Set([...excludedLines, ...lines])] }, { key: 'texts.stepLeaveOut', values: { count: lines.length } });
  announce(t('texts.linesLeftOut', { count: lines.length }));
}

/** Something odd in a text: what it is, the lines that show it, and what can be done. */
export function TextNote({ project, note }: { project: Project; note: SourceNote }) {
  const { kind, lines, examples, count, looksLike } = note;
  const showing = useSignal(false);
  const { dedupeLines } = project.clean;
  const { id } = store.summary.value!;
  const quoted = (
    <ul class="note-examples">
      {examples.map((example, index) => (
        <li key={index}>
          <UserText language={project.language} size="plain">
            {example}
          </UserText>
        </li>
      ))}
    </ul>
  );

  let says: ComponentChildren;
  let action: ComponentChildren = null;
  switch (kind) {
    case 'foreign': {
      const language = looksLike && new Intl.DisplayNames(locale.value, { type: 'language', fallback: 'none' }).of(looksLike);
      says = language ? t('texts.noteForeign', { count, language }) : t('texts.noteForeignUnknown', { count });
      break;
    }
    case 'mostly-symbols':
      says = t('texts.noteSymbols', { count });
      break;
    case 'repeated-lines':
      says = t(dedupeLines ? 'texts.noteRepeatedOnce' : 'texts.noteRepeated', { count });
      action = (
        <Button
          kind="quiet"
          onClick={() => changeClean({ dedupeLines: !dedupeLines }, { key: dedupeLines ? 'texts.stepCountAll' : 'texts.stepCountOnce' })}
        >
          {t(dedupeLines ? 'texts.countAll' : 'texts.countOnce')}
        </Button>
      );
      break;
    case 'unlike-others':
      says = t('texts.noteUnlike');
      break;
    case 'short':
      says = count === 0 ? t('texts.noteNothing') : t('texts.noteShort', { count });
      break;
    default:
      says = t(kind === 'mixed-scripts' ? 'texts.noteScripts' : 'texts.noteApostrophes', { count });
      action = (
        <ButtonLink kind="quiet" href={href({ name: 'project', id, place: 'letters' })}>
          {t('texts.goToLetters')}
        </ButtonLink>
      );
  }
  const canLeaveOut = kind === 'foreign' || kind === 'mostly-symbols';
  return (
    <div class="text-note">
      <Icon name="note" />
      <div class="stack">
        <p>{says}</p>
        {/* The open list has the same lines and the same button. */}
        {kind !== 'short' && !showing.value && quoted}
        <div class="row">
          {canLeaveOut && !showing.value && <Button onClick={() => leaveOut(lines)}>{t('texts.leaveOut', { count: lines.length })}</Button>}
          {action}
          {lines.length > 0 && (
            <button type="button" class="button-quiet" aria-expanded={showing.value} onClick={() => (showing.value = !showing.value)}>
              {t(showing.value ? 'texts.hideLines' : 'texts.showLines')}
            </button>
          )}
          <Button kind="quiet" onClick={() => setSeen([note], true)}>
            {t('texts.noteFine')}
          </Button>
        </div>
        {showing.value && <Lines key={lines.join()} project={project} lines={lines} />}
      </div>
    </div>
  );
}

/** The lines themselves. Those that are ticked can be left out. */
function Lines({ project, lines }: { project: Project; lines: string[] }) {
  const shown = useSignal<TextLine[] | null>(null);
  const spared = useSignal<ReadonlySet<string>>(new Set());
  useEffect(() => {
    void worker.call('textLines', { keys: lines.slice(0, SHOWN) }).then((found) => (shown.value = found));
  }, []);
  if (!shown.value) return null;
  const chosen = lines.filter((key) => !spared.value.has(key));
  return (
    <div class="stack">
      <ul class="lines">
        {shown.value.map(({ key, line, text }) => (
          <li key={key}>
            <Checkbox
              label={tx('texts.line', {
                number: line,
                text: (
                  <UserText language={project.language} size="plain">
                    {text.trim()}
                  </UserText>
                ),
              })}
              checked={!spared.value.has(key)}
              onChecked={(checked) => {
                const next = new Set(spared.value);
                if (checked) next.delete(key);
                else next.add(key);
                spared.value = next;
              }}
            />
          </li>
        ))}
      </ul>
      {lines.length > SHOWN && <p class="soft">{t('texts.moreLines', { count: lines.length - SHOWN })}</p>}
      <div>
        <Button disabled={chosen.length === 0} onClick={() => leaveOut(chosen)}>
          {t('texts.leaveOut', { count: chosen.length })}
        </Button>
      </div>
    </div>
  );
}

/** The way back for lines that were left out. */
export function LeftOut({ project, lines }: { project: Project; lines: string[] }) {
  const showing = useSignal(false);
  const shown = useSignal<TextLine[]>([]);
  useEffect(() => {
    if (showing.value) void worker.call('textLines', { keys: lines.slice(0, SHOWN) }).then((found) => (shown.value = found));
  }, [showing.value, lines.length]);
  if (lines.length === 0) return null;
  const takeBack = () => {
    const back = new Set(lines);
    const excludedLines = store.project.value!.clean.excludedLines.filter((key) => !back.has(key));
    changeClean({ excludedLines }, { key: 'texts.stepCountAgain', values: { count: lines.length } });
    announce(t('texts.linesBack', { count: lines.length }));
  };
  return (
    <div class="stack left-out">
      <div class="row">
        <p>{t('texts.linesLeftOut', { count: lines.length })}</p>
        <Button kind="quiet" onClick={takeBack}>
          {t('texts.countAgain')}
        </Button>
        <button type="button" class="button-quiet" aria-expanded={showing.value} onClick={() => (showing.value = !showing.value)}>
          {t(showing.value ? 'texts.hideLines' : 'texts.showLines')}
        </button>
      </div>
      {showing.value && (
        <ul class="note-examples">
          {shown.value.map(({ key, text }) => (
            <li key={key}>
              <UserText language={project.language} size="plain">
                {text.trim()}
              </UserText>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
