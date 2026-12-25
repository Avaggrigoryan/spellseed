import type { EncodingReading } from '@spellseed/core';
import { useState } from 'preact/hooks';
import { t, tx } from '../../i18n/index.ts';
import { Button, UserText } from '../../ui/index.ts';
import type { DictionaryFacts } from '../../worker/dictionary.ts';

interface Props {
  readings: EncodingReading[];
  language: DictionaryFacts['language'];
  onChoose: (encoding: string) => void;
}

/**
 * The dictionary does not say how its letters are stored, and its bytes do not tell. Hunspell assumes one way, and mostly
 * that is the right one; somebody who can read the words says so, or finds the reading that is.
 */
export function Encoding({ readings: [assumed, ...others], language, onChoose }: Props) {
  const [answer, setAnswer] = useState<'none' | 'no' | null>(null);
  const words = (list: string[]) => (
    <UserText language={language} block>
      {list.join('  ')}
    </UserText>
  );
  return (
    <div class="stack repair-what">
      <h4>{t('repair.what_no_encoding')}</h4>
      <p class="reading">{t('repair.why_no_encoding')}</p>
      {answer === null && (
        <>
          <p class="reading">
            <strong>{t('repair.encodingAsk')}</strong>
          </p>
          {words(assumed!.words)}
          <div class="row">
            <Button onClick={() => onChoose(assumed!.encoding)}>{t('repair.encodingYes')}</Button>
            <Button onClick={() => setAnswer('no')}>{t('repair.encodingNo')}</Button>
          </div>
          <p class="soft small reading">{tx('repair.encodingYesHint', { line: <code translate={false}>SET {assumed!.encoding}</code> })}</p>
        </>
      )}
      {answer !== null && (
        <>
          <p class="reading" data-focus-stop>{t('repair.encodingOthers')}</p>
          <ul class="encoding-samples">
            {/* The first one again at the end, for those who pressed No too soon. */}
            {[...others, assumed!].map(({ encoding, words: list }) => (
              <li key={encoding}>
                <button type="button" class="encoding-sample" onClick={() => onChoose(encoding)}>
                  {words(list)}
                  <span class="soft small encoding-name" translate={false}>
                    {encoding}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {answer === 'none' ? (
            <p class="reading" data-focus-stop>{t('repair.todo_no_encoding')}</p>
          ) : (
            <div>
              <Button kind="quiet" onClick={() => setAnswer('none')}>
                {t('repair.encodingNone')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
