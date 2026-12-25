import { computed } from '@preact/signals';
import { store, useLive, worker } from '../../../state/index.ts';
import type { Live } from '../../../state/live.ts';
import type { TextFacts } from '../../../worker/text-facts.ts';

const sources = computed(() => store.project.value?.sources);
const clean = computed(() => store.project.value?.clean);
const language = computed(() => store.project.value?.language);

/** What there is to say about the texts. Decisions about words change none of it, so they do not ask again. */
export function useTextFacts(): Live<TextFacts> {
  return useLive(
    () => (sources.value && sources.value.length > 0 && clean.value && language.value ? {} : null),
    () => worker.call('textFacts'),
  );
}
