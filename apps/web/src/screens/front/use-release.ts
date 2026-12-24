import { useEffect, useRef, useState } from 'preact/hooks';

/** Long enough to take in that everything is underlined. */
const HOLD = 1300;
/** Under five seconds in all, so nothing keeps moving next to someone who wants to read. */
const LENGTH = 3400;

const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lets the squiggles go one after the other as soon as the text is on the screen.
 * Returns how many words are known by now. `run` starts it over.
 */
export function useRelease(total: number, run: unknown) {
  const box = useRef<HTMLDivElement>(null);
  const [known, setKnown] = useState(0);

  useEffect(() => {
    setKnown(0);
    let timer = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const still = prefersStill();
        let count = 0;
        const next = () => {
          count = still ? total : count + 1;
          setKnown(count);
          if (count < total) timer = window.setTimeout(next, LENGTH / total);
        };
        timer = window.setTimeout(next, still ? HOLD * 2 : HOLD);
      },
      { threshold: 0.35 },
    );
    observer.observe(box.current!);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [total, run]);

  return { box, known };
}
