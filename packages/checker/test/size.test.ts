import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url));

/** The checker travels inside every one-file HTML checker that people send each other. */
it('stays under 12,000 bytes and brings no other package along', async () => {
  const { outputFiles, metafile } = await build({
    entryPoints: [entry], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, metafile: true, logLevel: 'silent',
  });
  expect(outputFiles[0]!.contents.length).toBeLessThan(12_000);
  expect(Object.keys(metafile.inputs).filter((path) => !path.includes('checker/src/'))).toEqual([]);
});
