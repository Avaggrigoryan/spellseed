import { useSignal } from '@preact/signals';
import type { CharacterInfo, Project } from '@spellseed/core';
import { formatNumber, t } from '../../../i18n/index.ts';
import { Button } from '../../../ui/index.ts';
import type { LetterFacts } from '../../../worker/letters.ts';
import { Examples, Glyph } from './Glyph.tsx';
import { MeantForm } from './MeantForm.tsx';
import { codeOf, nameOf, visible } from './names.ts';

/** The alphabet as it is written, not as a book says it should be. Each letter opens and shows its words. */
export function Alphabet({ project, facts }: { project: Project; facts: LetterFacts }) {
  const { alphabet, invisible, moreLetters, ownOrder } = facts;
  const { language } = project;
  const chosen = useSignal<string | null>(null);
  const all = [...alphabet, ...invisible];
  const info = all.find(({ char }) => char === chosen.value);
  return (
    <section class="stack" aria-labelledby="alphabet">
      <h2 id="alphabet" class="letters-heading">
        {t('letters.alphabetTitle', { count: alphabet.length + moreLetters })}
      </h2>
      <p class="reading">{t(ownOrder ? 'letters.alphabetBody' : 'letters.alphabetBodyGeneral')}</p>
      <ul class="alphabet" dir={language.direction}>
        {all.map(({ char, count }) => (
          <li key={char}>
            <button
              type="button"
              class="letter"
              aria-pressed={char === chosen.value}
              onClick={() => (chosen.value = char === chosen.value ? null : char)}
            >
              <span class="visually-hidden">{t('letters.letterTimes', { count, letter: nameOf(char) ?? visible(char) })}</span>
              <span class="letter-shown" aria-hidden="true">
                <Glyph char={char} language={language} />
                <span class="soft small letter-count">{formatNumber(count)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {moreLetters > 0 && <p class="soft">{t('letters.moreLetters', { count: moreLetters })}</p>}
      <div aria-live="polite">{info && <LetterDetail key={info.char} project={project} info={info} />}</div>
    </section>
  );
}

function LetterDetail({ project, info }: { project: Project; info: CharacterInfo }) {
  const { char, count, words, examples } = info;
  const { language } = project;
  const changing = useSignal(false);
  const name = nameOf(char);
  return (
    <div class="odd-letter letter-detail">
      <Glyph char={char} language={language} />
      <div class="stack">
        <p>
          {name && t('letters.letterNamed', { name })} {t('letters.letterFacts', { count, words })} <code class="soft">{codeOf(char)}</code>
        </p>
        <Examples words={examples} chars={[char]} language={language} />
        {changing.value ? (
          <MeantForm project={project} char={char} onDone={() => (changing.value = false)} />
        ) : (
          <div>
            <Button kind="quiet" onClick={() => (changing.value = true)}>
              {t('letters.meant')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
