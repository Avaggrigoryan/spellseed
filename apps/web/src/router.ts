import { signal } from '@preact/signals';

/** The places of a project, in the order of the row at the top. */
export const PLACES = ['texts', 'letters', 'words', 'endings', 'try', 'home'] as const;
export type Place = (typeof PLACES)[number];

export type Route =
  | { name: 'front' }
  /** The front page with the new-project dialog on it. */
  | { name: 'new' }
  | { name: 'project'; id: string; place: Place }
  | { name: 'repair' }
  | { name: 'about' }
  | { name: 'kit' };

const isPlace = (text: string): text is Place => (PLACES as readonly string[]).includes(text);

/** Reads the part of the address after "#". Anything unknown leads to the front page. */
export function parseRoute(hash: string): Route {
  const [name = '', id = '', place = ''] = hash.replace(/^#?\/?/, '').split('/');
  if (name === 'new' || name === 'repair' || name === 'about' || name === 'kit') return { name };
  if (name === 'project' && /^[\w-]+$/.test(id)) return { name, id, place: isPlace(place) ? place : 'texts' };
  return { name: 'front' };
}

/** The address of a screen, for `href`. */
export function href(route: Route): string {
  if (route.name === 'front') return '#/';
  if (route.name === 'project') return `#/project/${route.id}/${route.place}`;
  return `#/${route.name}`;
}

/** Where we are. Changes with the address. */
export const route = signal<Route>({ name: 'front' });

/** Goes to a screen. With `replace` the browser's back button skips the one we are leaving. */
export function go(to: Route, { replace = false } = {}): void {
  if (replace) {
    history.replaceState(null, '', href(to));
    route.value = to;
  } else location.hash = href(to);
}

export function startRouter(): void {
  const read = () => {
    route.value = parseRoute(location.hash);
  };
  window.addEventListener('hashchange', read);
  read();
}
