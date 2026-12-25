import { t, tx } from '../../i18n/index.ts';
import { COUNTS_URL } from '../../links.ts';

const LANGUAGES = 7000;
/** In May 2021. */
const WITH_FIREFOX = 110;

/** A mark is wider than it is high. */
const HEIGHT = 0.62;

/** One mark per language, row by row; the first ones are straight. */
function Marks({ columns, class: className }: { columns: number; class: string }) {
  const rows = LANGUAGES / columns;
  const fullRows = Math.floor(WITH_FIREFOX / columns);
  const rest = WITH_FIREFOX % columns;
  const id = `marks-${columns}`;
  // The straight ones: whole rows, then the start of the next.
  const straight = `M0 0H${columns}V${fullRows * HEIGHT}H${rest}V${(fullRows + 1) * HEIGHT}H0z`;
  return (
    <svg class={className} viewBox={`0 0 ${columns} ${rows * HEIGHT}`} aria-hidden="true">
      <defs>
        <pattern id={`${id}-wave`} width="1" height={HEIGHT} patternUnits="userSpaceOnUse">
          <path d="M.14 .31q.09-.3 .18 0t.18 0 .18 0 .18 0" class="mark-unknown" />
        </pattern>
        <pattern id={`${id}-line`} width="1" height={HEIGHT} patternUnits="userSpaceOnUse">
          <path d="M.12 .31H.88" class="mark-known" />
        </pattern>
      </defs>
      <path d={`M0 0H${columns}V${rows * HEIGHT}H0z${straight}`} fill-rule="evenodd" fill={`url(#${id}-wave)`} />
      <path d={straight} fill={`url(#${id}-line)`} />
    </svg>
  );
}

/** The honest numbers, on a field of ballpoint blue. */
export function Numbers() {
  return (
    <section class="numbers on-field">
      <div class="wide">
        <h2 class="numbers-title">{tx('front.numbersTitle', { count: (text) => <span class="numbers-count">{text}</span> })}</h2>
        <p class="numbers-body">{t('front.numbersHunspell')}</p>
        <figure class="numbers-figure">
          <span class="visually-hidden">{t('front.numbersPicture')}</span>
          <Marks columns={100} class="marks marks-wide" />
          <Marks columns={50} class="marks marks-narrow" />
          <figcaption>
            <p>{t('front.numbersCaption')}</p>
            <p>{tx('front.numbersSource', { link: (text) => <a href={COUNTS_URL}>{text}</a> })}</p>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
