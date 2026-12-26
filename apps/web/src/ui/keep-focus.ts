/** Where the keyboard was: the element and everything around it, from the inside out. */
type Place = HTMLElement[];

/** Marks a line that says how things stand now, such as "3 words selected", as the place to go on from. */
const STOP = '[data-focus-stop]';

const isShown = (element: HTMLElement) => element.isConnected && element.getClientRects().length > 0;
const isDisabled = (element: HTMLElement) => element.matches(':disabled');

function placeOf(element: HTMLElement): Place {
  const place: Place = [];
  for (let at: HTMLElement | null = element; at && at !== document.body; at = at.parentElement) place.push(at);
  return place;
}

/** The nearest thing that is still there: what stood around it, or the heading of that part of the page. */
function nearest([left, ...around]: Place): HTMLElement | undefined {
  if (!left) return undefined;
  for (const element of [left, ...around].filter(isShown)) {
    if (element.tabIndex >= 0 && !isDisabled(element)) return element;
    // The heading of an entry in a list belongs to another entry.
    if (element === left || element.matches('ul, ol')) continue;
    const stop = [...element.querySelectorAll<HTMLElement>(STOP), ...element.querySelectorAll<HTMLElement>('h1, h2, h3')].find(isShown);
    if (stop) return stop;
  }
  return undefined;
}

function moveTo(element: HTMLElement): void {
  if (!element.hasAttribute('tabindex')) {
    element.tabIndex = -1;
    element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true });
  }
  element.focus({ preventScroll: true });
}

const isNowhere = () => document.activeElement === null || document.activeElement === document.body;

/**
 * Takes the keyboard to another place as soon as the page is drawn again. On a slow computer somebody may have gone on by
 * then and be typing in another field: that stays as it is.
 */
export function focusSoon(find: () => HTMLElement | null | undefined, options?: FocusOptions): void {
  const before = document.activeElement;
  requestAnimationFrame(() => {
    if (isNowhere() || document.activeElement === before) find()?.focus(options);
  });
}

/**
 * A button that does its work often goes away with it: the last word put off, the text that was removed. The browser
 * then sends the keyboard back to the top of the page, and a screen reader falls silent. This takes both to the nearest
 * place that is left. Screens that know a better one set the focus themselves and are not disturbed.
 * Returns what ends it.
 */
export function keepFocus(): () => void {
  let place: Place = [];
  /** The last place that was not a passing message at the edge. */
  let inMain: Place = [];
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onFocus = ({ target }: FocusEvent) => {
    if (!(target instanceof HTMLElement)) return;
    place = placeOf(target);
    if (place.some((element) => element.localName === 'main')) inMain = place;
  };

  const isLost = () => place.length > 0 && isNowhere() && (!isShown(place[0]!) || isDisabled(place[0]!));

  const look = (from: Place, patience: number) => {
    timer = undefined;
    if (!isLost()) return;
    // It has been somewhere else in the meantime, and is lost anew.
    if (place !== from) return wait(60, 2);
    // Busy for a moment, and back again soon.
    if (patience > 0 && isShown(place[0]!)) return wait(200, patience - 1);
    const main = document.querySelector<HTMLElement>('main');
    const target = (place === inMain ? undefined : nearest(inMain)) ?? nearest(place) ?? main?.querySelector<HTMLElement>('h1') ?? main;
    if (target) moveTo(target);
  };
  // Later than the screens, which set the focus when the page is drawn. That can take a while on a slow computer.
  const wait = (delay: number, patience: number): void => {
    if (frame || timer) return;
    const from = place;
    frame = requestAnimationFrame(() => {
      frame = 0;
      timer = setTimeout(() => look(from, patience), delay);
    });
  };

  let wasBusy = false;
  const observer = new MutationObserver(() => {
    const [last] = place;
    if (!last) return;
    const isBusy = isDisabled(last);
    if (wasBusy && !isBusy && isShown(last) && isNowhere()) last.focus({ preventScroll: true });
    wasBusy = isBusy;
    if (isLost()) wait(60, 2);
  });
  document.addEventListener('focusin', onFocus);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'open'] });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener('focusin', onFocus);
  };
}
