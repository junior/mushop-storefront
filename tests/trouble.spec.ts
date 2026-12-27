// What a customer sees when something does not work.
import type { Locator, Page, Route } from '@playwright/test';
import {
  away,
  customer,
  expect,
  expectToGoOnAt,
  holdBack,
  pressWhileReading,
  putIntoCart,
  spoken,
  test,
} from './shop.ts';

/** What the API says when one of its parts is away. */
const words = {
  catalogue: 'The catalogue does not answer. Try again in a moment.',
  cart: 'The cart does not answer. Try again in a moment.',
  customer: 'The customer desk does not answer. Try again in a moment.',
  order: 'The order desk does not answer. Try again in a moment.',
};
/** What the pages say when there is no answer, or none with a message. */
const silence = 'The shop does not answer at the moment.';

const link = (name: string) => (page: Page) => page.getByRole('link', { name });
const button = (name: string) => (page: Page) => page.getByRole('button', { name, exact: true });
const text = (some: string) => (page: Page) => page.getByText(some);
const add = (page: Page) => page.getByRole('button', { name: /^Add to cart(: Morning Purr Brush)?$/ });
const header = (page: Page, name: string | RegExp) => page.getByRole('banner').getByRole('link', { name });

/**
 * The page says what is wrong, and "Try again" shows what was missing as soon as the shop answers again.
 * The button is gone then, so the heading has the focus.
 */
async function expectToComeBack(page: Page, problem: string, missing: Locator) {
  await expect(spoken(page, problem).first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.unrouteAll();
  expect(await pressWhileReading(button('Try again')(page).first())).toBe(true);
  await expect(missing).toBeVisible();
  await expect(page.getByText(problem)).toHaveCount(0);
  await expectToGoOnAt(page.getByRole('heading', { level: 1 }));
}

const fromTheCatalogue: Record<string, (page: Page) => Locator> = {
  '/': link('See all 30 products'),
  '/catalog.html': link('See all 30 products'),
  '/category.html?category=Food': link('Harbor Salmon Kibble'),
  '/category.html?search=brush': link('Morning Purr Brush'),
  '/subcategory.html?category=Dry%20Food': link('Harbor Salmon Kibble'),
  '/product.html?id=MU-301': add,
  '/cart.html': button('Remove Morning Purr Brush'),
  '/reviews.html': (page) => page.getByLabel('Product').filter({ hasText: 'Morning Purr Brush' }),
};
for (const [at, missing] of Object.entries(fromTheCatalogue))
  test(`${at} says that the catalog is away, and "Try again" works when it is back`, async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await away(page, /^\/api\/(catalogue|cart)/, words.catalogue); // the API needs it to read a cart, too
    await page.goto(at);
    await expectToComeBack(page, words.catalogue, missing(page));
  });

test('the frame and the texts are there without the catalog', async ({ page }) => {
  await away(page, /^\/api\/catalogue/, words.catalogue);
  await page.goto('/');
  await expect(text(words.catalogue)(page).first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Things your cat will pretend not to like');
  await expect(button('Subscribe')(page)).toBeVisible();
  await expect(header(page, 'Cart, empty')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('This is a demo shop.');
});

test('the cart page says that the cart is away, and "Try again" works when it is back', async ({ page }) => {
  await putIntoCart(page, 'MU-301');
  await away(page, '/cart', words.cart);
  await page.goto('/cart.html');
  await expect(text(words.cart)(page)).toBeVisible();
  await expect(header(page, /^Cart/)).toHaveAccessibleName('Cart'); // not "Cart, empty"
  await expectToComeBack(page, words.cart, button('Remove Morning Purr Brush')(page));
});

test('"Try again" also asks again for what has not answered yet', async ({ page }) => {
  await putIntoCart(page, 'MU-301');
  await away(page, '/cart', words.cart);
  await page.route('**/api/catalogue?*', () => {}); // never answers
  await page.goto('/cart.html');
  await expect(text(words.cart)(page)).toBeVisible();
  const asked = page.waitForRequest('**/api/catalogue?*');
  await button('Try again')(page).click();
  await asked;
});

test('"Try again" takes the problem away at once, and an older answer does not come back', async ({ page }) => {
  const [older, newer] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let again = false;
  /** Before "Try again" the answers are bad, and the one about the products is also late. */
  await page.route(/\/api\/(cart$|catalogue\?)/, async (route) => {
    const cart = route.request().url().endsWith('/cart');
    if (again) {
      await newer.promise;
      return route.continue();
    }
    if (!cart) await older.promise;
    await route.fulfill({ status: 503, json: { message: cart ? words.cart : words.catalogue } });
  });
  await putIntoCart(page, 'MU-301');
  await page.goto('/cart.html');
  await expect(text(words.cart)(page)).toBeVisible();
  again = true;
  await button('Try again')(page).click();
  await expect(page.getByRole('main')).toContainText('One moment ...');
  await expect(text(words.cart)(page)).toHaveCount(0);
  const late = page.waitForResponse('**/api/catalogue?*');
  older.resolve();
  await (await late).finished();
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
  await expect(page.getByRole('main')).toContainText('One moment ...');
  await expect(button('Try again')(page)).toHaveCount(0);
  await expect(page.getByRole('main').locator('[aria-live=assertive]')).toHaveCount(0); // it interrupts nobody
  newer.resolve();
  await expect(button('Remove Morning Purr Brush')(page)).toBeVisible();
});

test('"Try again" also brings back the name and the number in the header', async ({ page }) => {
  await customer(page);
  await putIntoCart(page, 'MU-301');
  await page.goto('/personal.html');
  await expect(header(page, 'Tom, your account')).toBeVisible();
  await away(page, /^\/api\//);
  await page.goto('/catalog.html');
  await expectToComeBack(page, words.catalogue, link('See all 30 products')(page));
  await expect(header(page, 'Tom, your account')).toBeVisible();
  await expect(header(page, 'Cart, 1 item')).toBeVisible();
});

test('"Try again" also brings back the helper and the sample customer', async ({ page }) => {
  await away(page, /^\/api\//);
  await page.goto('/auth.html');
  await expectToComeBack(page, words.catalogue, button('Use the sample customer')(page));
  await expect(button('Ask the helper')(page)).toBeVisible();
});

for (const [path, problem] of [
  ['/cart', words.cart],
  ['/catalogue', words.catalogue],
] as const)
  test(`the checkout says that ${path} is away, and "Try again" works when it is back`, async ({ page }) => {
    await customer(page);
    await putIntoCart(page, 'MU-301');
    await away(page, path, problem);
    await page.goto('/checkout.html');
    await expectToComeBack(page, problem, text('1 x Morning Purr Brush')(page));
  });

test('"Add to cart" says that it did not work while the cart is away', async ({ page }) => {
  await page.goto('/product.html?id=MU-301');
  await expect(add(page)).toBeVisible();
  await away(page, '/cart', words.cart);
  await add(page).click();
  await expect(text(words.cart)(page).first()).toBeVisible();
  await expect(text('Morning Purr Brush is in your cart.')(page)).toHaveCount(0);
  await expect(header(page, /^Cart.*\d/)).toHaveCount(0);
});

test('the cart shows what the shop has if a change does not work', async ({ page }) => {
  await putIntoCart(page, 'MU-301', 2);
  await page.goto('/cart.html');
  await away(page, '/cart/update', words.cart);
  await button('One more: Morning Purr Brush')(page).click();
  await expect(text(words.cart)(page)).toBeVisible();
  await expect(page.getByLabel('Quantity: Morning Purr Brush')).toHaveValue('2');
  await page.unrouteAll();
  await button('One more: Morning Purr Brush')(page).click();
  await expect(text(words.cart)(page)).toHaveCount(0); // it stays until the next try
});

/** Holds back what is put into the cart until a test lets it go. The first one does not work then. */
async function failFirst(page: Page) {
  const { promise, resolve } = Promise.withResolvers<void>();
  let calls = 0;
  await page.route('**/api/cart', async (route) => {
    if (route.request().method() === 'POST') {
      const first = !calls++;
      await promise;
      if (first) return route.fulfill({ status: 503, json: { message: words.cart } });
    }
    await route.continue();
  });
  return resolve;
}

test('what did not work can still be read when the next thing works', async ({ page }) => {
  const go = await failFirst(page);
  await page.goto('/subcategory.html?category=Brushes');
  await button('Add to cart: Morning Purr Brush')(page).click();
  await button('Add to cart: Long Coat Slicker')(page).click();
  go();
  await expect(header(page, 'Cart, 1 item')).toBeVisible();
  await expect(text(words.cart)(page)).toBeVisible();
  await expect(text('is in your cart')(page)).toHaveCount(0);
});

test('what did not work can still be read when somebody goes on while the rest is on its way', async ({ page }) => {
  const [first, others] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let calls = 0;
  await page.route('**/api/cart', async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    if (calls++) {
      await others.promise;
      return route.continue();
    }
    await first.promise;
    await route.fulfill({ status: 503, json: { message: words.cart } });
  });
  await page.goto('/subcategory.html?category=Brushes');
  await button('Add to cart: Morning Purr Brush')(page).click();
  await button('Add to cart: Long Coat Slicker')(page).click();
  first.resolve();
  await expect(text(words.cart)(page)).toBeVisible();
  await button('Add to cart: Long Coat Slicker')(page).click();
  await expect(header(page, 'Cart, 3 items')).toBeVisible(); // the page counts the click at once
  await expect(text(words.cart)(page)).toBeVisible();
  others.resolve();
  await expect(header(page, 'Cart, 2 items')).toBeVisible();
  await expect(text(words.cart)(page)).toBeVisible();
});

test('what did not work can still be read when a form works right after it', async ({ page }) => {
  const go = await failFirst(page);
  await page.goto('/');
  const letGo = await holdBack(page, '**/api/newsletter');
  await page.getByLabel('Your e-mail address').fill('tom@example.com');
  await button('Add to cart: Morning Purr Brush')(page).click();
  await button('Subscribe')(page).click();
  go();
  await expect(text(words.cart)(page)).toBeVisible();
  await page.evaluate(() => new Promise((done) => setTimeout(done, 600))); // now the form would say "One moment ..."
  await expect(text(words.cart)(page)).toBeVisible();
  letGo();
  await expect(text('Thank you.')(page)).toBeVisible();
  await expect(text(words.cart)(page)).toBeVisible();
});

test('what did not work goes away when somebody sends a form after it', async ({ page }) => {
  const go = await failFirst(page);
  await page.goto('/');
  await button('Add to cart: Morning Purr Brush')(page).click();
  go();
  await expect(text(words.cart)(page)).toBeVisible();
  await page.getByLabel('Your e-mail address').fill('tom..tabby@example.com');
  await button('Subscribe')(page).click();
  await expect(text('This is not an e-mail address.')(page)).toBeVisible();
  await expect(text(words.cart)(page)).toHaveCount(0);
});

test('the page stays if something did not get into the cart, and the next click leads on', async ({ page }) => {
  const go = await failFirst(page);
  await page.goto('/product.html?id=MU-301');
  await add(page).click();
  await header(page, 'About').click();
  go();
  await expect(text(words.cart)(page)).toBeVisible();
  await expect(header(page, 'Cart, empty')).toBeVisible();
  await expect(page).toHaveURL('/product.html?id=MU-301');
  await header(page, 'About').click();
  await expect(page).toHaveURL('/about.html');
});

test('the page stays only once, even if more does not work after the click', async ({ page }) => {
  const [first, second] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let calls = 0;
  await page.route('**/api/cart', async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    await (calls++ ? second : first).promise;
    await route.fulfill({ status: 503, json: { message: words.cart } });
  });
  await page.goto('/subcategory.html?category=Brushes');
  await button('Add to cart: Morning Purr Brush')(page).click();
  await button('Add to cart: Long Coat Slicker')(page).click();
  first.resolve();
  await expect(text(words.cart)(page)).toBeVisible();
  await header(page, 'About').click();
  await expect(text(words.cart)(page)).toBeVisible(); // and not "One moment ..."
  second.resolve();
  await expect(page).toHaveURL('/about.html');
  expect(calls).toBe(2);
});

// Firefox and Safari end the calls of a page as soon as somebody leaves it.
test('nobody hears about calls that end because of a click on a link', async ({ page }) => {
  await page.route('**/api/catalogue?*', () => {}); // never answers
  await page.route('**/about.html', async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.continue();
  });
  await page.goto('/category.html');
  await page.evaluate(() => {
    const look = () => document.querySelector('.problem, .news p') && sessionStorage.setItem('alert', 'yes');
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
  });
  await header(page, 'About').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How the shop is built');
  expect(await page.evaluate(() => sessionStorage.getItem('alert'))).toBeNull();
});

test('what did not work is not forgotten after a while', async ({ page }) => {
  await page.clock.install();
  await page.goto('/product.html?id=MU-301');
  await expect(add(page)).toBeVisible();
  await away(page, '/cart', words.cart);
  await add(page).click();
  await expect(text(words.cart)(page)).toBeVisible();
  await page.clock.runFor(60_000);
  await expect(text(words.cart)(page)).toBeVisible();
});

test('the address of a customer is still there if it cannot be removed', async ({ page }) => {
  await customer(page, 'address and card');
  await page.goto('/personal.html');
  await away(page, /^\/api\/addresses/, words.customer);
  await button('Remove the address')(page).click();
  await expect(text(words.customer)(page)).toBeVisible();
  await expect(text('Lives Lane')(page)).toBeVisible();
  await page.unrouteAll();
  await button('Remove the address')(page).click();
  await expect(text(words.customer)(page)).toHaveCount(0);
});

for (const [at, missing] of Object.entries({
  '/checkout.html': 'Your cart is empty.',
  '/personal.html': 'tom@example.com',
  '/orders.html': 'You have not ordered anything yet.',
  '/auth.html': 'Hello Tom Tabby.',
}))
  test(`${at} says that the customer desk is away, and sends nobody to the sign-in`, async ({ page }) => {
    await customer(page);
    await away(page, '/profile', words.customer);
    await page.goto(at);
    await expect(text(words.customer)(page)).toBeVisible();
    await expect(header(page, 'Sign in')).toHaveCount(0); // maybe they are signed in
    await expectToComeBack(page, words.customer, text(missing)(page));
    await expect(page).toHaveURL(at);
  });

for (const name of ['Address', 'Card'])
  test(`the part "${name}" says that it is away, and "Try again" works when it is back`, async ({ page }) => {
    await customer(page);
    await away(page, `/${name.toLowerCase()}`, words.customer);
    await page.goto('/personal.html');
    await expect(text(words.customer)(page)).toBeVisible();
    await page.unrouteAll();
    expect(await pressWhileReading(button('Try again')(page))).toBe(true);
    await expect(page.getByRole('button', { name: /^(Save the address|Use this card)$/ })).toHaveCount(2);
    await expectToGoOnAt(page.getByRole('heading', { name }));
  });

for (const [why, stop, problem] of [
  ['the customer desk is away', (page: Page) => away(page, '/login', words.customer), words.customer],
  ['the network is gone', (page: Page) => page.route('**/api/login', (route) => route.abort()), silence],
] as const)
  test(`signing in does not blame the password when ${why}`, async ({ page }) => {
    await stop(page);
    await page.goto('/auth.html');
    const form = page.getByRole('form', { name: 'Sign in' });
    await form.getByLabel('User name').fill('coolcat');
    await form.getByLabel('Password').fill('coolcat');
    await form.getByRole('button', { name: 'Sign in' }).click();
    await expect(text(problem)(page).first()).toBeVisible();
    await expect(text('do not match')(page)).toHaveCount(0);
  });

test('the list of orders says that the order desk is away, and "Try again" works when it is back', async ({ page }) => {
  await customer(page);
  await away(page, '/orders', words.order);
  await page.goto('/orders.html');
  await expectToComeBack(page, words.order, text('You have not ordered anything yet.')(page));
});

test('an order says that the order desk is away, and "Try again" works when it is back', async ({ page }) => {
  await customer(page, 'address and card');
  await putIntoCart(page, 'MU-301');
  const { id } = await (await page.request.post('/api/orders')).json();
  await away(page, `/orders/${id}`, words.order);
  await page.goto(`/orders.html?id=${id}`);
  await expectToComeBack(page, words.order, text('Card ending in 4242')(page));
});

test('the shop works at an address with a name and a password in it', async ({ page, baseURL }) => {
  const address = new URL('/product.html?id=MU-301', baseURL);
  address.username = 'somebody';
  address.password = 'secret';
  await page.goto(address.href);
  await add(page).click();
  await expect(header(page, 'Cart, 1 item')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Version');
});

test('only the version is missing when the pages have no settings', async ({ page }) => {
  await page.route('**/config.json', (route) => route.fulfill({ status: 503 }));
  const answer = page.waitForResponse('**/config.json');
  await page.goto('/');
  await answer;
  await expect(link('See all 30 products')(page)).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('This is a demo shop.');
  await expect(page.getByRole('contentinfo')).not.toContainText('Version');
});

const withoutWords: Record<string, (route: Route) => Promise<void>> = {
  'the network is gone': (route) => route.abort(),
  'a page comes instead of an answer': (route) =>
    route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>502 Bad Gateway</h1>' }),
  'a page comes, and says that all is well': (route) => route.fulfill({ contentType: 'text/html', body: '<p>Hello' }),
  'the answer has no message': (route) => route.fulfill({ status: 500, json: {} }),
};
for (const [why, fail] of Object.entries(withoutWords))
  for (const [at, missing] of Object.entries({
    '/category.html?category=Food': link('Harbor Salmon Kibble'),
    '/product.html?id=MU-301': add,
    '/cart.html': button('Remove Morning Purr Brush'),
    '/personal.html': text('tom@example.com'),
  }))
    test(`${at} has words of its own when ${why}`, async ({ page }) => {
      if (at === '/personal.html') await customer(page);
      await putIntoCart(page, 'MU-301');
      await page.route('**/api/**', fail);
      await page.goto(at);
      await expectToComeBack(page, silence, missing(page));
    });

test('nobody waits longer than 20 seconds', async ({ page }) => {
  await page.clock.install();
  await page.route('**/api/catalogue?*', () => {}); // never answers
  const asked = page.waitForRequest('**/api/catalogue?*');
  await page.goto('/category.html');
  await asked;
  await page.clock.fastForward('00:20');
  await expectToComeBack(page, silence, page.getByText('30 products', { exact: true }));
});

test('the newsletter repeats what the API has against an address', async ({ page }) => {
  await page.goto('/');
  const subscribe = async (address: string) => {
    await page.getByLabel('Your e-mail address').fill(address);
    await button('Subscribe')(page).click();
  };
  await subscribe('tom@example.com');
  await expect(text('Thank you.')(page)).toBeVisible();
  await subscribe('tom..tabby@example.com'); // browsers let this through
  await expect(text('This is not an e-mail address.')(page)).toBeVisible();
  await expect(text('Thank you.')(page)).toHaveCount(0);
  await subscribe('tom@example.com');
  await expect(text('This is not an e-mail address.')(page)).toHaveCount(0);
});

test.describe('an order that does not work', () => {
  const place = button('Place the order');

  test.beforeEach(async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
  });

  test('because of the card says so above the button, and another card works', async ({ page }) => {
    const card = { longNum: '4000000000000002', expires: '12/40', ccv: '123' };
    await page.request.post('/api/card', { data: card });
    await page.goto('/checkout.html');
    await place(page).click();
    const refusal = text('This card was refused.')(page);
    await expect(refusal).toBeVisible();
    expect(await top(refusal)).toBeLessThan(await top(place(page)));
    await expect(header(page, 'Cart, 1 item')).toBeVisible();

    await button('Change the card')(page).click();
    await page.getByRole('radio', { name: 'Test card ending in 4242, accepted' }).press('Space');
    await button('Use this card')(page).click();
    await expect(button('Change the card')(page)).toBeVisible();
    await expect(refusal).toHaveCount(0); // that was the other card
    await place(page).click();
    await expect(page).toHaveURL(/\/orders\.html\?id=/);
  });

  test('because of the card says so even if somebody is just changing the card', async ({ page }) => {
    const refusal = 'This card was refused. Try another one.';
    await page.goto('/checkout.html');
    const { promise, resolve } = Promise.withResolvers<void>();
    await page.route('**/api/orders', async (route) => {
      await promise;
      await route.fulfill({ status: 402, json: { message: refusal } });
    });
    await place(page).click();
    await button('Change the card')(page).click();
    await expect(button('Use this card')(page)).toBeVisible();
    resolve();
    await expect(spoken(page, refusal)).toBeVisible();
    await expect(spoken(page, 'One moment ...')).toHaveCount(0);
  });

  test('because the cart is empty by now says so', async ({ page }) => {
    await page.goto('/checkout.html');
    await expect(place(page)).toBeEnabled();
    await page.route('**/api/cart', (route) => route.fulfill({ json: [] }));
    expect(await pressWhileReading(place(page))).toBe(true);
    await expect(text('Your cart is empty.')(page)).toBeVisible();
    await expectToGoOnAt(page.getByRole('heading', { level: 1 })); // the button is gone
    expect(await (await page.request.get('/api/orders')).json()).toEqual([]);
  });

  /** The API makes the order, but the page hears nothing of it, not even the cookie of the next cart. */
  async function loseTheAnswer(page: Page) {
    await page.goto('/checkout.html');
    await page.route(
      '**/api/orders',
      async (route) => {
        const cookies = await page.context().cookies();
        await route.fetch();
        await page.context().addCookies(cookies);
        await route.fulfill({ status: 504 });
      },
      { times: 1 },
    );
    await place(page).click();
    await expect(text(silence)(page)).toBeVisible();
  }

  test('because the answer got lost is found by the next try', async ({ page }) => {
    await loseTheAnswer(page);
    await place(page).click();
    await expect(page).toHaveURL(/\/orders\.html\?id=/);
    expect(await (await page.request.get('/api/orders')).json()).toHaveLength(1);
  });

  test('because the answer got lost is found even if the next try does not work either', async ({ page }) => {
    await loseTheAnswer(page);
    await away(page, '/orders', words.order);
    await place(page).click();
    await expect(text(words.order)(page).first()).toBeVisible();
    await page.unrouteAll();
    await place(page).click();
    await expect(page).toHaveURL(/\/orders\.html\?id=/);
    expect(await (await page.request.get('/api/orders')).json()).toHaveLength(1);
  });

  test('because the answer got lost does not lead to an order of something else', async ({ page }) => {
    await loseTheAnswer(page);
    await putIntoCart(page, 'MU-312'); // in another tab
    await place(page).click();
    await expect(text('Your cart has just changed.')(page)).toBeVisible();
    await expect(page.getByRole('main')).toContainText('1 x Patient Steel Comb');
    expect(await (await page.request.get('/api/orders')).json()).toHaveLength(1);
  });

  test('because the answer got lost can also be found on the empty page after a reload', async ({ page }) => {
    await loseTheAnswer(page);
    await page.reload();
    await expect(text('Your cart is empty.')(page)).toBeVisible();
    await link('Your orders')(page).click();
    await expect(page.getByRole('link', { name: /^Order \S+$/ })).toHaveCount(1);
  });

  test('because the order desk is away loses nothing', async ({ page }) => {
    await away(page, '/orders', words.order);
    await page.goto('/checkout.html');
    await place(page).click();
    await expect(text(words.order)(page).first()).toBeVisible();
    await expect(page).toHaveURL('/checkout.html');
    await expect(text('Lives Lane')(page)).toBeVisible();
    await expect(text('Card ending in 4242')(page)).toBeVisible();
    await expect(header(page, 'Cart, 1 item')).toBeVisible();
    await page.unrouteAll();
    await place(page).click();
    await expect(page).toHaveURL(/\/orders\.html\?id=/);
  });
});

test('the front page does not ask who somebody is who never signed in', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('/');
  await expect(link('See all 30 products')(page)).toBeVisible();
  await expect(header(page, 'Cart, empty')).toBeVisible();
  expect(asked).toContain('/api/cart');
  expect(asked).not.toContain('/api/profile');
});

test('the browser forgets a sign-in that has ended', async ({ page }) => {
  const mark = () => page.evaluate(() => localStorage.getItem('mushop-signed-in'));
  await customer(page);
  await page.goto('/auth.html');
  await expect.poll(mark).not.toBeNull();
  await page.context().clearCookies();
  await page.goto('/about.html');
  await expect.poll(mark).toBeNull();
  await expect(header(page, 'Sign in')).toBeVisible();
});

test('somebody whose sign-in has ended comes to the sign-in with the next change', async ({ page }) => {
  await customer(page, 'address and card');
  await page.goto('/personal.html');
  await expect(text('Lives Lane')(page)).toBeVisible();
  await page.context().clearCookies();
  await button('Remove the card')(page).click();
  await expect(page).toHaveURL('/auth.html?next=%2Fpersonal.html');
});

test('a page that breaks leads to the words about it, and does not stay empty', async ({ page, context }) => {
  context.removeAllListeners('weberror'); // here it is on purpose
  const reported = page.waitForEvent('pageerror');
  const broken = { id: 'MU-301', title: { not: 'a text' }, price: 1, qty: 1 };
  await page.route('**/api/catalogue?*', (route) => route.fulfill({ json: [broken] }));
  await page.goto('/category.html');
  await expect(page).toHaveURL('/error.html');
  await reported;
});

test('the page about an error stays, even if it breaks as well', async ({ page, context }) => {
  context.removeAllListeners('weberror'); // here it is on purpose
  await customer(page);
  await page.goto('/personal.html');
  await expect(header(page, 'Tom, your account')).toBeVisible();
  await page.route('**/api/profile', (route) => route.fulfill({ json: { firstName: { not: 'a text' } } }));
  let visits = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/error.html')) visits++;
  });
  await page.goto('/about.html');
  await expect(page).toHaveURL('/error.html');
  await page.evaluate(() => new Promise((done) => setTimeout(done, 500))).catch(() => {}); // time to start over
  expect(visits).toBe(1);
});

test('an answer that makes no sense is reported, and the page has words for it', async ({ page, context }) => {
  context.removeAllListeners('weberror'); // here it is on purpose
  const reported = page.waitForEvent('pageerror');
  await page.route('**/api/cart', (route) => route.fulfill({ json: [null] }));
  await page.goto('/cart.html');
  await expect(text('The shop does not answer at the moment.')(page)).toBeVisible();
  await reported;
});

const top = async (part: Locator) => (await part.boundingBox())?.y ?? Number.NaN;
