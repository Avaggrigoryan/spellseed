import { useState } from 'preact/hooks';
import { formatAgo, t } from '../../i18n/index.ts';
import { href } from '../../router.ts';
import { errorText } from '../../state/errors.ts';
import { store, type ProjectSummary } from '../../state/index.ts';
import { Button, Dialog, Notice, toast, UserText } from '../../ui/index.ts';
import { OpenFile } from './OpenFile.tsx';

/** For people who come back: their projects, before everything else. */
export function Projects() {
  const [removing, setRemoving] = useState<ProjectSummary | null>(null);
  const projects = store.list.value;
  const { value: problem } = store.listProblem;
  if (!projects?.length) {
    return problem === null ? null : (
      <section class="projects wide">
        <Notice kind="problem" title={t('front.projectsUnreadTitle')}>
          <p>{t('front.projectsUnread', { reason: problem })}</p>
        </Notice>
      </section>
    );
  }
  const unsaved = projects.filter(({ id }) => store.unsaved.value.has(id)).length;
  const now = Date.now();

  const remove = async (project: ProjectSummary) => {
    setRemoving(null);
    try {
      await store.remove(project.id);
      toast(t('front.removed', { title: project.title }));
    } catch (error) {
      toast(t('front.removeFailed', { title: project.title, reason: errorText(error) }));
    }
  };

  return (
    <section class="projects wide">
      <div class="projects-head">
        <h2>{t('front.projects')}</h2>
        <OpenFile />
      </div>
      <ul class="ruled">
        {projects.map((project) => (
          <li key={project.id} class="project">
            <a class="project-link" href={href({ name: 'project', id: project.id, place: project.texts > 0 ? 'words' : 'texts' })}>
              <UserText language={project.language} size="plain">
                {project.title}
              </UserText>
            </a>
            <span class="project-facts soft">
              {project.example && <span>{t('front.projectExample')}</span>}
              <span>{t('common.texts', { count: project.texts })}</span>
              <span>{t('common.words', { count: project.words })}</span>
              <span>{t('front.projectChanged', { when: formatAgo(project.changedAt, now) })}</span>
            </span>
            <Button kind="quiet" label={t('front.projectRemoveLabel', { title: project.title })} onClick={() => setRemoving(project)}>
              {t('front.projectRemove')}
            </Button>
          </li>
        ))}
      </ul>
      {store.lasting && unsaved === 0 ? (
        <p class="soft small">{t('front.projectsNote')}</p>
      ) : (
        <Notice kind="problem">
          <p>{store.lasting ? t('front.projectsUnsaved', { count: unsaved }) : t('front.projectsNotStored')}</p>
        </Notice>
      )}

      {removing && (
        <Dialog title={t('front.removeTitle', { title: removing.title })} onClose={() => setRemoving(null)}>
          <p>{t('front.removeBody')}</p>
          <div class="dialog-actions">
            <Button kind="primary" onClick={() => void remove(removing)}>
              {t('front.removeConfirm')}
            </Button>
            <Button kind="quiet" onClick={() => setRemoving(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
