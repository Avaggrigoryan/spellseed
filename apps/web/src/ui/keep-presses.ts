const PRESSABLE = 'button, a[href], summary, label, input, [role=option]';

/**
 * Lets a press count once, and for the button on which it began. Browsers ask what is under the pointer when it comes up again, and here that
 * can be something else: results arrive at any time and push down what stands below them, and some fields tidy up when they are left,
 * which is just what a press on a button makes them do. Then the click would be lost, or hit what has taken the place of the button.
 */
export function keepPresses(): void {
  let press: { on: HTMLElement; places: DOMRect[]; at: PointerEvent } | null = null;
  const options = { capture: true };

  document.addEventListener('pointerdown', (at) => {
    const on = (at.target as Element).closest<HTMLElement>(PRESSABLE);
    // A link can go on in the next line, so there may be several.
    press = on && { on, places: [...on.getClientRects()], at };
  }, options);

  document.addEventListener('pointercancel', () => (press = null), options);

  // Enter goes on pressing a button for as long as it is held down, and by the second time the button may ask about another word.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.repeat && !(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
  }, options);

  document.addEventListener('click', (event) => {
    const began = press;
    press = null;
    // Keys make clicks, too, and those count 0 presses. A new tab or window for a link can only come from the browser itself.
    if (!began || event.detail === 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const { on, places, at } = began;
    if (!on.isConnected || on.contains(event.target as Node)) return;
    // Whoever moves away from the button before letting go does not want it any more. Where the pointer has stayed, the places
    // do not matter: Safari 16 can lay out the page again after it has found the button and before anybody hears of the press.
    const { clientX: x, clientY: y } = event;
    const hasStayed = Math.hypot(x - at.clientX, y - at.clientY) < 4;
    if (!hasStayed && !places.some(({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // As the browser does it for a label. Firefox would do nothing here: it thinks that the text of the label is being selected.
    const { control = null } = on as HTMLLabelElement;
    control?.focus();
    const goal = control ?? on;
    // Not `click()`: some buttons need to know the second half of a double click.
    if (!goal.matches(':disabled')) goal.dispatchEvent(new MouseEvent('click', event));
  }, options);
}
