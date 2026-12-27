// What all tests share.
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Locator, type Page } from '@playwright/test';

/** Every call that the pages may make. The API describes them in api/storefront.openapi.json and docs/helper.md. */
const calls = [
  'GET /config',
  'POST /helper',
  'GET /catalogue?size=1000',
  'GET /catalogue/ID',
  'GET /catalogue/images/ID',
  'GET /cart',
  'POST /cart',
  'DELETE /cart',
  'POST /cart/update',
  'DELETE /cart/ID',
  'POST /register',
  'POST /login',
  'GET /logout',
  'POST /newsletter',
  'GET /profile',
  'GET /address',
  'POST /address',
  'DELETE /addresses/ID',
  'GET /card',
  'POST /card',
  'DELETE /cards/ID',
  'GET /orders',
  'POST /orders',
  'GET /orders/ID',
].map((c) => new RegExp(`^${c.replace('?', '\\?').replace('ID', '[^/?]+')}$`));

export const test = base.extend<{ tab: string; watch: undefined }>({
  /** The key that goes on to the next link or field. Safari on a Mac goes to links only with the Option key. */
  tab: async ({ browserName }, use) => {
    await use(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
  },
  /** In every test: no other calls, nothing from elsewhere, no error in a page, nothing that the browser had to block. */
  watch: [
    async ({ context, page, baseURL }, use) => {
      const wrong: string[] = [];
      context.on('request', (r) => {
        const { origin, pathname, search } = new URL(r.url());
        if (origin !== new URL(baseURL ?? '').origin) wrong.push(`asked elsewhere: ${r.url()}`);
        const call = `${r.method()} ${pathname.replace('/api', '')}${search}`;
        if (pathname.startsWith('/api/') && !r.isNavigationRequest() && !calls.some((c) => c.test(call)))
          wrong.push(`unknown call: ${call}`);
        if (r.postData() && !r.isNavigationRequest() && r.headers()['content-type'] !== 'application/json')
          wrong.push(`not sent as JSON: ${call}`);
      });
      context.on('weberror', (e) => wrong.push(`error in the page: ${e.error().message}`));
      context.on('console', (m) => {
        if (m.type() === 'error' && !/status of [45]|Failed to load resource/.test(m.text())) wrong.push(m.text());
      });
      await use(undefined);
      await page.unrouteAll({ behavior: 'ignoreErrors' }); // answers that nobody waits for anymore
      expect(wrong).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Makes a customer with a name of their own, without the pages. */
export async function customer(page: Page, more?: 'address and card', firstName = 'Tom') {
  const username = `cat-${crypto.randomUUID()}`;
  const who = { username, password: 'nine lives', firstName, lastName: 'Tabby', email: 'tom@example.com' };
  await send(page, 'POST', '/register', who);
  if (more) {
    await send(page, 'POST', '/address', {
      number: '9',
      street: 'Lives Lane',
      city: 'Purrville',
      postcode: '12345',
      country: 'USA',
    });
    await send(page, 'POST', '/card', { longNum: '4242424242424242', expires: '12/40', ccv: '123' });
  }
  return who;
}

/** Puts something into the cart, without the pages. */
export const putIntoCart = (page: Page, id: string, quantity = 1) => send(page, 'POST', '/cart', { id, quantity });

async function send(page: Page, method: string, path: string, data: object) {
  const answer = await page.request.fetch(`/api${path}`, { method, data });
  expect(answer.ok(), `${method} ${path}: ${answer.status()}`).toBe(true);
}

/** What the API says about itself. */
export const settings = (page: Page, answer: object) =>
  page.route('**/api/config', (route) => route.fulfill({ json: answer }));

/** Lets a call of the page fail as if a part of the shop were away. */
export const away = (
  page: Page,
  path: string | RegExp,
  message = 'The catalogue does not answer. Try again in a moment.',
) =>
  page.route(
    (url) => (typeof path === 'string' ? url.pathname === `/api${path}` : path.test(url.pathname)),
    (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          title: 'Service Unavailable',
          status: 503,
          detail: message,
          message,
          kind: 'unavailable',
        }),
      }),
  );

/** Holds back the answers to some calls until the test lets them go. */
export async function holdBack(page: Page, url: string | RegExp, method?: string) {
  const { promise: held, resolve: letGo } = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    if (!method || method === route.request().method()) await held;
    await route.continue();
  });
  return letGo;
}

/**
 * Presses a button that a screen reader has just read, and that goes away then. In Firefox its place in the page is the
 * selection. The answer is whether the button was still there a moment after the focus had moved.
 */
export async function pressWhileReading(button: Locator) {
  const reader = await button.evaluateHandle((button) => {
    getSelection()?.collapse(button);
    const stays = new Promise((resolve) => {
      document.addEventListener('focusin', ({ target }) => {
        if (target !== button) setTimeout(() => resolve(button.isConnected), 50);
      });
    });
    return { stays };
  });
  await button.press('Enter');
  return await reader.evaluate(({ stays }) => stays);
}

/** The heading has the focus, and a screen reader reads on from there, because no other place is left. */
export async function expectToGoOnAt(heading: Locator) {
  await expect(heading).toBeFocused();
  expect(await heading.evaluate(() => getSelection()?.rangeCount)).toBe(0);
}

/** From now on a moment in which nothing takes a click lasts a minute. */
export const stretchMoments = (page: Page) =>
  page.evaluate(() => {
    const { animate } = Element.prototype;
    Element.prototype.animate = function (frames) {
      return animate.call(this, frames, 60_000);
    };
  });

/** The first of two quick clicks. The moment in which nothing takes the second one is a long one. */
export async function clickAndStay(page: Page, control: Locator) {
  await control.click({ trial: true }); // goes there and waits until it takes a click
  await stretchMoments(page);
  await control.click();
}

/** The second one, at the same place, whatever is there now. */
export async function clickAgain(page: Page) {
  await page.mouse.down();
  await page.mouse.up();
}

/** Opens the filter if it is folded away, as it is on a phone. */
export async function openFilter(page: Page) {
  await expect(spoken(page, /products$/)).toBeVisible(); // the page is ready
  const sort = page.getByLabel('Sort by');
  if (!(await sort.isVisible()))
    await page
      .getByText(/^Filter/)
      .visible()
      .first()
      .click();
  await expect(sort).toBeVisible();
}

export const main = (page: Page) => page.getByRole('main');
export const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Words that a screen reader says by itself when they come. */
export const spoken = (page: Page, words: string | RegExp) =>
  page.locator('[aria-live], [role="status"], [role="alert"]').filter({ hasText: words });

/** The page shows all of these, wherever they stand. */
export async function expectText(page: Page, ...texts: (string | RegExp)[]) {
  for (const text of texts) await expect(main(page)).toContainText(text);
}

/** WCAG 2.2, level AA, as far as a program can check it. */
export async function expectNoBarrier(page: Page) {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' }); // no colors in between
    const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
    const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html} ${n.failureSummary}`));
    expect.soft(found, colorScheme).toEqual([]);
  }
}
