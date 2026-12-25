/** For `beforeunload`, while something would be lost: the browser asks whether to close the page. */
export function askBeforeClosing(event: BeforeUnloadEvent): void {
  event.preventDefault();
  // Chrome and Edge do without this only since version 119.
  event.returnValue = true;
}
