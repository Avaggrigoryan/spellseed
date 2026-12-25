import type { Server } from 'node:http';
import { openBrowser } from '../app/browser.ts';
import { addressOf, runningVersion, serve } from '../app/server.ts';
import type { Command } from '../command.ts';
import { CliError, UsageError } from '../errors.ts';
import type { Surroundings } from '../surroundings.ts';
import { VERSION } from '../version.ts';

/** "SEED" on the keys of a telephone. It stays the same, because browsers keep projects by address. */
const USUAL_PORT = 7333;
const PORTS_TO_TRY = 10;

interface Started {
  port: number;
  /** null when Spellseed was running there already. */
  server: Server | null;
}

async function start(asked: number | undefined, files: ReadonlyMap<string, Uint8Array>): Promise<Started> {
  const first = asked ?? USUAL_PORT;
  for (let port = first; port < first + (asked === undefined ? PORTS_TO_TRY : 1); port++) {
    const server = await serve(files, port, VERSION);
    if (server !== null) return { port, server };
    if ((await runningVersion(port)) !== null) return { port, server: null };
  }
  if (asked !== undefined) throw new UsageError(`Port ${asked} is not free: another program is using it, or the system keeps it for itself.`, 'Leave --port out, or choose another number.');
  throw new CliError(`Other programs are using all ports from ${first} to ${first + PORTS_TO_TRY - 1}.`, 'Choose one yourself: spellseed app --port 8000');
}

/** Ends the program when the person says so. The connections that browsers keep open must not hold it up. */
function endWithCtrlC(server: Server): void {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      server.close();
      server.closeAllConnections();
      process.exit(0);
    });
  }
}

export const appCommand: Command = {
  name: 'app',
  usage: '',
  summary: 'Open Spellseed in your browser. The easiest way to begin.',
  about: [
    'Starts the app on this computer and opens it in your browser. Only this computer can reach it, and it works without the internet.',
    `Your projects are kept in the browser, under the address of the app. That address is always ${addressOf(USUAL_PORT)}, unless another program has it or you choose another port. A different address starts with an empty list of projects.`,
    'To bring a project from the app to the command line, or the other way around, save it as a .spellseed file and open that.',
  ],
  options: [
    { name: 'port', value: '<number>', about: `Another port than ${USUAL_PORT}.` },
    { name: 'no-open', about: 'Only start it, and do not open the browser.' },
  ],
  examples: [
    { line: 'spellseed app', about: 'Start, and leave the window open while you work.' },
  ],
  takes: { atLeast: 0, atMost: 0 },

  async run(args, around: Surroundings) {
    const { port, server } = await start(args.whole('port', 1, 65535), around.assets.webApp());
    const address = addressOf(port);
    const opens = !args.has('no-open');
    if (server !== null) endWithCtrlC(server);
    if (opens) openBrowser(address, around);
    const isElsewhere = !args.has('port') && port !== USUAL_PORT;
    return {
      data: { address, port, alreadyRunning: server === null },
      print(terminal) {
        terminal.line(`Spellseed ${server === null ? 'is running already' : 'is running'} at ${terminal.bold(address)}`);
        if (opens) terminal.text('If your browser does not open by itself, type this address into it.');
        if (isElsewhere) {
          terminal.line();
          terminal.text(`Another program is using the usual port ${USUAL_PORT}. Browsers keep projects by address, so the projects you made at ${addressOf(USUAL_PORT)} are not in the list this time. They are not lost: close the other program and start Spellseed again.`);
        }
        if (server === null) return;
        terminal.line();
        terminal.text('Leave this window open while you work. To end Spellseed, press Ctrl+C here or close the window. Your projects stay in the browser.');
      },
    };
  },
};
