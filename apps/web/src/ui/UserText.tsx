import type { ComponentChildren } from 'preact';
import './user-text.css';

interface Props {
  /** Of the text, not of the interface: usually `project.language`. */
  language: { tag: string; direction: 'ltr' | 'rtl' };
  /** "word" is the one word everything is about, "body" running text, "plain" keeps the size around it. */
  size?: 'body' | 'word' | 'plain';
  block?: boolean;
  children: ComponentChildren;
}

/** Every piece of text in the user's language goes through here, so that it has its language and direction. */
export function UserText({ language, size = 'body', block = false, children }: Props) {
  const props = {
    lang: language.tag,
    dir: language.direction,
    // Browser translation would turn the very words we ask about into something else.
    translate: false,
    class: size === 'body' ? 'user-text' : size === 'word' ? 'word' : undefined,
  };
  return block ? <div {...props}>{children}</div> : <bdi {...props}>{children}</bdi>;
}
