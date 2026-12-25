import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from './helpers.ts';

const toast = vi.hoisted(() => vi.fn<(text: string, action?: { label: string; run: () => void }) => void>());
vi.mock('../src/ui/index.ts', () => ({ toast }));

type State = 'installing' | 'installed' | 'activating' | 'activated';

class FakeWorker extends EventTarget {
  state: State = 'installing';
  readonly postMessage = vi.fn();
  become(state: State): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
}

class FakeContainer extends EventTarget {
  controller: FakeWorker | null = null;
  readonly registration = new FakeRegistration();
  readonly register = vi.fn(async () => this.registration);
  takeOver(worker: FakeWorker): void {
    this.controller = worker;
    this.dispatchEvent(new Event('controllerchange'));
  }
}

let container: FakeContainer;
const reload = vi.fn();

/** Opens the page anew, with what this browser knows from earlier visits. */
async function visit(): Promise<void> {
  vi.resetModules();
  const { startOffline } = await import('../src/offline.ts');
  await startOffline();
  await settle();
}

/** The browser has found a version it does not know yet. */
function arrive(): FakeWorker {
  const incoming = new FakeWorker();
  container.registration.installing = incoming;
  container.registration.dispatchEvent(new Event('updatefound'));
  return incoming;
}

beforeEach(() => {
  container = new FakeContainer();
  toast.mockClear();
  reload.mockClear();
  vi.stubEnv('PROD', true);
  vi.stubGlobal('navigator', { serviceWorker: container });
  vi.stubGlobal('document', { baseURI: 'https://example.org/spellseed/', documentElement: { lang: '', dir: '' } });
  vi.stubGlobal('location', { reload });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the first visit', () => {
  const activate = (first: FakeWorker) => {
    const { registration } = container;
    [registration.waiting, registration.active] = [null, first];
    first.become('activating');
    container.takeOver(first);
    first.become('activated');
  };

  it('says nothing about a new version, because there was no old one', async () => {
    await visit();
    const first = arrive();
    [container.registration.installing, container.registration.waiting] = [null, first];
    first.become('installed');
    activate(first);
    expect(toast).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('says nothing either when the browser is ahead of its own messages', async () => {
    await visit();
    const first = arrive();
    [container.registration.installing, container.registration.waiting] = [null, first];
    // Seen in WebKit: the page has its worker before it is told that the worker is installed.
    container.controller = first;
    first.become('installed');
    activate(first);
    expect(toast).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('a later visit', () => {
  let old: FakeWorker;
  beforeEach(() => {
    old = new FakeWorker();
    old.state = 'activated';
    container.registration.active = old;
    container.controller = old;
  });

  const accept = (incoming: FakeWorker) => {
    toast.mock.calls[0]![1]!.run();
    expect(incoming.postMessage).toHaveBeenCalledExactlyOnceWith('use-new-version');
    expect(reload).not.toHaveBeenCalled();
    container.takeOver(incoming);
    expect(reload).toHaveBeenCalledOnce();
  };

  it('offers a new version when it is there completely, and changes to it when somebody says so', async () => {
    await visit();
    const incoming = arrive();
    expect(toast).not.toHaveBeenCalled();
    [container.registration.installing, container.registration.waiting] = [null, incoming];
    incoming.become('installed');
    expect(toast).toHaveBeenCalledOnce();
    accept(incoming);
  });

  it('offers one again that nobody wanted the last time', async () => {
    const waiting = new FakeWorker();
    waiting.state = 'installed';
    container.registration.waiting = waiting;
    await visit();
    expect(toast).toHaveBeenCalledOnce();
    accept(waiting);
  });
});

it('goes on without all this where the browser forbids it', async () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
  container.register.mockRejectedValue(new Error('not here'));
  await visit();
  expect(info).toHaveBeenCalledOnce();
  expect(toast).not.toHaveBeenCalled();
  info.mockRestore();
});
