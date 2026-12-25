import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { locale, t } from '../../../i18n/index.ts';
import { languages } from '../../../i18n/languages.ts';
import { errorText } from '../../../state/errors.ts';
import { download } from '../../../state/files.ts';
import { store, worker } from '../../../state/index.ts';
import { Button, Notice, Progress } from '../../../ui/index.ts';
import type { PackageKind } from '../../../worker/calls/home.ts';
import { pageTexts } from './page-texts.ts';

interface Props {
  kind: PackageKind;
  label: string;
  disabled?: boolean;
  /** What to do with the file. Opens by itself once there is one. */
  steps?: { title: string; children: ComponentChildren };
}

/** Today where the person is, YYYY-MM-DD. */
function today(now = new Date()): string {
  const two = (part: number) => String(part).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Writes one package and hands it to the browser. */
export function Download({ kind, label, disabled, steps }: Props) {
  const share = useSignal<number | null>(null);
  const saved = useSignal<string | null>(null);
  const failure = useSignal<string | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const make = async () => {
    if (share.value !== null) return;
    const { signal } = (running.current = new AbortController());
    share.value = 0;
    saved.value = failure.value = null;
    try {
      const { tag, direction } = languages.find((language) => language.tag === locale.value) ?? languages[0]!;
      const page = kind === 'html' ? { strings: pageTexts(), stringsLanguage: { tag, direction } } : {};
      const about = store.project.value;
      const { file, report } = await worker.call(
        'makePackage',
        { kind, date: today(), page },
        { signal, onProgress: (done, total) => (share.value = done / total) },
      );
      download(file.name, file.bytes, file.mime);
      saved.value = file.name;
      if (report && !about!.report && store.project.value === about) store.keepReport(report);
    } catch (error) {
      if (!signal.aborted) failure.value = errorText(error);
    }
    share.value = null;
  };

  return (
    <div class="download">
      <div class="row">
        <Button onClick={() => void make()} disabled={disabled}>
          {label}
        </Button>
      </div>
      {share.value !== null && (
        <div class="download-wait">
          <Progress label={t('home.writing')} share={share.value} onCancel={() => running.current?.abort()} />
        </div>
      )}
      <p role="status" class="download-saved">
        {saved.value && <mark>{t('home.saved', { file: saved.value })}</mark>}
      </p>
      {failure.value && (
        <Notice kind="problem" title={t('home.failedTitle')}>
          <p>{failure.value}</p>
        </Notice>
      )}
      {steps && (
        <details class="more" open={saved.value !== null || undefined}>
          <summary>{steps.title}</summary>
          {steps.children}
        </details>
      )}
    </div>
  );
}

/** Things to do one after the other. */
export function Steps({ steps }: { steps: ComponentChildren[] }) {
  return (
    <ol class="steps">
      {steps.map((step, index) => (
        <li key={index}>{step}</li>
      ))}
    </ol>
  );
}
