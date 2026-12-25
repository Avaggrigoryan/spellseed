import { useSignal } from '@preact/signals';
import type { Pattern, PatternMember, Project } from '@spellseed/core';
import { useId } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Button, Dialog, LongList, Progress, UserText } from '../../../ui/index.ts';
import type { FormRow } from '../../../worker/endings.ts';
import { WordAndForms } from './BulkList.tsx';
import { changePattern } from './change.ts';
import { checkingOf } from './checking.ts';
import { FormGrid } from './FormGrid.tsx';
import { backIn, toMember, untouched, withMembers, withoutMember, type RowMark } from './patterns.ts';

/** The words that have an answer already, for looking them up and changing one's mind. */
export function Members({ project, pattern }: { project: Project; pattern: Pattern }) {
  const opened = useSignal<PatternMember | null>(null);
  const members = pattern.members.filter(({ word }) => word !== pattern.example.base).reverse();
  if (members.length === 0) return null;
  return (
    <details class="drawer">
      <summary>{t('endings.members', { count: members.length })}</summary>
      <div class="forms-list">
        <LongList
          label={t('endings.members', { count: members.length })}
          items={members}
          keyOf={({ word }) => word}
          rowHeight={72}
          height={`min(50svh, ${members.length * 4.5 + 0.25}rem)`}
        >
          {(member) => (
            <button type="button" class="member" onClick={() => (opened.value = member)}>
              <WordAndForms project={project} pattern={pattern} member={member} />
              {member.verdict === 'no' && <span>{t('endings.memberOut')}</span>}
              {member.via === 'bulk' && <span class="soft">{t('endings.memberUnseen')}</span>}
            </button>
          )}
        </LongList>
      </div>
      {opened.value && <MemberDialog project={project} pattern={pattern} member={opened.value} onClose={() => (opened.value = null)} />}
    </details>
  );
}

interface MemberProps {
  project: Project;
  pattern: Pattern;
  member: PatternMember;
  onClose: () => void;
}

function MemberDialog({ project: { language }, pattern, member, onClose }: MemberProps) {
  const { word } = member;
  const help = useId();
  const mark = useSignal<RowMark | null>(null);
  /** Struck out before anybody touches it: what is wrong for this word, and what the word list keeps out. */
  const markOf = (row: FormRow): RowMark =>
    mark.value ?? { out: member.verdict === 'no', off: new Set([...member.except, ...untouched(row).off]) };
  const row = useLive(
    () => store.project.value && { id: pattern.id, word },
    (question) => worker.call('formRow', question),
  ).value.value;
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  const save = (next: Pattern, right?: string[]) => {
    changePattern(pattern.id, next, { key: 'endings.stepMember', values: { word } }, right);
    onClose();
  };
  const forget = () => {
    checkingOf(pattern.id).forget(member);
    save(withoutMember(pattern, word));
  };
  return (
    <Dialog title={tx('endings.memberChange', { word: theirs(word) })} onClose={onClose}>
      {row ? (
        <>
          <p id={help}>{tx('endings.gridHelp', { word: theirs(pattern.example.base) })}</p>
          <FormGrid
            language={language}
            pattern={pattern}
            rows={[row]}
            markOf={markOf}
            onMark={(_, next) => (mark.value = next)}
            describedBy={help}
          />
          <div class="dialog-actions">
            <Button kind="primary" onClick={() => save(withMembers(pattern, [toMember(member, markOf(row))]), backIn(row, markOf(row)))}>
              {t('endings.memberSave')}
            </Button>
            <Button onClick={forget}>{t('endings.memberForget')}</Button>
            <Button kind="quiet" onClick={onClose}>{t('common.cancel')}</Button>
          </div>
        </>
      ) : (
        <Progress label={t('endings.looking')} />
      )}
    </Dialog>
  );
}
