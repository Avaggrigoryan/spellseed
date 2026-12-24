/**
 * Draws public/icons/mark.svg as PNG in the sizes that phones and browsers ask for:
 *
 *   node apps/web/scripts/build-icons.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const ICONS = new URL('../public/icons/', import.meta.url);
const BLUE = '#2438c9';

const svg = await readFile(new URL('mark.svg', ICONS), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();

async function draw(name, size, share = 1) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:${BLUE}">
      <div style="width:${share * 100}vw;height:${share * 100}vw">${svg}</div>`,
  );
  await writeFile(new URL(name, ICONS), await page.screenshot());
}

await draw('icon-32.png', 32);
await draw('icon-180.png', 180);
await draw('icon-192.png', 192);
await draw('icon-512.png', 512);
// Phones cut this one into a circle or a rounded square: keep the drawing in the safe middle.
await draw('icon-maskable-512.png', 512, 0.66);
await browser.close();
