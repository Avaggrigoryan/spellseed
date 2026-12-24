#!/usr/bin/env node
/**
 * Bundles the script and the styles of the one-page checker into
 * packages/exporters/src/html/runtime.generated.ts, which is kept in the repository so that the
 * exporters need no build step. Run it after changing packages/checker, the word splitter in
 * packages/core/src/text, or packages/exporters/src/html. A test compares the file with a fresh build.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const folder = new URL('../packages/exporters/src/html/', import.meta.url);
export const target = new URL('runtime.generated.ts', folder);

/** Hashes let the page forbid every script and style but these two. */
const policyHash = (text) => `sha256-${createHash('sha256').update(text).digest('base64')}`;

async function bundle(name) {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(name, folder))],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: ['chrome109', 'firefox115', 'safari16'],
    legalComments: 'none',
    charset: 'utf8',
    logLevel: 'warning',
  });
  const text = result.outputFiles[0].text.trim();
  // Text in <script> and <style> cannot be escaped. esbuild writes "<\/script" by itself, but be sure.
  if (/<\/(script|style)|<!--/i.test(text)) throw new Error(`${name} contains text that would end its element.`);
  return text;
}

export async function generate() {
  const [script, style, fflate] = await Promise.all([
    bundle('runtime.ts'),
    bundle('style.css'),
    readFile(new URL('../node_modules/fflate/LICENSE', import.meta.url), 'utf8'),
  ]);
  return `// Written by scripts/gen-html-runtime.mjs. Do not edit.
export const SCRIPT = ${JSON.stringify(script)};
export const SCRIPT_HASH = '${policyHash(script)}';
export const STYLE = ${JSON.stringify(style)};
export const STYLE_HASH = '${policyHash(style)}';
/** The licence of the one library inside, which asks to travel along. */
export const FFLATE_LICENCE = ${JSON.stringify(fflate.trim())};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = await generate();
  const before = await readFile(target, 'utf8').catch(() => '');
  if (text !== before) await writeFile(target, text);
  console.log(`${text === before ? 'Unchanged' : 'Written'}: ${fileURLToPath(target)}, ${Math.round(text.length / 1000)} kB`);
}
