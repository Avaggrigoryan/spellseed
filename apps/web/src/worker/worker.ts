import { calls } from './calls.ts';
import type { Request } from './protocol.ts';
import { serve } from './serve.ts';

const scope = globalThis as unknown as DedicatedWorkerGlobalScope;
const receive = serve(calls, (reply, transfer) => scope.postMessage(reply, transfer));
scope.addEventListener('message', (event: MessageEvent<Request>) => receive(event.data));
