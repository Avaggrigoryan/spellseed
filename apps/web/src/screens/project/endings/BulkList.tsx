import { formsOf, type Pattern, type PatternMember, type Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { Button, Dialog, LongList, UserText } from '../../../ui/index.ts';

interface Props {
  project: Project;
  pattern: Pattern;
  members: PatternMember[];
  onClose: () => void;
}

/** The words that would be accepted together, with their forms, for those who want to see before they say yes. */
export function BulkList({ project, pattern, members, onClose }: Props) {
  return (
    <Dialog title={t('endings.bulkList')} onClose={onClose}>
      <div class="forms-list">
        <LongList label={t('endings.bulkList')} items={members} keyOf={({ word }) => word} rowHeight={72} height="50dvh">
          {(member) => <WordAndForms project={project} pattern={pattern} member={member} />}
        </LongList>
      </div>
      <div class="dialog-actions">
        <Button onClick={onClose}>{t('common.close')}</Button>
      </div>
    </Dialog>
  );
}

/** A word, and below it the forms it was given. */
export function WordAndForms({ project: { language }, pattern, member }: Omit<Props, 'members' | 'onClose'> & { member: PatternMember }) {
  const forms = formsOf(pattern, member.word).filter((form, index) => form !== null && !member.except.includes(index));
  return (
    <span class="word-and-forms">
      <UserText language={language}>{member.word}</UserText>
      {member.verdict === 'yes' && (
        <span class="soft small">
          <UserText language={language} size="plain">{forms.join('  ')}</UserText>
        </span>
      )}
    </span>
  );
}
