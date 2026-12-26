// A customer's account: signing in and out, the address, the card and the orders.
import type { Page } from '@playwright/test';
import {
  away,
  button,
  clickAgain,
  clickAndStay,
  customer,
  expect,
  expectText,
  expectToGoOnAt,
  h1,
  holdBack,
  main,
  openFilter,
  pressWhileReading,
  putIntoCart,
  spoken,
  test,
} from './shop.ts';

const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name, exact: true });

/** The sample customer of the API. Every sign-in gives a copy of its own, so tests do not meet in it. */
const coolcat = { username: 'coolcat', password: 'coolcat' };
const itsAccount = /^\w+, your account$/;

/** Fills in the form "Sign in" and sends it. */
async function signIn(page: Page, { username, password } = coolcat) {
  const form = page.getByRole('form', { name: 'Sign in' });
  await form.getByLabel('User name', { exact: true }).fill(username);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign in' }).click();
}

/** Fills in the form "Create an account" and sends it. */
async function createAccount(
  page: Page,
  who: { firstName: string; lastName: string; email?: string; username: string; password: string },
) {
  const form = page.getByRole('form', { name: 'Create an account' });
  await form.getByLabel('First name', { exact: true }).fill(who.firstName);
  await form.getByLabel('Last name', { exact: true }).fill(who.lastName);
  if (who.email) await form.getByLabel('E-mail address (optional)', { exact: true }).fill(who.email);
  await form.getByLabel('User name', { exact: true }).fill(who.username);
  await form.getByLabel('Password', { exact: true }).fill(who.password);
  await form.getByRole('button', { name: 'Create the account' }).click();
}

/** Orders this product for the customer, without the pages, and gives the number of the order. */
async function order(page: Page, id = 'MU-301', quantity = 1) {
  await putIntoCart(page, id, quantity);
  const answer = await page.request.post('/api/orders');
  expect(answer.ok()).toBe(true);
  return ((await answer.json()) as { id: string }).id;
}

/** Ends the sign-in without the pages, as if it had happened somewhere else. */
const signOutElsewhere = (page: Page) => page.context().clearCookies();

test.describe('signing in', () => {
  test('leads to the front page, and every page knows the name', async ({ page }) => {
    const who = await customer(page);
    await signOutElsewhere(page);
    await page.goto('/auth.html');
    await expect(h1(page, 'Sign in')).toBeVisible();
    await signIn(page, who);
    await expect(page).toHaveURL('/');
    await expect(link(page, 'Tom, your account')).toHaveText('Tom');
    await expect(link(page, 'Sign in')).toHaveCount(0);
    await page.goto('/about.html');
    await link(page, 'Tom, your account').click();
    await expect(h1(page, 'Your account')).toBeVisible();
  });

  test('and a new account hide the password while somebody types it', async ({ page }) => {
    await page.goto('/auth.html');
    const passwords = page.getByLabel('Password', { exact: true });
    await expect(passwords).toHaveCount(2);
    for (const field of await passwords.all()) await expect(field).toHaveAttribute('type', 'password');
  });

  test('has its heading before the page knows who is there', async ({ page }) => {
    const letGo = await holdBack(page, '**/api/profile');
    await page.goto('/auth.html');
    await expect(h1(page, 'Sign in')).toBeVisible();
    await expect(page.getByLabel('Password')).toHaveCount(0);
    letGo();
    await expect(page.getByLabel('Password')).toHaveCount(2);
  });

  test('says when user name and password do not match', async ({ page }) => {
    await page.goto('/auth.html');
    const wrong = { username: 'coolcat', password: 'hot dog' };
    const words = spoken(page, 'This user name and password do not match.');
    await signIn(page, wrong);
    await expect(words).toBeVisible();
    await expect(h1(page, 'Sign in')).toBeVisible();
    await expect(link(page, 'Sign in')).toBeVisible();
    // A screen reader says the same words again only if they stand in a new place.
    const place = await words.elementHandle();
    await signIn(page, wrong);
    await expect.poll(() => place?.evaluate((e) => e.isConnected)).toBe(false);
    await expect(words).toBeVisible();
  });

  // As the keyboard of a phone likes to add one.
  // Things move when words come or go, and the second of two quick clicks would hit another one.
  test('takes no click in the moment in which its words come or go', async ({ page }) => {
    const letGo = await holdBack(page, '**/api/login');
    await page.goto('/auth.html');
    const form = page.getByRole('form', { name: 'Sign in' });
    await form.getByLabel('User name', { exact: true }).fill('coolcat');
    await form.getByLabel('Password', { exact: true }).fill('a wrong one');
    await clickAndStay(page, form.getByRole('button', { name: 'Sign in' }));
    /** What the page does with clicks at the beginning, in the middle and at the end of the moment, which it ends then. */
    const clicks = () =>
      page.evaluate(() => {
        const moments = document.body.getAnimations();
        const seen = [0, 30_000, 59_999].map((time) => {
          for (const moment of moments) moment.currentTime = time;
          return getComputedStyle(document.body).pointerEvents;
        });
        for (const moment of moments) moment.cancel();
        return seen;
      });
    expect(await clicks()).toEqual(['none', 'none', 'none']);
    expect(await clicks()).toEqual(['auto', 'auto', 'auto']);
    letGo();
    await expect(form.locator('.problem')).toBeVisible();
    expect(await clicks()).toEqual(['none', 'none', 'none']);
  });

  test('works in a browser that lets the pages keep nothing but the cookie', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Forbidden', 'SecurityError');
        },
      });
    });
    await page.goto('/auth.html');
    await signIn(page);
    await expect(page).toHaveURL('/');
    await page.goto('/about.html');
    await expect(link(page, itsAccount)).toBeVisible();
  });

  test('does not mind a blank behind the user name', async ({ page }) => {
    const username = `cat-${crypto.randomUUID()}`;
    const password = 'nine lives';
    await page.goto('/auth.html');
    const sent = page.waitForRequest('**/api/register');
    await createAccount(page, { firstName: 'Tom', lastName: 'Tabby', username: `${username} `, password });
    expect((await sent).postDataJSON().username).toBe(username);
    await expect(link(page, 'Tom, your account')).toBeVisible();
    await signOutElsewhere(page);
    await page.goto('/auth.html');
    await signIn(page, { username: `${username} `, password });
    await expect(link(page, 'Tom, your account')).toBeVisible();
  });

  // That answer brings a cookie for somebody new. If it came last, it would take the place of the one for the sign-in.
  test('waits for the first answer about the cart', async ({ page }) => {
    const calls: string[] = [];
    const sent = Promise.withResolvers<void>();
    await page.route(/\/api\/(cart|login)$/, async (route) => {
      const name = new URL(route.request().url()).pathname;
      if (name === '/api/cart') await sent.promise;
      const response = await route.fetch();
      calls.push(name);
      await route.fulfill({ response });
    });
    await page.goto('/auth.html');
    await signIn(page);
    sent.resolve();
    await expect(link(page, itsAccount)).toBeVisible();
    expect(calls[0]).toBe('/api/cart');
  });

  test('is finished before a link leads to another page', async ({ page }) => {
    const letGo = await holdBack(page, '**/api/login');
    await page.goto('/auth.html');
    await signIn(page);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Delivery' }).click();
    letGo();
    await expect(h1(page, 'Delivery')).toBeVisible();
    await expect(link(page, itsAccount)).toBeVisible();
  });

  test('says when the browser keeps no cookie, and so nobody is signed in', async ({ page }) => {
    await page.route('**/api/profile', (route) => route.fulfill({ status: 401 }));
    await page.goto('/auth.html');
    await signIn(page);
    await expect(page.getByText('This browser does not keep the cookie of the shop.')).toBeVisible();
  });

  // After an answer 204 a browser stays where it is, as if somebody had stopped it.
  test('works again after a while if the next page does not come', async ({ page }) => {
    await page.clock.install();
    let calls = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/api/login')) calls++;
    });
    await page.route('/', (route) => route.fulfill({ status: 204 }));
    await page.goto('/auth.html');
    const leaving = page.waitForRequest('/');
    await signIn(page);
    await leaving;
    await signIn(page); // too early
    await page.clock.runFor(20_000);
    await page.unrouteAll();
    await signIn(page);
    await expect(page).toHaveURL('/');
    expect(calls).toBe(2);
  });

  test('is not asked of somebody who is signed in', async ({ page }) => {
    await customer(page);
    await page.goto('/auth.html');
    await expect(h1(page, 'You are signed in')).toBeVisible();
    await expect(main(page)).toContainText('Tom');
    await expect(main(page).getByRole('link', { name: /account/i })).toBeVisible();
    await expect(main(page).getByRole('link', { name: /orders/i })).toBeVisible();
    await expect(button(page, 'Sign out')).toBeVisible();
    await expect(page.getByLabel('Password')).toHaveCount(0);
  });

  test('is noticed in the other tabs', async ({ page }) => {
    const other = await page.context().newPage();
    await away(other, '/cart', 'The cart is away.');
    await other.goto('/product.html?id=MU-301');
    await other
      .getByRole('button', { name: /^Add to cart/ })
      .first()
      .click();
    await expect(other.getByText('The cart is away.')).toBeVisible();
    await expect(link(other, 'Sign in')).toBeVisible();
    await page.goto('/auth.html');
    await signIn(page);
    await expect(link(other, itsAccount)).toBeVisible();
    await expect(other.getByText('The cart is away.')).toHaveCount(0); // the page starts over
  });
});

test.describe('a new account', () => {
  test('is open at once and shows what was typed', async ({ page }) => {
    const username = `cat-${crypto.randomUUID()}`;
    await page.goto('/auth.html');
    await createAccount(page, {
      firstName: 'Tom',
      lastName: 'Tabby',
      email: 'tom@example.com',
      username,
      password: 'nine lives',
    });
    await expect(page).toHaveURL('/');
    await link(page, 'Tom, your account').click();
    await expect(h1(page, 'Your account')).toBeVisible();
    await expectText(page, 'Tom', 'Tabby', username, 'tom@example.com');
  });

  test('cannot have a user name that is taken', async ({ page }) => {
    await page.goto('/auth.html');
    await createAccount(page, { firstName: 'Tom', lastName: 'Tabby', ...coolcat });
    await expect(page.getByText('This user name is taken. Sign in with it, or choose another one.')).toBeVisible();
    await expect(link(page, 'Sign in')).toBeVisible();
  });

  test('is open even if the shop cannot say at once who that is', async ({ page }) => {
    await page.goto('/auth.html');
    await expect(h1(page, 'Sign in')).toBeVisible();
    await page.route('**/api/profile', (route) => route.fulfill({ status: 503 }), { times: 1 });
    const username = `cat-${crypto.randomUUID()}`;
    await createAccount(page, { firstName: 'Tom', lastName: 'Tabby', username, password: 'nine lives' });
    await expect(page).toHaveURL('/');
    await expect(link(page, 'Tom, your account')).toBeVisible();
  });

  test('is made once, however often somebody clicks', async ({ page }) => {
    let accounts = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/api/register')) accounts++;
    });
    const clickAgain = async () => {
      await page.mouse.down(); // at the same place
      await page.mouse.up();
    };
    const letGo = await holdBack(page, '/'); // the next page is slow
    await page.goto('/auth.html');
    const leaving = page.waitForRequest('/');
    const username = `cat-${crypto.randomUUID()}`;
    await createAccount(page, { firstName: 'Tom', lastName: 'Tabby', username, password: 'nine lives' });
    await clickAgain();
    await leaving;
    await clickAgain();
    letGo();
    await expect(link(page, 'Tom, your account')).toBeVisible();
    expect(accounts).toBe(1);
  });

  test('takes letters of every kind, and markup stays text', async ({ page }) => {
    const who = {
      firstName: 'Zo\u00eb <b>',
      lastName: '\u732b & <i>Sons</i>',
      username: `\u732b \u{1f408} <b>${crypto.randomUUID()}</b>`,
      password: 'p\u00e4ss: "\u{1f41f}" <script>',
    };
    await page.goto('/auth.html');
    await createAccount(page, who);
    await link(page, 'Zo\u00eb <b>, your account').click();
    await expectText(page, who.firstName, who.lastName, who.username);
    await expect(main(page).getByText('none', { exact: true })).toBeVisible(); // no e-mail address
    await button(page, 'Sign out').click();
    await expect(page).toHaveURL('/');
    await link(page, 'Sign in').click();
    await signIn(page, who);
    await expect(link(page, 'Zo\u00eb <b>, your account')).toBeVisible();
  });
});

test.describe('after signing in, a customer', () => {
  test('is back at the cart, which is as full as before', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await page.goto('/cart.html');
    await expect(button(page, 'Remove Morning Purr Brush')).toBeVisible();
    await link(page, 'Sign in').click();
    await signIn(page);
    await expect(h1(page, 'Your cart')).toBeVisible();
    await expect(button(page, 'Remove Morning Purr Brush')).toBeVisible();
  });

  test('is at the checkout, if that was the way', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await page.goto('/cart.html');
    await link(page, 'Go to checkout').click();
    await signIn(page);
    await expect(h1(page, 'Checkout')).toBeVisible();
    await expect(button(page, 'Place the order')).toBeEnabled(); // coolcat has an address and a card
  });

  test('sees the order whose address was opened', async ({ page }) => {
    const who = await customer(page, 'address and card');
    const id = await order(page);
    await signOutElsewhere(page);
    await page.goto(`/orders.html?id=${id}`);
    await signIn(page, who);
    await expect(h1(page, `Order ${id}`)).toBeVisible();
    await expect(page).toHaveURL(`/orders.html?id=${id}`);
  });

  test('is back at the search, with everything behind the question mark', async ({ page }) => {
    await page.goto('/category.html?search=soft&from=10');
    await expect(h1(page, 'Results for "soft"')).toBeVisible();
    await link(page, 'Sign in').click();
    await signIn(page);
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('search') === 'soft' && url.searchParams.get('from') === '10',
    );
    await expect(link(page, 'Crumb Chaser Broom Set')).toBeVisible();
  });

  test('is back at the list with its filter', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    await page.getByRole('checkbox', { name: /^Mu Care/ }).check();
    await expect(page.getByText('6 of 30 products')).toBeVisible();
    await link(page, 'Sign in').click();
    await signIn(page);
    await expect(page).toHaveURL('/category.html?brand=Mu+Care');
    await expect(page.getByText('6 of 30 products')).toBeVisible();
  });

  // The tab in the middle is one that browsers leave out, and then two slashes are left.
  for (const next of [
    'https://example.com',
    '//example.com',
    '/\\example.com',
    '/\t/example.com',
    'javascript:alert(1)',
    'data:text/html,<h1>Hello</h1>',
    '/api/logout',
    '/error.html', // it would look as if the sign-in had not worked
    '/404.html',
    '/nothing.html',
  ])
    test(`is not sent to ${JSON.stringify(next)}`, async ({ page }) => {
      await page.goto(`/auth.html?next=${encodeURIComponent(next)}`);
      await signIn(page);
      await expect(page).toHaveURL('/');
      await expect(link(page, itsAccount)).toBeVisible();
    });

  test('takes no name and no password from the address along', async ({ page, baseURL }) => {
    const next = new URL('/cart.html?from=here', baseURL);
    next.username = 'somebody';
    next.password = 'secret';
    await page.goto(`/auth.html?next=${encodeURIComponent(next.href)}`);
    await signIn(page);
    await expect(h1(page, 'Your cart')).toBeVisible();
    expect(await page.evaluate(() => document.URL)).toBe(new URL('/cart.html?from=here', baseURL).href);
  });

  // An address of this shop, but without its beginning it would be //example.com.
  test('stays in the shop with "/.//example.com"', async ({ page }) => {
    await page.goto(`/auth.html?next=${encodeURIComponent('/.//example.com')}`);
    const { host } = new URL(page.url());
    await signIn(page);
    await expect(link(page, itsAccount)).toBeVisible();
    expect(new URL(page.url()).host).toBe(host);
  });
});

test.describe('a page for customers', () => {
  for (const path of ['/checkout.html', '/personal.html', '/orders.html', '/orders.html?id=ABCDE-FGHIJ'])
    test(`sends everybody else to the sign-in, and "back" works: ${path}`, async ({ page }) => {
      await page.goto('/about.html');
      await page.goto(path);
      await expect(h1(page, 'Sign in')).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === '/auth.html' && url.searchParams.get('next') === path);
      await page.goBack();
      await expect(page).toHaveURL('/about.html');
    });

  test('leads to the others', async ({ page }) => {
    await customer(page);
    await page.goto('/personal.html');
    const account = page.getByRole('navigation', { name: 'Account' });
    await account.getByRole('link', { name: 'Your orders' }).click();
    await expect(h1(page, 'Your orders')).toBeVisible();
    await account.getByRole('link', { name: 'Your account' }).click();
    await expect(h1(page, 'Your account')).toBeVisible();
  });
});

test.describe('the address', () => {
  const home = { 'House number': '9', Street: 'Lives Lane', City: 'Purrville', 'Postal code': '12345', Country: 'USA' };

  /** Types an address into the form and sends it. */
  async function save(page: Page, address = home) {
    for (const [label, text] of Object.entries(address)) await page.getByLabel(label).fill(text);
    await button(page, 'Save the address').click();
  }

  test('is kept once it is saved', async ({ page }) => {
    await customer(page);
    await page.goto('/personal.html');
    await save(page);
    await expect(button(page, 'Change the address')).toBeVisible();
    await page.reload();
    await expect(button(page, 'Change the address')).toBeVisible();
    await expectText(page, '9 Lives Lane', '12345 Purrville', 'USA');
  });

  test('needs all its fields', async ({ page }) => {
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Save the address')).toBeVisible();
    await expect(button(page, 'Cancel')).toHaveCount(0); // there is none to go back to
    await save(page, { ...home, 'Postal code': '' });
    await expect(page.getByLabel('Postal code')).toBeFocused(); // here the browser says what is missing
    await expect(button(page, 'Save the address')).toBeVisible();
  });

  test('is saved before a link leads to another page', async ({ page }) => {
    await customer(page);
    await page.goto('/personal.html');
    const letGo = await holdBack(page, '**/api/address', 'POST');
    await save(page);
    await link(page, 'Your orders').click();
    await expect(spoken(page, 'One moment ...')).toBeVisible();
    letGo();
    await expect(h1(page, 'Your orders')).toBeVisible();
    expect(await (await page.request.get('/api/address')).json()).toMatchObject({ street: home.Street });
  });

  test('is refused with the words of the shop', async ({ page }) => {
    await customer(page);
    await page.goto('/personal.html');
    await save(page, { ...home, City: '   ' });
    await expect(page.getByText('Enter the city.')).toBeVisible();
    await expect(button(page, 'Save the address')).toBeVisible();
  });

  test('can be changed', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the address').click();
    for (const [label, text] of Object.entries(home)) await expect(page.getByLabel(label)).toHaveValue(text);
    await save(page, { ...home, Street: 'Sunny Side' });
    await expect(button(page, 'Change the address')).toBeVisible();
    await expect(main(page)).toContainText('Sunny Side');
    await expect(main(page)).not.toContainText('Lives Lane');
  });

  test('is in sight again after a click on a button far below it', async ({ page }) => {
    await customer(page, 'address and card');
    await page.setViewportSize({ width: 390, height: 400 });
    await page.goto('/personal.html');
    const heading = page.getByRole('heading', { level: 2, name: 'Address' });
    for (const name of ['Save the address', 'Cancel']) {
      await button(page, 'Change the address').click();
      await button(page, name).click({ trial: true }); // goes there
      await expect(heading).not.toBeInViewport();
      await button(page, name).click();
      await expect(button(page, 'Change the address')).toBeVisible();
      await expect(heading).toBeInViewport();
    }
  });

  test('stays as it was after "Cancel"', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the address').click();
    await expect(page.getByLabel('Street')).toHaveValue('Lives Lane');
    await page.getByLabel('Street').fill('Sunny Side');
    await button(page, 'Cancel').click();
    await expect(button(page, 'Change the address')).toBeVisible();
    await expect(main(page)).toContainText('Lives Lane');
    await expect(main(page)).not.toContainText('Sunny Side');
  });

  test('is the new one after "Cancel" if that was already on its way', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.goto('/checkout.html');
    const letGo = await holdBack(page, '**/api/address', 'POST');
    await button(page, 'Change the address').click();
    await save(page, { ...home, Street: 'Sunny Side' });
    await button(page, 'Cancel').click();
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200))); // time to show the old one
    await expect(button(page, 'Place the order')).toBeDisabled();
    letGo();
    await expect(main(page)).toContainText('Sunny Side');
    await expect(button(page, 'Place the order')).toBeEnabled();
  });

  test('waits after "Cancel" until the page knows what was just saved', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the address').click();
    const { promise, resolve } = Promise.withResolvers<void>();
    const waits = [promise]; // Only the first answer waits. The next one would be faster.
    await page.route('**/api/address', async (route) => {
      const response = await route.fetch();
      if (route.request().method() === 'GET') await waits.pop();
      await route.fulfill({ response });
    });
    const asked = page.waitForRequest((r) => r.method() === 'GET' && r.url().endsWith('/api/address'));
    await save(page, { ...home, Street: 'Sunny Side' });
    await asked;
    await button(page, 'Cancel').click();
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200))); // time to ask too early
    await expect(button(page, 'Change the address')).toHaveCount(0);
    resolve();
    await expect(main(page)).toContainText('Sunny Side');
  });

  test('is the one that the shop has, even if the answer to a change was lost', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the address').click();
    // The shop saves the new one, but then it does not answer.
    await page.route('**/api/address', (route) =>
      route.request().method() === 'GET' ? route.fulfill({ status: 503 }) : route.continue(),
    );
    await save(page, { ...home, Street: 'Sunny Side' });
    await expect(page.getByText('The shop does not answer at the moment.')).toBeVisible();
    await page.unrouteAll();
    await button(page, 'Cancel').click();
    await expect(main(page)).toContainText('Sunny Side');

    // The same when it is removed.
    await page.route('**/api/addresses/*', async (route) => {
      await route.fetch();
      await route.fulfill({ status: 503 });
    });
    await button(page, 'Remove the address').click();
    await expect(page.getByText('The shop does not answer at the moment.')).toBeVisible();
    await expect(button(page, 'Save the address')).toBeVisible();
  });

  // The card moves up when the form goes away, so the second click hits one of its buttons.
  for (const name of ['Save the address', 'Cancel'])
    test(`leaves the card alone after a double click on "${name}"`, async ({ page }) => {
      await customer(page, 'address and card');
      await putIntoCart(page, 'MU-301');
      await page.setViewportSize({ width: 1024, height: 1400 }); // everything fits, so nothing scrolls
      await page.goto('/checkout.html');
      await button(page, 'Change the address').click();
      await clickAndStay(page, button(page, name));
      await expect(button(page, name)).toHaveCount(0);
      await clickAgain(page);
      await expect(main(page)).toContainText('Lives Lane');
      await expect(main(page)).toContainText('Card ending in 4242');
      await expect(button(page, 'Place the order')).toBeEnabled();
    });

  // These buttons can come up under the pointer of somebody who has clicked twice on "Save the address".
  test('cannot be removed in the first moment', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the address').click();
    /** Whether a click would hit the button, now and after a second. */
    const hits = await button(page, 'Cancel').evaluate(async (cancel: HTMLElement) => {
      const { promise, resolve } = Promise.withResolvers<HTMLElement>();
      new MutationObserver(() => {
        const remove = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Remove the address');
        if (remove) resolve(remove);
      }).observe(document.body, { childList: true, subtree: true });
      cancel.click();
      const remove = await promise;
      remove.scrollIntoView({ block: 'center' });
      const hit = () => {
        const { x, y, width, height } = remove.getBoundingClientRect();
        return document.elementFromPoint(x + width / 2, y + height / 2) === remove;
      };
      const first = hit();
      await new Promise((done) => setTimeout(done, 1000));
      return [first, hit()];
    });
    expect(hits).toEqual([false, true]);
  });

  test('can be removed', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    const letGo = await holdBack(page, '**/api/addresses/*');
    await button(page, 'Remove the address').click();
    await expect(button(page, 'Change the address')).toHaveCount(0); // at once
    letGo();
    await expect(button(page, 'Save the address')).toBeVisible();
    await expect(page.getByText('Lives Lane')).toHaveCount(0);
    await page.reload();
    await expect(button(page, 'Save the address')).toBeVisible();
  });

  test('stays text wherever it is shown, even if it looks like a page', async ({ page }) => {
    const street = '<img src=x onerror=alert(1)>';
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the address').click();
    await save(page, { ...home, Street: street, City: '<b>Purrville</b>' });
    await expect(button(page, 'Change the address')).toBeVisible();
    const id = await order(page);
    await putIntoCart(page, 'MU-301');
    for (const path of ['/personal.html', '/checkout.html', `/orders.html?id=${id}`]) {
      await page.goto(path);
      await expect(main(page)).toContainText(street);
      await expect(main(page)).toContainText('<b>Purrville</b>');
    }
  });

  test('gives the focus to its heading when a button goes away', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    const heading = page.getByRole('heading', { level: 2, name: 'Address' });
    for (const name of [
      'Change the address',
      'Cancel',
      'Change the address',
      'Save the address',
      'Remove the address',
    ]) {
      if (name === 'Save the address')
        for (const [label, text] of Object.entries(home)) await page.getByLabel(label).fill(text);
      expect(await pressWhileReading(button(page, name))).toBe(true); // or a screen reader says no heading
      await expectToGoOnAt(heading);
    }
  });
});

test.describe('the test card', () => {
  const accepted = 'Test card ending in 4242, accepted';
  const refused = 'Test card ending in 0002, refused';

  async function use(page: Page, card: string) {
    await page.getByRole('radio', { name: card }).check();
    await button(page, 'Use this card').click();
  }

  test('is kept once it is chosen', async ({ page }) => {
    await customer(page);
    await page.goto('/personal.html');
    const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/card'));
    await button(page, 'Use this card').click(); // without a choice nothing is sent
    await use(page, accepted);
    // The API gets a whole card, although none is charged.
    expect((await sent).postDataJSON()).toEqual({ longNum: '4242424242424242', expires: '12/40', ccv: '123' });
    await expect(page.getByText(/^Card ending in 4242/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/^Card ending in 4242/)).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
  });

  test('can be changed and removed', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the card').click();
    await use(page, refused);
    await expect(page.getByText(/^Card ending in 0002/)).toBeVisible();
    await button(page, 'Remove the card').click();
    await expect(page.getByRole('radio')).toHaveCount(2);
    await page.reload();
    await expect(page.getByRole('radio')).toHaveCount(2);
  });

  test('gives the focus to its heading when a button goes away', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    for (const name of ['Change the card', 'Use this card', 'Remove the card']) {
      if (name === 'Use this card') await page.getByRole('radio', { name: accepted }).check();
      expect(await pressWhileReading(button(page, name))).toBe(true); // or a screen reader says no heading
      await expectToGoOnAt(page.getByRole('heading', { level: 2, name: 'Card' }));
    }
  });

  test('waits after "Cancel" until the page knows what was just saved', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await button(page, 'Change the card').click();
    const { promise, resolve } = Promise.withResolvers<void>();
    const waits = [promise]; // Only the first answer waits. The next one would be faster.
    await page.route('**/api/card', async (route) => {
      const response = await route.fetch();
      if (route.request().method() === 'GET') await waits.pop();
      await route.fulfill({ response });
    });
    const asked = page.waitForRequest((r) => r.method() === 'GET' && r.url().endsWith('/api/card'));
    await use(page, refused);
    await asked;
    await button(page, 'Cancel').click();
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200))); // time to ask too early
    await expect(button(page, 'Change the card')).toHaveCount(0);
    resolve();
    await expect(main(page)).toContainText('Card ending in 0002');
  });

  test('leaves the focus with somebody who has gone on, even if the answer comes late', async ({ page }) => {
    await customer(page);
    const letGo = await holdBack(page, '**/api/card', 'POST');
    await page.goto('/personal.html');
    await page.getByRole('radio', { name: accepted }).check();
    await button(page, 'Use this card').press('Enter');
    await page.getByLabel('Street').fill('Lives Lane');
    letGo();
    await expect(button(page, 'Change the card')).toBeVisible();
    await expect(page.getByLabel('Street')).toBeFocused();
  });
});

test.describe('the orders', () => {
  const year = String(new Date().getFullYear()); // of a date that can be written in many ways

  test('are none at first', async ({ page }) => {
    await customer(page);
    await page.goto('/orders.html');
    await expect(page.getByText('You have not ordered anything yet.')).toBeVisible();
    await expect(main(page).locator('img')).toHaveAttribute('src', '/bag.svg');
    await expect(link(page, 'See the catalog')).toHaveAttribute('href', '/catalog.html');
  });

  test('are listed with their state, number of items and total', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page, 'MU-301', 3);
    await page.goto('/orders.html');
    await expect(h1(page, 'Your orders')).toBeVisible();
    await expectText(page, 'Being packed, 3 items', '$33.19', year);
    await link(page, `Order ${id}`).click();
    await expect(h1(page, `Order ${id}`)).toBeVisible();
  });

  test('are listed from the newest to the oldest', async ({ page }) => {
    await customer(page, 'address and card');
    const [first, second] = [await order(page), await order(page, 'MU-312')];
    await page.goto('/orders.html');
    await expect(main(page).getByRole('link', { name: /^Order / })).toContainText([second, first]);
  });

  test('show everything about one of them', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-312');
    const id = await order(page, 'MU-301', 2);
    await page.goto(`/orders.html?id=${id}`);
    await expect(h1(page, `Order ${id}`)).toBeVisible();
    await expect(page).toHaveTitle(`Order ${id} - MuShop`);
    await expectText(
      page,
      /2 x Morning Purr Brush\s*\$18\.80/,
      /1 x Patient Steel Comb\s*\$7\.70/,
      '$26.50', // the products
      '$4.99', // the shipping
      '$31.49',
      'Lives Lane',
      'Card ending in 4242',
      year,
    );
    await link(page, 'All your orders').click();
    await expect(h1(page, 'Your orders')).toBeVisible();
  });

  test('show the total that the shop has counted', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page);
    await page.route(`**/api/orders/${id}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), total: 9.4 } });
    });
    await page.goto(`/orders.html?id=${id}`);
    await expect(main(page)).toContainText('Total $9.40'); // nothing for the shipping this time
  });

  test('show the numbers of the products while the catalog is away', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page);
    await away(page, /^\/api\/catalogue/);
    await page.goto(`/orders.html?id=${id}`);
    await expectText(page, 'We are packing it.', 'MU-301', '$14.39', 'Lives Lane');
  });

  test('do not wait for the catalog', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page);
    const letGo = await holdBack(page, '**/api/catalogue?*');
    await page.goto(`/orders.html?id=${id}`);
    await expectText(page, 'We are packing it.', 'Lives Lane', 'Card ending in 4242', '$14.39');
    letGo();
    await expectText(page, '1 x Morning Purr Brush');
  });

  // The API sends an order ten seconds after it was placed, and the page asks every five.
  test('go from "We are packing it." to "It is on its way." while one looks', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto(`/orders.html?id=${await order(page)}`);
    await expect(main(page)).toContainText('We are packing it.');
    await expect(spoken(page, 'It is on its way.')).toBeVisible({ timeout: 20_000 });
    await expect(main(page)).not.toContainText('We are packing it.');
    await link(page, 'All your orders').click();
    await expectText(page, 'On its way');
  });

  test('are asked about six more times at most', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page);
    let asked = 0;
    await page.route(`**/api/orders/${id}`, async (route) => {
      asked++;
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), shipment: null } }); // it is never sent
    });
    await page.clock.install();
    await page.goto(`/orders.html?id=${id}`);
    await expect(main(page)).toContainText('We are packing it.');
    const before = asked;
    const later = async () => {
      await page.clock.runFor(5000);
      return asked - before;
    };
    await expect.poll(later, { intervals: [250], timeout: 15_000 }).toBe(6);
    for (let i = 0; i < 5; i++) await later();
    await link(page, 'All your orders').click();
    await expect(h1(page, 'Your orders')).toBeVisible();
    expect(asked - before).toBe(6);
  });

  test('are not asked about again once they are on their way', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page);
    let asked = 0;
    await page.route(`**/api/orders/${id}`, async (route) => {
      asked++;
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), shipment: {} } });
    });
    await page.clock.install();
    await page.goto(`/orders.html?id=${id}`);
    await expect(main(page)).toContainText('It is on its way.');
    const before = asked;
    await page.clock.runFor(20_000);
    await link(page, 'All your orders').click();
    await expect(h1(page, 'Your orders')).toBeVisible();
    expect(asked).toBe(before);
  });

  test.describe('in a browser that speaks German', () => {
    test.use({ locale: 'de-DE' });

    test('have dates and prices in the language of the shop', async ({ page }) => {
      await customer(page, 'address and card');
      const id = await order(page);
      for (const at of ['/orders.html', `/orders.html?id=${id}`]) {
        await page.goto(at);
        await expectText(page, '$14.39', /[A-Z][a-z]+ \d{1,2}, \d{4} at \d{1,2}:\d\d/);
      }
    });
  });

  test('can have numbers with dots and dashes', async ({ page }) => {
    await customer(page, 'address and card');
    const answer = await (await page.request.get(`/api/orders/${await order(page)}`)).json();
    await page.route('**/api/orders/2027.12-A_1', (route) => route.fulfill({ json: { ...answer, id: '2027.12-A_1' } }));
    await page.goto('/orders.html?id=2027.12-A_1');
    await expect(h1(page, 'Order 2027.12-A_1')).toBeVisible();
  });

  // Anybody can write a link, so the page repeats nothing from its address.
  for (const [id, heading, text] of [
    ['was refused. Call this number', 'Your orders', 'You have not ordered anything yet.'],
    ['was-refused.-Call-this-number', 'Your order', 'There is no such order.'],
  ] as const)
    test(`are not mixed up with what somebody wrote into an address: ${id}`, async ({ page }) => {
      await customer(page);
      await page.goto(`/orders.html?id=${encodeURIComponent(id)}`);
      await expect(main(page)).toContainText(text);
      await expect(h1(page, heading)).toBeVisible();
      await expect(page).toHaveTitle(`${heading} - MuShop`);
      await expect(page.getByText('refused')).toHaveCount(0);
    });

  test('of other customers are not shown', async ({ page }) => {
    await customer(page, 'address and card');
    const id = await order(page);
    await customer(page); // somebody else
    await page.goto(`/orders.html?id=${id}`);
    await expect(main(page)).toContainText('There is no such order.');
    await expect(main(page)).not.toContainText('Purrville');
    await main(page).getByRole('link', { name: 'All your orders' }).click();
    await expect(page.getByText('You have not ordered anything yet.')).toBeVisible();
  });
});

// The API of the older shops answers a little differently, and the pages work with both.
test.describe('in an older shop', () => {
  test('the answer to a wrong password can be without words', async ({ page }) => {
    await page.route('**/api/login', (route) => route.fulfill({ status: 401 }));
    await page.goto('/auth.html');
    await signIn(page);
    await expect(spoken(page, 'This user name and password do not match.')).toBeVisible();
  });

  test('an order can have "orderId" in place of "id"', async ({ page }) => {
    await customer(page, 'address and card');
    const number = await order(page);
    const older = ({ id, ...rest }: { id: string }) => ({ orderId: id, ...rest });
    await page.route(/\/api\/orders(\/[^/]+)?$/, async (route) => {
      const response = await route.fetch();
      const answer = await response.json();
      await route.fulfill({ response, json: Array.isArray(answer) ? answer.map(older) : older(answer) });
    });
    await page.goto('/orders.html');
    await link(page, `Order ${number}`).click();
    await expect(h1(page, `Order ${number}`)).toBeVisible();
    await expect(main(page)).toContainText('Morning Purr Brush');
  });

  test('the answer about an order that does not exist can be empty', async ({ page }) => {
    await customer(page);
    await page.route('**/api/orders/ABCDE-FGHIJ', (route) => route.fulfill({ body: '' }));
    await page.goto('/orders.html?id=ABCDE-FGHIJ');
    await expect(main(page)).toContainText('There is no such order.');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });

  test('the cart is still full after an order, and the pages empty it', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.route('**/api/orders', async (route) => {
      const response = await route.fetch();
      await putIntoCart(page, 'MU-301'); // as if it had stayed there
      await route.fulfill({ response });
    });
    await page.goto('/checkout.html');
    const letGo = await holdBack(page, '**/api/cart', 'DELETE');
    const asked = page.waitForRequest((r) => r.method() === 'DELETE');
    await button(page, 'Place the order').click();
    await asked;
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200))); // time to leave too early
    await expect(page).toHaveURL('/checkout.html');
    letGo();
    await expect(page.getByRole('heading', { level: 1, name: /^Order / })).toBeVisible();
    await expect(link(page, 'Cart, empty')).toBeVisible();
  });
});

test.describe('signing out', () => {
  // Or somebody would believe that they are signed out, and the browser would still know them.
  test('is finished before a link leads to another page', async ({ page }) => {
    await customer(page);
    const letGo = await holdBack(page, '**/api/logout');
    await page.goto('/personal.html');
    await button(page, 'Sign out').click();
    await page.getByRole('contentinfo').getByRole('link', { name: 'Delivery' }).click();
    await expect(spoken(page, 'One moment ...')).toBeVisible();
    letGo();
    await expect(h1(page, 'Delivery')).toBeVisible();
    await expect(link(page, 'Sign in')).toBeVisible();
    expect((await page.request.get('/api/profile')).status()).toBe(401);
  });

  test('goes on when somebody loads the page again in that moment', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'There a call that a test holds back ends with its page.');
    await customer(page);
    await page.goto('/personal.html');
    await expect(link(page, 'Tom, your account')).toBeVisible();
    const letGo = await holdBack(page, '**/api/logout');
    const asked = page.waitForRequest('**/api/logout');
    await button(page, 'Sign out').click();
    await asked;
    await page.reload();
    letGo();
    await expect.poll(async () => (await page.request.get('/api/profile')).status()).toBe(401);
  });

  test('leads to the front page, without the name and with an empty cart', async ({ page }) => {
    await customer(page);
    await putIntoCart(page, 'MU-301');
    await page.goto('/personal.html');
    await expect(link(page, 'Cart, 1 item')).toBeVisible();
    await expect(page.getByText('This also empties your cart.')).toBeVisible();
    let asked = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/api/profile')) asked++;
    });
    await button(page, 'Sign out').click();
    await expect(page).toHaveURL('/');
    await expect(link(page, 'Sign in')).toBeVisible();
    await expect(link(page, 'Tom, your account')).toHaveCount(0);
    await expect(link(page, 'Cart, empty')).toBeVisible();
    expect(asked).toBe(0); // the browser knows that nobody is signed in
  });

  test('is noticed in the other tabs', async ({ page }) => {
    await customer(page, 'address and card');
    const other = await page.context().newPage();
    await other.goto('/personal.html');
    await expect(main(other)).toContainText('Purrville');
    await page.goto('/personal.html');
    await button(page, 'Sign out').click();
    await expect(h1(other, 'Sign in')).toBeVisible();
    await expect(other.getByText(/Tabby|Purrville/)).toHaveCount(0);
  });

  test('leaves nothing for somebody who goes back', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await expect(main(page)).toContainText('Purrville');
    await button(page, 'Sign out').click();
    await expect(page).toHaveURL('/');
    await page.goBack();
    await expect(h1(page, 'Sign in')).toBeVisible();
    await expect(page.getByText(/Tabby|Purrville/)).toHaveCount(0);
  });

  test('is noticed at once by a page that the browser had kept', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/personal.html');
    await expect(main(page)).toContainText('Purrville');
    await signOutElsewhere(page);
    await putIntoCart(page, 'MU-301');
    const letGo = await holdBack(page, '**/api/profile');
    // These browsers keep no pages while they are tested, so the event has to do.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(page.getByText(/Tabby|Purrville/)).toHaveCount(0);
    await expect(link(page, 'Tom, your account')).toHaveCount(0);
    await expect(link(page, 'Cart, 1 item')).toBeVisible();
    letGo();
    await expect(h1(page, 'Sign in')).toBeVisible();
  });
});
