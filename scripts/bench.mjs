// The benchmark is written in TypeScript, which Node runs directly from version 22.18 on.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`The benchmark needs Node 22.18 or newer. This is ${process.versions.node}.`);
  process.exit(1);
}

const { main } = await import('../bench/src/main.ts');
try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
