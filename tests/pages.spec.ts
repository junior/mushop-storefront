// Every address of the shop: what it says, the frame around it, and that everybody can use it.
import { existsSync, readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import {
  away,
  clickAgain,
  clickAndStay,
  customer,
  expect,
  expectNoBarrier,
  holdBack,
  putIntoCart,
  settings,
  spoken,
  test,
} from './shop.ts';

interface Address {
  at: string; // ORDER stands for the number of an order, here and in the heading
  h1: string;
  title?: string; // if it is not the heading and the shop
  status?: number[];
  customer?: 'new' | 'regular'; // both have something in the cart
  there?: (page: Page) => Locator; // what comes from the API
}

const link = (name: string | RegExp) => (page: Page) => page.getByRole('link', { name });
const button = (name: string) => (page: Page) => page.getByRole('button', { name, exact: true, disabled: false });
const heading = (name: string) => (page: Page) => page.getByRole('heading', { name, exact: true });
const text = (words: string) => (page: Page) => page.getByText(words, { exact: true });

const front = { h1: 'Things your cat will pretend not to like', title: 'MuShop', there: link('See all 30 products') };
const addresses: Address[] = [
  { at: '/', ...front },
  { at: '/index.html', ...front },
  { at: '/catalog.html', h1: 'Catalog', there: link('See all 30 products') },
  { at: '/category.html', h1: 'All products', there: text('30 products') },
  { at: '/category.html?category=Food', h1: 'Food', there: link('Harbor Salmon Kibble') },
  { at: '/category.html?search=brush', h1: 'Results for "brush"', there: link('Morning Purr Brush') },
  { at: '/category.html?search=zebra', h1: 'Results for "zebra"', there: text('Nothing here has these words.') },
  { at: '/subcategory.html?category=Dry%20Food', h1: 'Dry Food', there: text('2 products') },
  { at: '/product.html?id=MU-301', h1: 'Morning Purr Brush', there: heading('More like this') },
  { at: '/product.html?id=MU-999', h1: 'There is no such product', there: link('See the catalog') },
  { at: '/cart.html', h1: 'Your cart', there: text('Your cart is empty.') },
  { at: '/cart.html', h1: 'Your cart', customer: 'regular', there: heading('Total') },
  { at: '/checkout.html', h1: 'Checkout', customer: 'new', there: button('Save the address') },
  { at: '/checkout.html', h1: 'Checkout', customer: 'regular', there: button('Place the order') },
  { at: '/auth.html', h1: 'Sign in', there: button('Create the account') },
  { at: '/auth.html', h1: 'You are signed in', customer: 'regular', there: button('Sign out') },
  { at: '/personal.html', h1: 'Your account', customer: 'regular', there: button('Change the card') },
  { at: '/orders.html', h1: 'Your orders', customer: 'new', there: text('You have not ordered anything yet.') },
  { at: '/orders.html', h1: 'Your orders', customer: 'regular', there: link(/^Order /) },
  { at: '/orders.html?id=ORDER', h1: 'Order ORDER', customer: 'regular', there: link('All your orders') },
  {
    at: '/reviews.html',
    h1: 'Write a review',
    there: (page) => page.getByLabel('Product').filter({ hasText: 'Morning Purr Brush' }),
  },
  { at: '/about.html', h1: 'How the shop is built' },
  { at: '/contacts.html', h1: 'Contact' },
  { at: '/delivery.html', h1: 'Delivery' },
  { at: '/faq.html', h1: 'Questions and answers' },
  { at: '/error.html', h1: 'Something went wrong' },
  { at: '/50x.html', h1: 'Something went wrong' },
  { at: '/404.html', h1: 'This page is hiding', status: [200, 404] },
  { at: '/nowhere.html', h1: 'This page is hiding', status: [404] },
  { at: '/a/b/c.html', h1: 'This page is hiding', status: [404] },
];
/** What the API refuses in a healthy shop, too: a customer, an address or a card that nobody has, a wrong product. */
const refused = /\/api\/(profile|address|card|catalogue\/MU-999)$/;

for (const address of addresses) {
  const name = address.customer ? `${address.at} for a ${address.customer} customer` : address.at;

  test(`${name} opens with its heading, its title and the frame`, async ({ page }) => {
    const broken: string[] = [];
    page.on('response', (r) => {
      const known = r.request().isNavigationRequest() || refused.test(r.url());
      if (r.status() >= 400 && !known) broken.push(`${r.status()} ${r.url()}`);
    });
    const { status, order } = await open(page, address);
    expect(address.status ?? [200]).toContain(status);
    const h1 = address.h1.replace('ORDER', order);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
    await expect(page).toHaveTitle(address.title ?? `${h1} - MuShop`);

    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'MuShop', exact: true })).toHaveAttribute('href', '/');
    await expect(header.getByRole('navigation', { name: 'Shop', exact: true })).toBeVisible();
    await expect(header.getByRole('search')).toBeVisible();
    await expect(header.getByRole('link', { name: /^Cart, (empty|\d+ items?)$/ })).toHaveAttribute(
      'href',
      '/cart.html',
    );
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('contentinfo').getByRole('navigation', { name: 'More', exact: true })).toBeVisible();
    await expect(page.locator('img:not([src])')).toHaveCount(0);
    expect(broken).toEqual([]);
  });

  test(`${name} fits into a window of 320 pixels`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, address);
    await expectToFit(page);
  });

  test(`${name} has no barrier, light or dark`, async ({ page }) => {
    await open(page, address);
    await expectNoBarrier(page);
  });
}

test('very long words fit into a window of 320 and of 768 pixels, too', async ({ page }) => {
  const word = 'Whiskers'.repeat(5);
  const longer = (product: object) => ({ ...product, title: word, brand: word, category: [word] });
  await page.route(/\/api\/catalogue(\?|\/MU)/, async (route) => {
    const response = await route.fetch();
    const answer = await response.json();
    await route.fulfill({ response, json: Array.isArray(answer) ? answer.map(longer) : longer(answer) });
  });
  await page.route('**/api/profile', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), firstName: word, username: word } });
  });
  await page.setViewportSize({ width: 320, height: 640 });
  const there = button('Change the card'); // From then on every page asks for the customer's name.
  const { order } = await open(page, { at: '/personal.html', h1: '', customer: 'regular', there });
  for (const [at, there] of [
    ['/', link('See all 30 products')],
    ['/catalog.html', link('See all 30 products')],
    ['/category.html', text('30 products')],
    ['/product.html?id=MU-301', heading('More like this')],
    ['/cart.html', heading('Total')],
    ['/checkout.html', button('Place the order')],
    ['/orders.html?id=ORDER', link('All your orders')],
    ['/personal.html', button('Change the card')],
  ] as const) {
    await page.goto(at.replace('ORDER', order));
    await expect(there(page)).toBeVisible();
    await expect(page.getByRole('link', { name: `${word}, your account` })).toBeVisible();
    await expectToFit(page);
    await page.setViewportSize({ width: 768, height: 640 }); // with four products in a row
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
    await page.setViewportSize({ width: 320, height: 640 });
  }
});

test('the filter is folded away in a window of 320 pixels, and fits into it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/category.html');
  await expect(text('30 products')(page)).toBeVisible();
  await expect(page.getByLabel('Price from')).toBeHidden();
  const filter = page.getByRole('button', { name: 'Filter', expanded: false });
  await expect(filter).toHaveAttribute('aria-controls', 'filter');
  await filter.click();
  await expect(page.getByLabel('Price from')).toBeVisible();
  await expectToFit(page);
});

test('a message about the cart has no barrier, light or dark', async ({ page }) => {
  await page.goto('/product.html?id=MU-301');
  await page.getByRole('button', { name: /^Add to cart(: Morning Purr Brush)?$/ }).click();
  await page.getByRole('status').getByText('Morning Purr Brush is in your cart.').hover(); // so that it stays
  await expectNoBarrier(page);
});

test('in a small window the news does not cover what has the focus', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto('/category.html');
  await page.getByRole('button', { name: 'Add to cart: Harbor Salmon Kibble' }).press('Enter');
  const news = page.getByText('Harbor Salmon Kibble is in your cart.');
  await news.hover(); // so that it stays
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    const [over, under] = await news.evaluate((news) =>
      [news, document.activeElement ?? news].map((e) => e.getBoundingClientRect().toJSON()),
    );
    expect(under.top >= over.top && under.bottom <= over.bottom, `after ${i + 1} times Tab`).toBe(false);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('a page says that it needs it', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('noscript')).toBeInViewport();
    await expect(page.locator('#shop')).toBeHidden(); // it would say that something is still to come
  });
});

test('a page whose script does not come says what to do', async ({ page }) => {
  await page.route(/\/(app\.js|src\/main\.tsx)(\?|$)/, (route) => route.abort());
  await page.goto('/');
  await expect(page.getByText('If nothing comes, please load this page again.')).toBeInViewport();
});

test('what is below the content comes together with it, so that nothing jumps', async ({ page }) => {
  const letGo = await holdBack(page, '**/api/catalogue?*');
  await page.goto('/');
  await expect(text('One moment ...')(page)).toHaveCSS('opacity', '1'); // it comes a little later
  await expect(page.getByRole('contentinfo')).toBeHidden();
  await expect(button('Subscribe')(page)).toBeHidden();
  letGo();
  await expect(page.getByRole('contentinfo')).toBeVisible();
  await expect(button('Subscribe')(page)).toBeVisible();
});

test('what is below a product comes together with the products that are like it', async ({ page }) => {
  const letGo = await holdBack(page, '**/api/catalogue?*');
  await page.goto('/product.html?id=MU-301');
  await expect(button('Add to cart: Morning Purr Brush')(page)).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeHidden();
  letGo();
  await expect(heading('More like this')(page)).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('no link leads nowhere', async ({ page }) => {
  const found = new Set<string>();
  for (const { at, there = (page: Page) => page.getByRole('contentinfo') } of addresses.filter((a) => !a.customer)) {
    await page.goto(at);
    await expect(there(page)).toBeVisible();
    for (const way of await ways(page.getByRole('link'))) if (way?.startsWith('/')) found.add(way);
  }
  expect(found.size).toBeGreaterThan(50);
  const lost: string[] = [];
  for (const way of found) if (!(await page.request.get(way)).ok()) lost.push(way);
  expect(lost).toEqual([]);
});

test('the documents of the API have what the page "About" promises', async ({ page }) => {
  test.skip(!existsSync('api/README.md'), 'needs the source of the API in the folder api, as on GitHub');
  await page.goto('/about.html');
  const documents = (await ways(page.getByRole('main').getByRole('link'))).flatMap((way) => {
    const [, path, heading] = /mushop-api(?:\/blob\/main\/([^#]+))?(?:#(.+))?$/.exec(way ?? '') ?? [];
    return path || heading ? [[`api/${path ?? 'README.md'}`, heading] as const] : [];
  });
  expect(documents).toHaveLength(6);
  for (const [file, heading] of documents) {
    const headings = readFileSync(file, 'utf8').match(/^#+ .+$/gm) ?? [];
    const names = headings.map((line) => line.replace(/^#+ /, '').toLowerCase().replaceAll(' ', '-'));
    if (heading) expect(names, file).toContain(heading);
  }
});

test('the words about something that is away have no barrier, light or dark', async ({ page }) => {
  await away(page, '/catalogue');
  await page.goto('/catalog.html');
  await expect(button('Try again')(page).first()).toBeVisible();
  await expectNoBarrier(page);
});

test('the page is light or dark like the system', async ({ page }) => {
  const ground = () =>
    page.evaluate(() =>
      [document.body, document.documentElement]
        .map((e) => getComputedStyle(e).backgroundColor)
        .find((color) => color !== 'rgba(0, 0, 0, 0)'),
    );
  await page.goto('/about.html');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(ground).toBe('rgb(255, 252, 247)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(ground).toBe('rgb(15, 26, 32)');
});

test('what axe does not look at stands out, too, light or dark', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const field = page.getByRole('searchbox', { name: 'Search the shop' });
    const [words, edge, ground] = await field.evaluate((field) => {
      const { borderTopColor, backgroundColor } = getComputedStyle(field);
      return [getComputedStyle(field, '::placeholder').color, borderTopColor, backgroundColor] as const;
    });
    expect(contrast(words, ground), `the words in the empty field, ${colorScheme}`).toBeGreaterThan(4.5);
    expect(contrast(edge, ground), `the edge of the field, ${colorScheme}`).toBeGreaterThan(3);
    for (const name of ['See the catalog', 'How the shop is built']) {
      const link = page.getByRole('main').getByRole('link', { name, exact: true });
      await page.keyboard.press('Tab'); // The ring is only there for somebody with a keyboard.
      await link.focus();
      await expect(link).toHaveCSS('outline-style', 'solid');
      const [ring, around] = await link.evaluate((link) => {
        const hello = link.closest('section') ?? link;
        return [getComputedStyle(link).outlineColor, getComputedStyle(hello).backgroundColor] as const;
      });
      expect(contrast(ring, around), `the ring around "${name}", ${colorScheme}`).toBeGreaterThan(3);
    }
    await page.goto('/about.html');
    const [chosen, body] = await page.getByText('A person shops', { exact: true }).evaluate((label) => {
      return [getComputedStyle(label).borderTopColor, getComputedStyle(document.body).backgroundColor] as const;
    });
    expect(contrast(chosen, body), `the story that is chosen, ${colorScheme}`).toBeGreaterThan(3);
  }
});

test('nothing moves by itself', async ({ page }) => {
  await page.goto('/');
  await expect(link('See all 30 products')(page)).toBeVisible();
  const names = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
  expect(names.filter((name) => name !== 'calm')).toEqual([]); // which only holds back quick second clicks
});

for (const [name, at] of [
  ['Catalog', '/catalog.html'],
  ['About', '/about.html'],
  ['Contact', '/contacts.html'],
] as const)
  test(`the header leads to "${name}" and marks it there`, async ({ page }) => {
    await page.goto('/');
    const shop = page.getByRole('navigation', { name: 'Shop', exact: true });
    await expect(shop.getByRole('link')).toHaveText(['Catalog', 'About', 'Contact']);
    await expect(shop.locator('[aria-current]')).toHaveCount(0);
    await shop.getByRole('link', { name }).click();
    await expect(page).toHaveURL(at);
    await expect(shop.locator('[aria-current="page"]')).toHaveText([name]);
  });

test('nothing else in the header moves when the name and the number come', async ({ page }) => {
  await customer(page, undefined, 'Christopher-Alexander');
  await putIntoCart(page, 'MU-301', 88);
  const letGo = await holdBack(page, /\/api\/(cart|profile)$/);
  await page.goto('/contacts.html');
  await page.evaluate((mark) => localStorage.setItem(mark, 'somebody'), 'mushop-signed-in');
  await page.reload();
  const header = page.getByRole('banner');
  const places = async () => {
    const all: string[] = [];
    for (const width of [320, 360, 390, 430, 500, 575, 576, 640, 700, 768, 900, 959, 960, 1000, 1100, 1200, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForFunction((width) => innerWidth === width, width);
      const parts = await header.evaluate((header) =>
        [header, ...header.querySelectorAll('.logo, nav a, input, button')].map((part) => {
          const { x, y, width, height } = part.getBoundingClientRect();
          return [x, y, width, height].map(Math.round).join(' ');
        }),
      );
      all.push(`${width}: ${parts.join(', ')}`);
    }
    return all;
  };
  await expect(page.getByRole('contentinfo')).toContainText('Version'); // With it comes the banner of a preview.
  const before = await places();
  await expect(header.getByRole('link', { name: 'your account' })).toBeHidden();
  letGo();
  await expect(header.getByRole('link', { name: 'Christopher-Alexander, your account' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Cart, 88 items' })).toBeVisible();
  expect(await places()).toEqual(before);
});

test('the ring around what has the focus is whole in a small window, too', async ({ page, tab }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/contacts.html');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
  const seen: string[] = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press(tab);
    const [name, isWhole] = await page.evaluate(() => {
      const one = document.activeElement;
      if (!one || one === document.body) return ['', true] as const;
      const { left, right } = one.getBoundingClientRect();
      const { outlineOffset, outlineWidth } = getComputedStyle(one);
      const ring = Number.parseFloat(outlineOffset) + Number.parseFloat(outlineWidth);
      return [one.textContent ?? '', left >= ring && right <= innerWidth - ring] as const;
    });
    expect(isWhole, `the ring around "${name}"`).toBe(true);
    seen.push(name.trim());
  }
  expect(seen).toEqual(expect.arrayContaining(['Catalog', 'Cart', 'Licenses']));
});

test('the first link skips the header', async ({ page }) => {
  await page.goto('/auth.html');
  await expect(page.getByLabel('First name')).toBeVisible();
  const skip = page.getByRole('link').first();
  await expect(skip).toHaveText('Skip to the content');
  await skip.focus();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('User name').first()).toBeFocused();
});

test('Tab goes on from where somebody has clicked', async ({ page }) => {
  await page.goto('/auth.html');
  await page.getByRole('heading', { name: 'New here?' }).click();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('First name')).toBeFocused();
});

test('the search works everywhere, also below an unknown address', async ({ page }) => {
  await page.goto('/a/b/c.html');
  const search = page.getByRole('search');
  await search.getByLabel('Search the shop').fill('dry food');
  await search.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL('/category.html?search=dry+food');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results for "dry food"');
  await expect(search.getByLabel('Search the shop')).toHaveValue('dry food'); // so it can be corrected
});

test('the header stays on the screen in a large window, and is printed once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/category.html');
  await expect(text('30 products')(page)).toBeVisible();
  await page.evaluate(() => scrollTo(0, 1000));
  const header = page.getByRole('banner');
  await expect(header).toBeInViewport({ ratio: 0.99 });
  await page.emulateMedia({ media: 'print' });
  await expect(header).toHaveCSS('position', 'static');
});

test('nothing that has the focus lies under the header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/category.html');
  await expect(text('30 products')(page)).toBeVisible();
  const hidden = await page.getByRole('main').evaluate((main) => {
    const controls = [...main.querySelectorAll<HTMLElement>('a, button:enabled, input, select')].reverse();
    return controls.filter((control) => {
      control.focus();
      const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? Number.NaN;
      return control === document.activeElement && !(control.getBoundingClientRect().top >= header);
    }).length;
  });
  expect(hidden).toBe(0);
});

test('an older link to a part of the catalog shows that part', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const litter = page.getByRole('heading', { level: 2, name: 'Cat Litter' });
  await page.goto('/catalog.html');
  await expect(litter).toBeVisible();
  await expect(litter).not.toBeInViewport();
  await page.goto('/about.html');
  await page.goto('/catalog.html#litter');
  await expect(litter).toBeInViewport();
});

test('"Sign in" knows the way back', async ({ page }) => {
  const at = '/category.html?category=Dry%20Food';
  await page.goto(at);
  const signIn = page.getByRole('banner').getByRole('link', { name: 'Sign in' });
  await signIn.click();
  await expect(page).toHaveURL((url) => url.pathname === '/auth.html' && url.searchParams.get('next') === at);
  await expect(signIn).toHaveAttribute('href', `/auth.html?next=${encodeURIComponent(at)}`); // and still knows it
});

test('the header does not say "Sign in" to a customer before it knows who is there', async ({ page }) => {
  await customer(page);
  await page.goto('/personal.html');
  await expect(page.getByText('tom@example.com')).toBeVisible();
  const letGo = await holdBack(page, '**/api/profile');
  await page.goto('/about.html');
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Cart, empty' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
  letGo();
  await expect(header.getByRole('link', { name: 'Tom, your account' })).toBeVisible();
});

test('the footer leads to the other pages, and says that this is a demo and which version', async ({ page }) => {
  await page.goto('/about.html');
  const footer = page.getByRole('contentinfo');
  const more = footer.getByRole('navigation', { name: 'More', exact: true }).getByRole('link');
  await expect(more).toHaveText(['Catalog', 'Delivery', 'Questions', 'About', 'Contact', 'Cart']);
  const files = ['catalog', 'delivery', 'faq', 'about', 'contacts', 'cart'];
  expect(await ways(more)).toEqual(files.map((name) => `/${name}.html`));
  await expect(footer).toContainText(
    'This is a demo shop. Nothing is paid and nothing is sent. Please do not use a real password, card or address.',
  );
  const { version } = await (await page.request.get('/config.json')).json();
  await expect(footer).toContainText(`Version ${version} - Licenses`);
  await expect(footer.getByRole('link', { name: 'Licenses' })).toHaveAttribute('href', '/licenses.txt');
});

test('the browser can fill in names, passwords and addresses', async ({ page }) => {
  await page.goto('/auth.html');
  const register = page.getByRole('form', { name: 'Create an account' });
  const signIn = page.getByRole('form', { name: 'Sign in' });
  expect(await kinds(signIn)).toEqual(['username', 'current-password']);
  expect(await kinds(register)).toEqual(['given-name', 'family-name', 'email', 'username', 'new-password']);
  await page.goto('/');
  expect(await kinds(page.getByRole('form', { name: 'News' }))).toEqual(['email']);
  await customer(page);
  await page.goto('/personal.html');
  const address = ['address-line1', 'postal-code', 'address-level2', 'country-name'];
  expect(await kinds(page.getByRole('form', { name: 'Address' }))).toEqual([null, ...address]);
});

// As a screen reader finds them.
const forms: Record<string, string> = {
  'Sign in': `
    - textbox "User name" [required]
    - textbox "Password" [required]`,
  'Create an account': `
    - textbox "First name" [required]
    - textbox "Last name" [required]
    - textbox "E-mail address (optional)"
    - textbox "User name" [required]
    - textbox "Password" [required]`,
  Address: `
    - textbox "House number" [required]
    - textbox "Street" [required]
    - textbox "Postal code" [required]
    - textbox "City" [required]
    - textbox "Country" [required]`,
  Card: `
    - radio "Test card ending in 4242, accepted"
    - radio "Test card ending in 0002, refused"`,
  Review: `
    - textbox "Your name" [required]
    - combobox "Product" [required]:
      - option "Choose one" [disabled] [selected]
      - option "Sunrise Timer Feeder"
    - group "Paws":
      - radio "1"
      - radio "2"
      - radio "3"
      - radio "4"
      - radio "5"
    - textbox "What does your cat say?" [required]`,
  News: `
    - textbox "Your e-mail address" [required]`,
};
for (const [name, fields] of Object.entries(forms))
  test(`the form "${name}" says what belongs into each of its fields`, async ({ page }) => {
    const places: Record<string, string> = { Address: 'personal', Card: 'personal', Review: 'reviews', News: 'index' };
    const place = places[name] ?? 'auth';
    if (place === 'personal') await customer(page);
    await page.goto(`/${place}.html`);
    await expect(page.getByRole('form', { name, exact: true })).toMatchAriaSnapshot(fields);
  });

const storefront = 'https://github.com/junior/mushop-storefront';
const texts: Record<string, { says?: (string | RegExp)[]; leads?: string[]; picture?: string }> = {
  '/about.html': {
    says: [
      'microservices',
      'meow',
      'assistants',
      'storefront',
      'API',
      'catalog',
      'cart',
      'customer',
      'order',
      'helper',
    ],
    leads: [storefront, 'https://github.com/junior/mushop-api'],
  },
  '/contacts.html': {
    says: ['9 Lives Lane', 'Purrville', '+1 555-0100', '10:00 to 22:00', 'naps not included'],
    leads: [`${storefront}/issues`, 'https://github.com/junior/mushop-api/issues'],
  },
  '/delivery.html': { says: ['$4.99', '$10,000', /nothing[^.]* (leaves|sent)/i] },
  '/faq.html': {
    says: [
      'Is this a real shop?',
      'It is a demo',
      'What do I pay with?',
      'one of two test cards',
      'What happens to my account?',
      'three days after its last use',
      'What does the shop keep in my browser?',
      'One cookie',
      'Can an AI assistant shop here?',
      'Model Context Protocol',
      'My cat does not like what I ordered.',
      'Try the box.',
      'Can I use the shop for my own demo?',
      'Apache License 2.0',
    ],
  },
  '/error.html': {
    says: ['It was the cat. Please try again in a moment.', 'To the front page', 'Contact'],
    leads: ['/', '/contacts.html'],
    picture: '/oops.svg',
  },
  '/50x.html': { leads: ['/', '/contacts.html'] },
  '/nowhere.html': {
    says: ['We looked under the sofa and behind the curtain.', 'To the front page', 'See the catalog'],
    leads: ['/', '/catalog.html'],
    picture: '/hiding.svg',
  },
};
for (const [at, { says = [], leads = [], picture }] of Object.entries(texts))
  test(`${at} has its texts and leads on`, async ({ page }) => {
    await page.goto(at);
    const main = page.getByRole('main');
    for (const words of says) await expect(main).toContainText(words, { ignoreCase: true });
    await expect.poll(() => ways(main.getByRole('link'))).toEqual(expect.arrayContaining(leads));
    if (picture) await expect(main.locator('img')).toHaveAttribute('src', picture);
  });

test('a click on a question shows its answer', async ({ page }) => {
  await settings(page, { chat: 'rules' });
  await page.goto('/faq.html');
  const questions = page.getByRole('main').locator('details');
  await expect(questions).toHaveCount(8); // one of them is about the helper
  for (const question of await questions.all()) {
    await expect(question.locator('p')).toBeHidden();
    await question.locator('summary').click();
    await expect(question.locator('p')).toBeVisible();
  }
  const links = page.getByRole('main').getByRole('link');
  expect(await ways(links)).toEqual(['https://github.com/junior/mushop-api', storefront]);
});

for (const at of ['/error.html', '/50x.html'])
  test(`${at} does not repeat what somebody wrote into its address`, async ({ page }) => {
    await page.goto(`${at}?message=Call%20this%20number`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong');
    await expect(page.getByText('Call this number')).toHaveCount(0);
  });

test('a review appears on the page, and says that nobody else sees it', async ({ page }) => {
  await page.goto('/reviews.html');
  await expect(page.getByRole('radio')).toHaveCount(5);
  await page.getByLabel('Your name').fill('Whiskers');
  await page.getByLabel('Product').selectOption('Morning Purr Brush');
  await page.getByLabel('What does your cat say?').fill('Soft.\nDo it again.');
  await page.getByRole('button', { name: 'Show the review' }).click();
  const only = page.getByText('Only you can see it. The shop has no service for reviews yet.');
  await expect(only).toHaveCount(0); // the paws are missing
  const paws = page.getByRole('radio', { name: /4/ });
  await paws.press('Space'); // a click would have to know what is drawn over it
  await expect(paws).toBeChecked();
  await page.getByRole('button', { name: 'Show the review' }).click();
  await expect(only).toBeVisible();
  const outsideTheForm = page.locator(':not(textarea, option)'); // which have the same words
  for (const words of ['Whiskers', 'Morning Purr Brush', '4 of 5 paws', 'Soft. Do it again.'])
    await expect(page.getByText(words).and(outsideTheForm).first()).toBeVisible();
  expect(await page.getByRole('blockquote').innerText()).toBe('Soft.\nDo it again.');
  await expect(page.getByRole('heading', { name: 'Morning Purr Brush' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Morning Purr Brush' })).toBeInViewport({ ratio: 1 });
});

test('the newsletter says thank you, and that no mail will come', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  const field = page.getByLabel('Your e-mail address');
  await field.fill('tom@example.com');
  await expect(page.getByText('Thank you.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(spoken(page, 'Thank you. This is a demo, so no mail will come.')).toBeVisible();
  await expect(field).toHaveValue(''); // for the next one
  await page.clock.runFor(1000);
  await expect(page.getByText('One moment ...')).toHaveCount(0); // it took no longer
});

for (const [at, label, name] of [
  ['/', 'Your e-mail address', 'Subscribe'],
  ['/auth.html', 'E-mail address (optional)', 'Create the account'],
] as const)
  test(`${at} sends no e-mail address that cannot be one`, async ({ page }) => {
    let sent = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST') sent++;
    });
    await page.goto(at);
    const address = page.getByLabel(label);
    const form = page.getByRole('form').filter({ has: address });
    await expect(address).toBeVisible();
    for (const field of await form.getByRole('textbox').all()) await field.fill('nine lives');
    await form.getByRole('button', { name }).click();
    await expect(address).toBeFocused(); // there the browser says what is wrong
    await expect(address).toHaveJSProperty('validity.typeMismatch', true);
    expect(sent).toBe(0);
  });

test('a form says when it takes longer', async ({ page }) => {
  const letGo = await holdBack(page, '**/api/newsletter');
  await page.goto('/');
  await page.getByLabel('Your e-mail address').fill('tom@example.com');
  await page.getByRole('button', { name: 'Subscribe' }).click();
  const moment = spoken(page, 'One moment ...');
  await expect(moment).toBeVisible();
  letGo();
  await expect(page.getByText('Thank you.')).toBeVisible();
  await expect(moment).toHaveCount(0);
});

const version = (page: Page, name: string) =>
  page.route('**/config.json', (route) => route.fulfill({ json: { version: name } }));
const preview = (page: Page) => page.getByRole('complementary', { name: 'Preview' });

for (const name of ['3.1.0-beta.1', '3.1.0-BETA'])
  test(`version ${name} says that it is a preview`, async ({ page }) => {
    await version(page, name);
    await page.goto('/about.html');
    await expect(preview(page)).toContainText(`This is MuShop ${name}, a preview. New in it: reviews.`);
    await expect(preview(page).getByRole('link', { name: 'Write one' })).toHaveAttribute('href', '/reviews.html');
  });

test('a finished version is no preview', async ({ page }) => {
  await version(page, '3.1.0');
  await page.goto('/about.html');
  await expect(page.getByRole('contentinfo')).toContainText('Version 3.1.0');
  await expect(preview(page)).toHaveCount(0);
});

const helped = { chat: 'rules', guest: { username: 'coolcat', password: 'coolcat' } };
const askTheHelper = button('Ask the helper');
const useTheSample = button('Use the sample customer');

test('one click signs the sample customer in if the shop has one', async ({ page }) => {
  await settings(page, helped);
  await page.goto('/auth.html?next=/personal.html');
  await useTheSample(page).click();
  await expect(page).toHaveURL('/personal.html');
  await expect(page.getByText('coolcat@example.com')).toBeVisible();
});

// What was wrong goes away with the first click, and "Use the sample customer" moves up to where that click was.
test('two quick clicks on "Sign in" sign in only one customer', async ({ page }) => {
  await settings(page, helped);
  const { username, password } = await customer(page);
  await page.request.get('/api/logout');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/auth.html?next=/personal.html');
  const form = page.getByRole('form', { name: 'Sign in' });
  await form.getByLabel('User name').fill(username);
  await form.getByLabel('Password').fill('ten lives');
  await form.getByRole('button').click();
  await expect(form).toContainText('do not match');
  await form.getByLabel('Password').fill(password);
  const letGo = await holdBack(page, '**/api/login');
  await clickAndStay(page, form.getByRole('button'));
  await clickAgain(page);
  letGo();
  await expect(page).toHaveURL('/personal.html');
  await expect(page.getByText(username)).toBeVisible();
});

test('nothing speaks of a helper or a sample customer if the shop has none', async ({ page }) => {
  await settings(page, {});
  await page.goto('/');
  await expect(link('See all 30 products')(page)).toBeVisible();
  await expect(askTheHelper(page)).toHaveCount(0);
  await page.goto('/auth.html');
  await expect(button('Create the account')(page)).toBeVisible();
  await expect(useTheSample(page)).toHaveCount(0);
});

test('a preview with a helper has no barrier, light or dark', async ({ page }) => {
  await version(page, '3.1.0-beta.1');
  await settings(page, helped);
  await page.goto('/');
  await expect(preview(page)).toBeVisible();
  await expect(askTheHelper(page)).toBeVisible();
  await expect(link('See all 30 products')(page)).toBeVisible();
  await expectNoBarrier(page);
});

for (const place of ['/pictures', '/pictures/'])
  test(`the pictures come from where the API says: ${place}`, async ({ page }) => {
    await settings(page, { staticAssetPrefix: place });
    await page.goto('/product.html?id=MU-301');
    await expect(page.getByRole('img', { name: 'Morning Purr Brush' })).toHaveAttribute('src', '/pictures/MU-301.svg');
  });

test('the pictures come from there also if the API was away for a moment', async ({ page }) => {
  await away(page, /^\/api\/(config|catalogue)/);
  await page.goto('/product.html?id=MU-301');
  await expect(button('Try again')(page)).toBeVisible();
  await page.unrouteAll();
  await settings(page, { staticAssetPrefix: '/pictures' });
  const asked = page.waitForRequest('**/pictures/MU-301.svg');
  await button('Try again')(page).click();
  await asked;
});

/** Goes to an address and waits until everything is there. */
async function open(page: Page, { at, customer: kind, there }: Address) {
  let order = '';
  if (kind === 'new') await customer(page);
  if (kind === 'regular') {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-201');
    order = (await (await page.request.post('/api/orders')).json()).id;
  }
  if (kind) await putIntoCart(page, 'MU-301', 2);
  const answer = await page.goto(at.replace('ORDER', order));
  await expect(there?.(page) ?? page.getByRole('heading', { level: 1 })).toBeVisible();
  return { status: answer?.status(), order };
}

/** Nobody has to move the page sideways. What a drawing does inside of its own frame does not matter. */
async function expectToFit(page: Page) {
  const { wide, outside } = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth,
    outside: [...document.querySelectorAll('body :not(svg *)')]
      .filter((e) => e.getBoundingClientRect().right > 320.5)
      .map((e) => e.outerHTML.slice(0, 120)),
  }));
  expect(outside).toEqual([]);
  expect(wide).toBeLessThanOrEqual(320);
}

/** What a browser may fill into the fields of a form. */
async function kinds(form: Locator) {
  await expect(form).toHaveAttribute('method', 'post'); // so never into an address
  return form.getByRole('textbox').evaluateAll((all) => all.map((field) => field.getAttribute('autocomplete')));
}

/** Where links lead. */
const ways = (links: Locator) => links.evaluateAll((list) => list.map((a) => a.getAttribute('href')));

/** Between two colors, as WCAG counts it. */
function contrast(...colors: [string, string]) {
  const [dark = 0, light = 0] = colors
    .map((color) => {
      const parts = (color.match(/[\d.]+/g) ?? []).map((part) => Number(part) / 255);
      const [r = 0, g = 0, b = 0] = parts.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}
