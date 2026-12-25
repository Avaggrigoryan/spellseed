import { isXpiSignature } from '@spellseed/core';
import { t } from '../../i18n/index.ts';
import { Button } from '../../ui/index.ts';
import type { DictionaryFacts } from '../../worker/dictionary.ts';
import { save, type Half, type Opened } from './state.ts';

const HALVES: readonly Half[] = ['aff', 'dic'];

/** Gives the dictionary back in the shape it came in. */
export function Save({ dictionary: { pkg, found }, facts: { isChanged } }: { dictionary: Opened; facts: DictionaryFacts }) {
  const changed = HALVES.filter((half) => isChanged[half]);
  const isSigned = pkg.kind === 'xpi' && [...pkg.files.keys()].some(isXpiSignature);
  const same = HALVES.find((half) => !isChanged[half]);
  return (
    <section class="repair-part repair-save">
      <h2>{t('repair.saveTitle')}</h2>
      {changed.length === 0 ? (
        <p>{t('repair.nothingChanged')}</p>
      ) : (
        <>
          <p class="reading">
            {t('repair.sameLines')} {pkg.kind !== 'files' && t('repair.restKept', { file: pkg.name })}
          </p>
          {isSigned && <p class="reading">{t('repair.unsigned')}</p>}
          <div class="row">
            {pkg.kind === 'files' ? (
              changed.map((half) => (
                // The half that has not changed is on the disk already.
                <Button key={half} kind="primary" onClick={() => void save([half, ...HALVES.filter((other) => !isChanged[other])], half)}>
                  {t('repair.saveFile', { file: found[half] })}
                </Button>
              ))
            ) : (
              <Button kind="primary" onClick={() => void save(HALVES)}>
                {t('repair.saveFile', { file: pkg.name })}
              </Button>
            )}
          </div>
          {pkg.kind === 'files' && same && <p class="reading">{t('repair.halfSame', { file: found[same] })}</p>}
          <p class="soft reading">{t('repair.replace')}</p>
          <p class="soft reading">{t('repair.authors')}</p>
        </>
      )}
    </section>
  );
}
