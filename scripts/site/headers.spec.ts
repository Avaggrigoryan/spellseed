import { expect, test } from '@playwright/test';

test('files whose names hold their content are kept for ever, and the two that name them never', async ({ page, request }) => {
  const list = (await (await request.get('sw.js')).text()).match(/assets\/[\w.-]+/g)!;
  expect(list.length).toBeGreaterThan(20);
  for (const path of list) expect([path, (await request.get(path)).headers()['cache-control']]).toEqual([path, 'public, max-age=31536000, immutable']);
  for (const path of ['', 'index.html', 'sw.js']) expect([path, (await request.get(path)).headers()['cache-control']]).toEqual([path, 'no-cache']);
  // Names without their content in them must not be kept like that.
  expect((await request.get('fonts/Andika-Regular.woff2')).headers()['cache-control']).toBeUndefined();
  await page.goto('./');
});

test('no page can show the app in a frame, not even one of its own', async ({ page }) => {
  await page.route('**/around', (route) => route.fulfill({ contentType: 'text/html', body: '<iframe src="./"></iframe>' }));
  await page.goto('around');
  // Chromium puts a page of its own into the frame.
  await expect.poll(() => page.frames()[1]?.url()).toBe('chrome-error://chromewebdata/');
});

test('the page cannot reach another address', async ({ page, baseURL }) => {
  await page.goto('./');
  const reached = (): Promise<string> => page.evaluate(() => fetch('https://example.org/').then(() => 'reached', (error: Error) => error.name));
  let left = false;
  await page.route('https://example.org/**', (route) => {
    left = true;
    return route.fulfill({ body: '' });
  });
  expect(await reached()).toBe('TypeError');
  expect(left).toBe(false);
  expect((await page.request.get(baseURL!)).headers()['content-security-policy']).toContain("connect-src 'self'");
});
