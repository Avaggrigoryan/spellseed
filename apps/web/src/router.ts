import { signal } from '@preact/signals';

/** The places of a project, in the order of the row at the top. */
export const PLACES = ['texts', 'letters', 'words', 'endings', 'try', 'home'] as const;
/** `differences` is no step of the way: it is there while two merged copies disagree. */
export type Place = (typeof PLACES)[number] | 'differences';

export type Route =
  | { name: 'front' }
  /** The front page with the new-project dialog on it. */
  | { name: 'new' }
  /** `word`: the one to show first, for the place "Words". */
  | { name: 'project'; id: string; place: Place; word?: string }
  | { name: 'repair' }
  | { name: 'about' }
  | { name: 'kit' };

const isPlace = (text: string): text is Place => text === 'differences' || (PLACES as readonly string[]).includes(text);

/** Reads the part of the address after "#". Anything unknown leads to the front page. */
export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#?\/?/, '').split(/\?(.*)/s);
  const [name = '', id = '', place = ''] = path.split('/');
  if (name === 'new' || name === 'repair' || name === 'about' || name === 'kit') return { name };
  if (name === 'project' && /^[\w-]+$/.test(id)) {
    const word = new URLSearchParams(query).get('word');
    return { name, id, place: isPlace(place) ? place : 'texts', ...(word && { word }) };
  }
  return { name: 'front' };
}

/** The address of a screen, for `href`. */
export function href(route: Route): string {
  if (route.name === 'front') return '#/';
  if (route.name === 'project') {
    const query = route.word ? `?${new URLSearchParams({ word: route.word })}` : '';
    return `#/project/${route.id}/${route.place}${query}`;
  }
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
