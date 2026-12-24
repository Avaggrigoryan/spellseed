import type { ComponentChildren } from 'preact';
import { Main } from './Main.tsx';
import { PageHead } from './PageHead.tsx';
import './empty.css';

/** A message where a screen would be: what is the matter, and the way out. */
export function ScreenMessage({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <>
      <PageHead />
      <Main class="wide">
        <div class="empty">
          <h1 class="empty-title">{title}</h1>
          {children}
        </div>
      </Main>
    </>
  );
}
