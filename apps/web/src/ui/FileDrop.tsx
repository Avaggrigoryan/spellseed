import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { t } from '../i18n/index.ts';
import { Button } from './Button.tsx';
import './filedrop.css';

interface Props {
  title: ComponentChildren;
  hint?: ComponentChildren;
  /** File endings, for example ".txt,.docx". A help for the file window, not a check: check what you get. */
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}

/** A place to drop files, with a button that does the same for keyboards and phones. */
export function FileDrop({ title, hint, accept, multiple = false, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (files: FileList | null | undefined) => {
    const list = [...(files ?? [])];
    if (list.length > 0) onFiles(multiple ? list : list.slice(0, 1));
  };

  return (
    <div
      class="file-drop"
      data-over={over || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer?.types.includes('Files')) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer?.files);
      }}
    >
      <p class="file-drop-title">{title}</p>
      <Button icon="file" onClick={() => input.current?.click()}>
        {t('common.chooseFiles')}
      </Button>
      <p class="soft">{t('common.dropHere')}</p>
      {hint && <p class="soft small">{hint}</p>}
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          take(event.currentTarget.files);
          // So that choosing the same file again is noticed.
          event.currentTarget.value = '';
        }}
      />
    </div>
  );
}
