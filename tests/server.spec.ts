// What the web server sends. This needs no browser, so it does not use the test of shop.ts, which opens one.
import { type APIRequestContext, expect, test } from '@playwright/test';

/** Every page, and its title as it is sent: before a script has asked the API for the name of a product. */
const pages = {
  '/': 'MuShop',
  '/index.html': 'MuShop',
  '/catalog.html': 'Catalog - MuShop',
  '/category.html': 'Products - MuShop',
  '/subcategory.html': 'Products - MuShop',
  '/product.html': 'Product - MuShop',
  '/cart.html': 'Your cart - MuShop',
  '/checkout.html': 'Checkout - MuShop',
  '/auth.html': 'Sign in - MuShop',
  '/personal.html': 'Your account - MuShop',
  '/orders.html': 'Your orders - MuShop',
  '/reviews.html': 'Write a review - MuShop',
  '/about.html': 'How the shop is built - MuShop',
  '/contacts.html': 'Contact - MuShop',
  '/delivery.html': 'Delivery - MuShop',
  '/faq.html': 'Questions and answers - MuShop',
  '/error.html': 'Something went wrong - MuShop',
  '/50x.html': 'Something went wrong - MuShop',
};
const files: Record<string, RegExp> = {
  '/app.js': /^(text|application)\/javascript/,
  '/app.css': /^text\/css/,
  '/favicon.ico': /^image\//,
  '/site.webmanifest': /json/,
  '/licenses.txt': /^text\/plain/,
};
for (const at of Object.keys(pages)) files[at] = /^text\/html/;
const unknown = ['/nowhere', '/nowhere.html', '/a/b/c.html', '/a/app.js'];
/** They show a customer, who may have signed out before somebody presses "back". */
const forCustomers = ['/auth.html', '/checkout.html', '/personal.html', '/orders.html'];

for (const [at, type] of Object.entries(files)) {
  test(`${at} is there, and the browser asks for a new version at every visit`, async ({ request }) => {
    const answer = await request.get(at);
    expect(answer.status()).toBe(200);
    expect(answer.headers()['content-type']).toMatch(type);
    expect(answer.headers()['cache-control']).toBe(forCustomers.includes(at) ? 'no-store' : 'no-cache');
  });

  test(`${at} is not sent again when it has not changed`, async ({ request }) => {
    const { etag = '' } = (await request.get(at)).headers();
    expect(etag).toMatch(/^(W\/)?".+"$/);
    expect((await request.get(at, { headers: { 'If-None-Match': etag } })).status()).toBe(304);
    expect((await request.get(at, { headers: { 'If-None-Match': '"another"' } })).status()).toBe(200);
  });
}

for (const at of unknown)
  test(`${at} does not exist, and says so with a page`, async ({ request }) => {
    const answer = await request.get(at);
    expect(answer.status()).toBe(404);
    expect(answer.headers()['content-type']).toMatch(/^text\/html/);
    expect(answer.headers()['cache-control']).toBe('no-cache');
    expect(await answer.text()).toBe(await (await request.get('/404.html')).text());
  });

for (const at of ['/', '/app.js', '/app.css', '/favicon.ico', '/licenses.txt', '/config.json', '/nowhere.html'])
  test(`${at} comes with strict headers`, async ({ request }) => {
    const headers = (await request.get(at)).headers();
    const policy = new Map(
      (headers['content-security-policy'] ?? '').split(';').map((part) => {
        const [name = '', ...sources] = part.trim().split(/\s+/);
        return [name, sources];
      }),
    );
    const from = (name: string) => policy.get(name) ?? policy.get('default-src');
    expect(from('script-src')).toEqual(["'self'"]);
    expect(from('style-src')).toEqual(["'self'"]);
    expect(from('connect-src')).toEqual(["'self'"]);
    expect(from('img-src')).toEqual(expect.arrayContaining(["'self'", 'https:']));
    expect(policy.get('default-src')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'self'"]); // from here on, nothing stands in if one is missing
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('frame-ancestors')).toEqual(["'self'"]);
    expect(headers['x-content-type-options']).toBe('nosniff');
    // Any that does not tell another shop which page somebody comes from.
    expect(headers['referrer-policy']).toMatch(
      /^(no-referrer|same-origin|strict-origin|strict-origin-when-cross-origin)$/,
    );
  });

test('every page has its title before a script runs', async ({ request }) => {
  const titles: Record<string, string | undefined> = {};
  for (const at of Object.keys(pages)) titles[at] = /<title>(.*)<\/title>/.exec(await html(request, at))?.[1];
  expect(titles).toEqual(pages);
});

test('all that a page needs is there, with an address that works below any other', async ({ request }) => {
  const named = [...(await html(request, '/a/b/c.html')).matchAll(/\s(?:src|href)="([^"]*)"/g)].map(
    ([, at = '']) => at,
  );
  expect(named).toEqual(expect.arrayContaining(['/app.js', '/app.css', '/site.webmanifest']));
  for (const at of named) {
    expect(at).toMatch(/^\/[^/]/);
    expect((await request.get(at)).status(), at).toBe(200);
  }
});

test('the icons of the shop are pictures, and the browser asks for new ones at every visit', async ({ request }) => {
  const { icons } = await (await request.get('/site.webmanifest')).json();
  expect(icons.length).toBeGreaterThan(0);
  for (const { src, type } of icons) {
    const answer = await request.get(src);
    expect(answer.status(), src).toBe(200);
    const headers = { 'content-type': type, 'cache-control': 'no-cache', etag: expect.any(String) };
    expect(answer.headers(), src).toMatchObject(headers);
  }
});

test('/config.json has the version, and nobody keeps it', async ({ request }) => {
  const answer = await request.get('/config.json');
  expect(answer.status()).toBe(200);
  expect(answer.headers()['content-type']).toMatch(/^application\/json/);
  expect(answer.headers()['cache-control']).toBe('no-store');
  expect(answer.headers()).not.toHaveProperty('etag');
  expect((await answer.json()).version).toMatch(/^[\w.+-]+$/);
});

test('/licenses.txt has the licenses of the shop and of what is in the script', async ({ request }) => {
  const text = await (await request.get('/licenses.txt')).text();
  expect(text).toMatch(/^# Licenses\n\nMuShop is open source under the Apache License 2\.0:\n/);
  for (const name of ['react', 'react-dom', 'scheduler']) expect(text).toContain(name);
  expect(text).toContain('Permission is hereby granted, free of charge');
});

for (const at of ['/app.js', '/app.css'])
  test(`${at} is compressed on its way, also for a gateway`, async ({ request }) => {
    for (const headers of [undefined, { Via: '1.1 gateway' }])
      expect((await request.get(at, { headers })).headers()['content-encoding']).toMatch(/^(gzip|br|zstd)$/);
  });

test('/healthz says that the web server is well', async ({ request }) => {
  const answer = await request.get('/healthz');
  expect(answer.status()).toBe(200);
  expect((await answer.text()).trim()).toBe('ok');
});

const html = async (request: APIRequestContext, at: string) => (await request.get(at)).text();
