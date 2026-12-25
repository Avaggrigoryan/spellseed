/**
 * Draws the mark of the app as spellseed.ico, the icon of the Windows program, in the sizes that Windows asks for.
 *
 *     node apps/cli/build/build-icon.mjs
 *
 * Only needed again when apps/web/public/icons/mark.svg changes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const SIZES = [16, 20, 24, 32, 40, 48, 64, 256];
const mark = readFileSync(new URL('../../web/public/icons/mark.svg', import.meta.url), 'utf8');

/** The pixels of the mark, four bytes each: red, green, blue, opacity. */
async function draw(size) {
  return Buffer.from(await page.evaluate(async ({ size, svg }) => {
    const image = new Image(size, size);
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await image.decode();
    const context = new OffscreenCanvas(size, size).getContext('2d');
    context.drawImage(image, 0, 0, size, size);
    return [...context.getImageData(0, 0, size, size).data];
  }, { size, svg: mark }));
}

function png(size, pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Array.from({ length: size }, (_, y) => Buffer.concat([Buffer.from([0]), pixels.subarray(y * size * 4, (y + 1) * size * 4)]));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Small icons are bitmaps inside of icon files: rows from the bottom up, blue first, then one bit of mask per pixel. */
function bitmap(size, pixels) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const rows = Array.from({ length: size }, (_, y) => {
    const row = Buffer.from(pixels.subarray((size - 1 - y) * size * 4, (size - y) * size * 4));
    for (let at = 0; at < row.length; at += 4) [row[at], row[at + 2]] = [row[at + 2], row[at]];
    return row;
  });
  return Buffer.concat([header, ...rows, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
const images = [];
for (const size of SIZES) {
  const pixels = await draw(size);
  images.push({ size, data: size >= 256 ? png(size, pixels) : bitmap(size, pixels) });
}
await browser.close();

const directory = Buffer.alloc(6 + 16 * images.length);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(images.length, 4);
let at = directory.length;
images.forEach(({ size, data }, i) => {
  const entry = 6 + 16 * i;
  directory.set([size % 256, size % 256, 0, 0], entry);
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(data.length, entry + 8);
  directory.writeUInt32LE(at, entry + 12);
  at += data.length;
});
writeFileSync(new URL('./spellseed.ico', import.meta.url), Buffer.concat([directory, ...images.map(({ data }) => data)]));
