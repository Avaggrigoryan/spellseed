import type { ReportCard } from '@spellseed/core';
import { formatNumber, t } from '../../../i18n/index.ts';
import { curvePoints, ofHundred, scaleFor, type CurvePoint } from './numbers.ts';

/** How the dictionary got better with every text, and where it is heading. A line of ballpoint on ruled paper. */
export function Curve({ report }: { report: ReportCard }) {
  const points = curvePoints(report);
  const { lines, x, y } = scaleFor(points);
  const path = (part: CurvePoint[]) => part.map(({ words, share }, index) => `${index === 0 ? 'M' : 'L'}${x(words)} ${y(share)}`).join('');
  const measured = points.filter(({ isForecast }) => !isForecast);
  const [first, last, forecast] = [measured[0]!, measured.at(-1)!, points.find(({ isForecast }) => isForecast)];
  const labels = [{ place: 'last', point: last }, ...(first === last ? [] : [{ place: 'first', point: first }]), ...(forecast ? [{ place: 'forecast', point: forecast }] : [])];

  return (
    <figure class="curve">
      <div class="curve-plot" role="img" aria-label={t('try.curveLabel', {
        from: ofHundred(first.share), fromWords: formatNumber(first.words), to: ofHundred(last.share), toWords: formatNumber(last.words),
      })}>
        {/* Stretched to the space there is. Lines and dots keep their width all the same. */}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path class="curve-rules" d={lines.map((share) => `M0 ${y(share)}H100`).join('')} />
          <path class="curve-line" d={path(measured)} />
          {forecast && <path class="curve-line curve-forecast" d={path([last, forecast])} />}
          <path class="curve-dots" d={measured.map(({ words, share }) => `M${x(words)} ${y(share)}h.001`).join('')} />
        </svg>
        {lines.map((share) => (
          <span class="curve-scale" key={share} style={{ insetBlockStart: `${y(share)}%` }}>
            {formatNumber(Math.round(share * 100))}
          </span>
        ))}
        {labels.map(({ place, point: { words, share } }) => (
          <span
            class="curve-value"
            key={place}
            data-place={place}
            style={{ insetInlineStart: `${x(words)}%`, insetBlockStart: `${y(share)}%` }}
          >
            {formatNumber(ofHundred(share))}
          </span>
        ))}
        <span class="curve-words" style={{ insetInlineStart: `${x(last.words)}%` }}>
          {t('common.words', { count: last.words })}
        </span>
      </div>
      <figcaption class="soft small">{t(forecast ? 'try.curveCaptionForecast' : 'try.curveCaption')}</figcaption>
      <details class="more">
        <summary>{t('try.curveTable')}</summary>
        <div class="table-frame">
          <table class="table">
            <thead>
              <tr>
                <th class="number">{t('try.columnWords')}</th>
                <th class="number">{t('try.columnKnown')}</th>
              </tr>
            </thead>
            <tbody>
              {points.map(({ words, share, isForecast }) => (
                <tr key={words}>
                  <td class="number">{formatNumber(words)}</td>
                  <td class="number">{isForecast ? t('try.estimated', { count: ofHundred(share) }) : formatNumber(ofHundred(share))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
