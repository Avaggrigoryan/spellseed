import { useMemo, useState } from 'preact/hooks';
import udhr from '../../data/udhr.json';
import { locale, t, tx } from '../../i18n/index.ts';
import { Button, Sheet, Squiggle } from '../../ui/index.ts';
import { splitWords } from './split-words.ts';
import { useRelease } from './use-release.ts';

const texts = udhr.texts as { tag: string; name: string; englishName: string; direction: 'ltr' | 'rtl'; text: string }[];

/** "Wolof", or "Yorùbá (Yoruba)" when the own name does not already say it. */
function LanguageName({ entry }: { entry: (typeof texts)[number] }) {
  const own = (
    <bdi lang={entry.tag} dir={entry.direction} translate={false}>
      {entry.name}
    </bdi>
  );
  if (locale.value !== 'en' || entry.name === entry.englishName) return own;
  return (
    <>
      {entry.englishName} ({own})
    </>
  );
}

/** Article 1 as people see it who write in one of these languages, until the squiggles let go. */
export function Sample() {
  const [chosen, setChosen] = useState(0);
  const [round, setRound] = useState(0);
  const entry = texts[chosen]!;
  const pieces = useMemo(() => splitWords(entry.text), [entry]);
  const total = pieces.filter((piece) => piece.isWord).length;
  const { box, known } = useRelease(total, `${chosen}/${round}`);
  const underlined = total - known;

  let index = 0;
  return (
    <section class="sample" aria-label={t('front.sampleLabel', { language: entry.englishName })}>
      <div class="sample-languages" role="group" aria-label={t('front.sampleLanguages')}>
        {texts.map((text, at) => (
          <button
            key={text.tag}
            type="button"
            class="sample-language"
            aria-pressed={at === chosen}
            lang={text.tag}
            dir={text.direction}
            translate={false}
            onClick={() => {
              setChosen(at);
              setRound(round + 1);
            }}
          >
            {text.name}
          </button>
        ))}
      </div>

      <div ref={box}>
        <Sheet direction={entry.direction}>
        {/* A new key per text and round, so that the squiggles come back at once and only their going is shown. */}
        <p key={`${chosen}/${round}`} class="sample-text" lang={entry.tag} translate={false}>
          {pieces.map((piece, at) => (piece.isWord ? <Squiggle key={at} known={index++ < known}>{piece.text}</Squiggle> : piece.text))}
        </p>
        </Sheet>
      </div>

      <div class="sample-foot">
        <p class="sample-count" data-none={underlined === 0 || undefined}>
          {underlined === 0 ? t('front.noneUnderlined') : t('front.underlined', { count: underlined, total })}
        </p>
        <div class="turns sample-caption">
          <p data-hidden={underlined === 0 || undefined}>{tx('front.captionWithout', { language: <LanguageName entry={entry} /> })}</p>
          <p data-hidden={underlined > 0 || undefined}>
            {t('front.captionWith')}{' '}
            <Button kind="quiet" onClick={() => setRound(round + 1)}>
              {t('front.again')}
            </Button>
          </p>
        </div>
      </div>
    </section>
  );
}
