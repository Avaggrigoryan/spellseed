import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { errorText } from '../../../state/errors.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { ButtonLink, Notice, PlaceHead, Progress } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';
import { useReport, type Measurement } from '../try/use-report.ts';
import { Cover, type Standing } from './Cover.tsx';
import { Destinations } from './Destinations.tsx';
import { Details } from './Details.tsx';
import { Remarks } from './Remarks.tsx';
import { Share } from './Share.tsx';
import './home.css';

export function TakeHome({ project }: { project: Project }) {
  if (hasWords(project)) return <Finished key={store.summary.value!.id} project={project} />;
  return (
    <>
      <PlaceHead title={t('home.title')}>{t('home.intro')}</PlaceHead>
      <NeedsText title={t('home.emptyTitle')}>{t('home.emptyBody')}</NeedsText>
    </>
  );
}

/** The last one stays while a new one is being worked out. */
const gradeIn = ({ report }: Measurement): Standing => (report && report.grade !== 'not-enough-text' ? report.grade : null);

function Finished({ project }: { project: Project }) {
  const facts = useLive(
    () => store.project.value,
    () => worker.call('homeFacts'),
  );
  const measurement = useReport(project, { always: true });
  const known = facts.value.value;

  if (!known) {
    return (
      <>
        <PlaceHead title={t('home.title')}>{t('home.intro')}</PlaceHead>
        {facts.error.value ? (
          <Notice kind="problem" title={t('home.failedTitle')}>
            <p>{errorText(facts.error.value)}</p>
          </Notice>
        ) : (
          <Progress label={t('home.preparing')} />
        )}
      </>
    );
  }
  if (known.stats.accepts === 0) {
    return (
      <>
        <PlaceHead title={t('home.title')}>{t('home.intro')}</PlaceHead>
        <div class="empty">
          <h2 class="empty-title">{t('home.noWordsTitle')}</h2>
          <p>{t('home.noWordsBody')}</p>
          <ButtonLink kind="primary" href={href({ name: 'project', id: store.summary.value!.id, place: 'words' })}>
            {t('home.goToWords')}
          </ButtonLink>
        </div>
      </>
    );
  }
  return (
    <>
      <Cover
        project={project}
        words={known.stats.accepts}
        standing={known.measurable && !measurement.failure ? gradeIn(measurement) : 'unmeasured'}
      />
      {facts.error.value && (
        <Notice kind="problem" title={t('home.failedTitle')}>
          <p>{errorText(facts.error.value)}</p>
        </Notice>
      )}
      <Details project={project} usualTitle={known.title} />
      <Destinations project={project} facts={known} />
      <Share project={project} />
      {/* They come after everything else, and would push it away from under the hand. */}
      <Remarks warnings={known.warnings} />
    </>
  );
}
