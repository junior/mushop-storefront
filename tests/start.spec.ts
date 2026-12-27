// What "npm start" serves. It is another web server than the one in the image, and must know the same addresses.
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { titles } from '../src/titles.ts';

let server: ViteDevServer;
let shop = '';

test.beforeAll(async () => {
  server = await createServer({ logLevel: 'error', server: { port: 0, strictPort: false, hmr: false } });
  await server.listen();
  shop = server.resolvedUrls?.local[0] ?? '';
});
test.afterAll(() => server.close());

test('"npm start" has every page', async ({ request }) => {
  for (const [name, title] of Object.entries(titles)) {
    const answer = await request.get(`${shop}${name}.html`);
    expect(answer.status(), name).toBe(200);
    expect(await answer.text(), name).toContain(`<title>${title}</title>`);
  }
  expect((await request.get(`${shop}nowhere.html`)).status()).toBe(404);
});

test('"npm start" has the settings and the licenses, too', async ({ request }) => {
  const settings = await request.get(`${shop}config.json`);
  expect(settings.headers()['content-type']).toContain('application/json');
  expect(await settings.json()).toEqual({ version: expect.any(String) });
  const licenses = await request.get(`${shop}licenses.txt`);
  expect(licenses.status()).toBe(200);
  expect(licenses.headers()['content-type']).toContain('text/plain');
  expect(await licenses.text()).toContain('MuShop is open source under the Apache License 2.0');
  for (const name of ['react', 'react-dom', 'scheduler'])
    expect(await licenses.text()).toMatch(new RegExp(`^## ${name} - [0-9]`, 'm'));
});
