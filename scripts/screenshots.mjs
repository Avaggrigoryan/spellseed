/**
 * Makes the pictures of the README and the guide from the real app, with the invented example language:
 *
 *     node scripts/screenshots.mjs                all of them
 *     node scripts/screenshots.mjs words try      only these
 *
 * They are written into docs/images. Run it after a change that can be seen, and look at every picture before you commit
 * it. It needs the browser that the end-to-end tests use: npx playwright install chromium
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const REPOSITORY = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(REPOSITORY, 'node_modules/.cache/screenshots');
const IMAGES = join(REPOSITORY, 'docs/images');
/** All pictures together. They are downloaded by everybody who opens the guide, also over a slow connection. */
const MOST_BYTES = 2_000_000;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.txt': 'text/plain',
  '.webmanifest': 'application/manifest+json',
};

/** Each one starts where the one before it ended, so that they tell one story. The last value is the height. */
const PICTURES = [
  ['front', async (page) => {
    await page.locator('.squiggle').first().waitFor();
  }, 900],
  ['words', async (page) => {
    await page.getByRole('button', { name: 'Try it with an invented language' }).click();
    await page.locator('.ask-word .word').waitFor();
    await page.goto(`${page.url().replace(/\?.*/, '')}?word=doant`);
    await page.waitForFunction(() => document.querySelector('.ask-word .word')?.textContent === 'doant');
    await page.locator('.notice', { hasText: 'invented language' }).getByRole('button', { name: 'Close' }).click();
    await page.mouse.move(0, 0);
  }, 980],
  ['texts', (page) => goTo(page, 'texts'), 1000],
  ['letters', (page) => goTo(page, 'letters'), 900],
  ['endings', async (page) => {
    await goTo(page, 'endings');
    await page.getByRole('textbox', { name: 'One word' }).fill('tala');
    for (const [index, form] of ['talano', 'talaka', 'talan', 'talashi'].entries()) {
      await page.getByRole('textbox', { name: `Form ${index + 1}` }).fill(form);
    }
    await page.getByRole('button', { name: 'Find words that behave alike' }).click();
    await page.getByRole('grid').waitFor();
    await page.evaluate(() => document.activeElement?.blur());
  }, 1000],
  ['try', async (page) => {
    await goTo(page, 'try');
    await page.locator('.report-number').waitFor();
    await toTop(page, '.report-field');
  }, 980],
  ['home', async (page) => {
    await goTo(page, 'home');
    await toTop(page, 'h2:text-is("Where to?")');
  }, 980],
];

async function goTo(page, place) {
  await page.locator(`.tab[href$="/${place}"]`).click();
  await page.locator(`.tab[href$="/${place}"][aria-current]`).waitFor();
}

/** Scrolls until this part stands at the upper edge of the window. */
async function toTop(page, selector) {
  await page.locator(selector).evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 24));
}

function build() {
  const { status } = spawnSync('npx', ['vite', 'build', '--outDir', APP, '--emptyOutDir', '--logLevel', 'warn'], {
    cwd: join(REPOSITORY, 'apps/web'), stdio: 'inherit',
  });
  if (status !== 0) throw new Error('The app could not be built.');
}

/** The finished app, on a free port of this computer only. */
async function serve() {
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
    const file = join(APP, path.endsWith('/') ? `${path}index.html` : path);
    try {
      const bytes = readFileSync(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  return server;
}

/** The browser packs the picture as WebP itself, so no other program is needed. */
async function pack(page, png) {
  const base64 = await page.evaluate(async (source) => {
    const picture = await createImageBitmap(await (await fetch(source)).blob());
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    canvas.getContext('2d').drawImage(picture, 0, 0);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 })).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  }, `data:image/png;base64,${png.toString('base64')}`);
  return Buffer.from(base64, 'base64');
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !PICTURES.some(([known]) => known === name));
if (unknown.length > 0) {
  console.error(`There is no picture called ${unknown.join(', ')}. There are: ${PICTURES.map(([name]) => name).join(', ')}`);
  process.exit(2);
}

build();
mkdirSync(IMAGES, { recursive: true });
const server = await serve();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 2, locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce' });
  // The content policy of the app would refuse the packing, so it happens on an empty page.
  const packer = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  for (const [name, prepare, height] of PICTURES) {
    await page.setViewportSize({ width: 1200, height });
    await prepare(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    const bytes = await pack(packer, await page.screenshot());
    writeFileSync(join(IMAGES, `${name}.webp`), bytes);
    console.log(`docs/images/${name}.webp  ${Math.round(bytes.length / 1000)} kB`);
  }
} finally {
  await browser.close();
  server.close();
}

const total = readdirSync(IMAGES).reduce((sum, file) => sum + statSync(join(IMAGES, file)).size, 0);
console.log(`Together ${Math.round(total / 1000)} kB`);
if (total > MOST_BYTES) {
  console.error('That is too much. Make the pictures smaller or leave one out.');
  process.exitCode = 1;
}
