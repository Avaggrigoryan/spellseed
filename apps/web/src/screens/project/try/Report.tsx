import { ENOUGH_TEXT, type Project, type ReportCard } from '@spellseed/core';
import { formatNumber, t } from '../../../i18n/index.ts';
import { href, type Place } from '../../../router.ts';
import { overview, store } from '../../../state/index.ts';
import { Button, ButtonLink, Notice, Progress, WordPage } from '../../../ui/index.ts';
import { Curve } from './Curve.tsx';
import { ofHundred } from './numbers.ts';
import { Part } from './Part.tsx';
import { useReport, type Measurement } from './use-report.ts';
import './report.css';

const PAGE_WORDS = 250;

/** The honest numbers: how the dictionary does on text it was not made from. */
export function Report({ project }: { project: Project }) {
  const measurement = useReport(project);
  const { report, isCurrent, progress, hasNoText, failure } = measurement;
  return (
    <section class="report" aria-label={t('try.reportTitle')}>
      {failure && (
        <Notice kind="problem" title={t('try.measureFailed')}>
          <p>{failure}</p>
          <div class="row">
            <Button onClick={measurement.measure}>{t('try.measureAgain')}</Button>
          </div>
        </Notice>
      )}
      {report ? (
        <>
          {!isCurrent && <OutOfDate measurement={measurement} />}
          {report.grade === 'not-enough-text' ? <TooEarly report={report} /> : <Numbers measurement={measurement} report={report} />}
        </>
      ) : hasNoText ? (
        <div class="empty">
          <h2 class="empty-title">{t('try.noTextTitle')}</h2>
          <p>{t('try.noTextBody')}</p>
        </div>
      ) : (
        progress !== null && <Progress label={t('try.measuring')} share={progress} />
      )}
    </section>
  );
}

function OutOfDate({ measurement: { progress, hasNoText, measure } }: { measurement: Measurement }) {
  if (progress !== null) return <Progress label={t('try.measuring')} share={progress} />;
  return (
    <div class="report-old">
      <p>
        <mark>{t(hasNoText ? 'try.outOfDateNoText' : 'try.outOfDate')}</mark>
      </p>
      {!hasNoText && <Button onClick={measure}>{t('try.measureAgain')}</Button>}
    </div>
  );
}

const linkTo = (place: Place) => href({ name: 'project', id: store.summary.value!.id, place });

function TooEarly({ report: { textWords } }: { report: ReportCard }) {
  return (
    <div class="empty">
      <h2 class="empty-title">{t('try.tooEarlyTitle')}</h2>
      <p>{t('try.tooEarlyBody', { enough: formatNumber(ENOUGH_TEXT) })}</p>
      <p class="report-missing">
        {t('try.tooEarlyMissing', { have: formatNumber(textWords), enough: formatNumber(ENOUGH_TEXT), count: ENOUGH_TEXT - textWords })}
      </p>
      <ButtonLink kind="primary" href={linkTo('texts')}>
        {t('try.moreText')}
      </ButtonLink>
    </div>
  );
}

function Numbers({ measurement, report }: { measurement: Measurement; report: ReportCard }) {
  const { running, falseAlarmsPerPage, typosCaught, forecastDouble } = report;
  const known = ofHundred(running.value);
  const [low, high] = [ofHundred(running.low), ofHundred(running.high)];
  const underlined = Math.round(falseAlarmsPerPage);
  const before = measurement.previous && ofHundred(measurement.previous.running.value);
  return (
    <>
      <div class="report-field on-field">
        <div class="report-main">
          <h2 class="report-grade">{t(`try.grade_${report.grade as 'draft' | 'usable' | 'strong'}`)}</h2>
          <p class="report-known">
            <strong class="report-number">{formatNumber(known)}</strong> <span>{t('try.ofHundred')}</span>
          </p>
          <p class="reading">{t('try.knownMeans')}</p>
          {before !== null && before !== known && <p>{t('try.lastTime', { count: before })}</p>}
          <p class="reading">{t(`try.gradeMeans_${gradeReason(report)}`)}</p>
        </div>
        <figure class="report-page">
          <div class="report-paper">
            <WordPage
              words={PAGE_WORDS}
              underlined={underlined}
              label={t('try.pageLabel', { count: underlined, total: PAGE_WORDS })}
            />
          </div>
          <figcaption>{t(underlined === 0 ? 'try.pageMeansNone' : 'try.pageMeans', { count: underlined, total: PAGE_WORDS })}</figcaption>
        </figure>
      </div>

      <Part title={t('try.slipsTitle')}>
        {/* Exactly 0 means that there was no word to make a slip in. */}
        <p class="part-value">{typosCaught === 0 ? t('try.slipsUnknown') : t('try.slips', { count: ofHundred(typosCaught) })}</p>
        <p class="reading">{t(typosCaught === 0 ? 'try.slipsUnknownWhy' : 'try.slipsMean')}</p>
      </Part>
      <Part title={t('try.curveTitle')}>
        <p class="part-value">
          {forecastDouble === null ? t('try.noForecast') : t(ofHundred(forecastDouble) > known ? 'try.forecast' : 'try.forecastSame', { count: ofHundred(forecastDouble) })}
        </p>
        {report.curve.length > 1 && <Curve report={report} />}
      </Part>
      <NextStep />
      <Part title={t('try.howTitle')}>
        <p class="reading">
          {t('try.how', { count: report.folds })}{' '}
          {low === high ? t('try.howEqual') : t('try.howRange', { low, high })}
        </p>
        <p class="reading">{t(`try.heldOut_${report.heldOut}`)}</p>
        <p class="reading">{t('try.howCounted')}</p>
        <p class="reading">{t('try.howKind')}</p>
      </Part>
    </>
  );
}

function gradeReason({ grade, running }: ReportCard): 'red' | 'slips' | 'usable' | 'strong' {
  if (grade === 'strong' || grade === 'usable') return grade;
  return running.value < 0.9 ? 'red' : 'slips';
}

/** With less of the project's own text known than this, answers help more than texts. */
const WELL_ANSWERED = 0.95;

function NextStep() {
  const numbers = overview.value.value;
  if (!numbers || numbers.textWords === 0) return null;
  const needsAnswers = numbers.known < WELL_ANSWERED;
  return (
    <Part title={t('try.nextTitle')}>
      <p class="reading">{needsAnswers ? t('try.nextAnswers', { count: ofHundred(numbers.known) }) : t('try.nextTexts')}</p>
      <div class="row">
        <ButtonLink href={linkTo(needsAnswers ? 'words' : 'texts')}>{t(needsAnswers ? 'try.goToWords' : 'try.moreText')}</ButtonLink>
      </div>
    </Part>
  );
}
