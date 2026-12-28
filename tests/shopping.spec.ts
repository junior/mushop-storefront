// A customer looks around, finds something and buys it.
import type { Locator, Page } from '@playwright/test';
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

const cartLink = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name, exact: true });

/** The button that adds this product, on its card. */
const add = (page: Page, title: string) => button(page, `Add to cart: ${title}`);

/** The same button on the page of the product, where its name can do without the title. */
const addThis = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^(Add to cart|Sold out)(: ${title})?$`) });

/** The line that says how many products are shown, like "3 of 30 products". */
const count = (page: Page, text: string) => spoken(page, new RegExp(`^${text}$`));

/** In a list, every product has one price. */
const prices = (page: Page) => main(page).getByText(/\$\d+\.\d\d/);

/** Exactly these products are shown, in this order. */
async function expectProducts(page: Page, ...titles: string[]) {
  await expect(link(page, new RegExp(`^(${titles.join('|')})$`))).toHaveText(titles);
  await expect(prices(page)).toHaveCount(titles.length);
}

/** Finds these words and amounts in this order, whatever stands between them. */
const inOrder = (text: string) => new RegExp(text.replace(/[$.]/g, '\\$&').replaceAll(' ', '[^$]*'));

/** What the shop itself has in the cart, whatever the page shows: how many of each product. */
async function inCart(page: Page) {
  const lines: { itemId: string; quantity: number }[] = await (await page.request.get('/api/cart')).json();
  return Object.fromEntries(lines.map((line) => [line.itemId, line.quantity]));
}

/** Changes what the API says about its products before a page gets it. */
async function changeProducts(page: Page, change: (all: { id: string }[]) => { id: string }[]) {
  await page.route(/\/api\/catalogue(\?.*|\/[^/]+)?$/, async (route) => {
    const response = await route.fetch();
    const answer = await response.json();
    const changed = change([answer].flat());
    if (changed.length) await route.fulfill({ response, json: Array.isArray(answer) ? changed : changed[0] });
    else await route.fulfill({ status: 404, json: { message: 'There is no such product.' } });
  });
}

/** Lets the API say something else about one product. */
const change = (page: Page, id: string, difference: object) =>
  changeProducts(page, (all) => all.map((p) => (p.id === id ? { ...p, ...difference } : p)));

test.describe('the front page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('has departments that lead to their products', async ({ page }) => {
    await expect(h1(page, 'Things your cat will pretend not to like')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 })).toContainText(['Food', 'Feeders', 'Grooming', 'Cat Litter']);
    await link(page, 'Food').first().click();
    await expect(h1(page, 'Food')).toBeVisible();
    await expect(link(page, 'Rooftop Chicken Kibble')).toBeVisible();
    await expect(link(page, 'Morning Purr Brush')).toHaveCount(0);
  });

  test('leads from a department to one of its categories', async ({ page }) => {
    await link(page, 'Dry Food').click();
    await expect(h1(page, 'Dry Food')).toBeVisible();
    await expect(count(page, '2 products')).toBeVisible();
  });

  test('shows the first eight products', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 2, name: 'Good to start with' })).toBeVisible();
    await expectProducts(
      page,
      'Sunrise Timer Feeder',
      'Harbor Salmon Kibble',
      'Morning Purr Brush',
      'Hooded Hideout Litter Box',
      'Babbling Brook Fountain',
      'Rabbit and Pea Tins',
      'Catch-All Litter Mat',
      'Low Tide Ceramic Bowl',
    );
  });

  test('says how many products there are and leads to them', async ({ page }) => {
    await link(page, 'See all 30 products').click();
    await expect(h1(page, 'All products')).toBeVisible();
    await expect(count(page, '30 products')).toBeVisible();
  });

  test('leads to the catalog', async ({ page }) => {
    await link(page, 'See the catalog').click();
    await expect(h1(page, 'Catalog')).toBeVisible();
  });
});

test.describe('the catalog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/catalog.html');
  });

  test('has every department and every category with the number of its products', async ({ page }) => {
    const departments = { Food: 8, Feeders: 8, Grooming: 6, 'Cat Litter': 8 }; // so nothing is left for "More"
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(Object.keys(departments));
    const categories = {
      'Auto Feeders': 1,
      Bowls: 3,
      Brushes: 2,
      'Cleaning Supplies': 2,
      Deodorizers: 2,
      'Dry Food': 2,
      'Food Pouches': 2,
      'Grooming Tools': 2,
      'Limited Diet': 2,
      'Litter Accessories': 2,
      'Litter Boxes': 2,
      Placemats: 2,
      'Shampoos and Conditioners': 2,
      Storage: 2,
      'Wet Food': 2,
    };
    for (const [name, products] of Object.entries({ ...departments, ...categories })) {
      const [list, number] = name in departments ? ['category', `${products} products`] : ['subcategory', products];
      await expect(link(page, name)).toHaveAttribute('href', `/${list}.html?category=${encodeURIComponent(name)}`);
      await expect(main(page)).toContainText(new RegExp(`${name}\\D{0,12}${number}(?!\\d)`));
    }
  });

  test('leads to a category', async ({ page }) => {
    await link(page, /^Bowls/).click();
    await expect(h1(page, 'Bowls')).toBeVisible();
    await expectProducts(page, 'Babbling Brook Fountain', 'Low Tide Ceramic Bowl', 'Slow Snack Puzzle Bowl');
  });

  test('leads to a category whose name has letters of every kind', async ({ page }) => {
    const name = '\u732b & <b>M\u00e4use</b>';
    await change(page, 'MU-301', { category: [name] });
    await page.reload();
    await main(page).getByRole('link', { name }).click();
    await expect(h1(page, name)).toBeVisible();
    await expectProducts(page, 'Morning Purr Brush');
  });

  test('has categories that belong to no department in a last part "More", and none without products', async ({
    page,
  }) => {
    const moved = new Map([
      ['MU-141', 'Cat Songs'],
      ['MU-301', 'Cat Naps'],
    ]);
    await changeProducts(page, (all) => all.map((p) => (moved.has(p.id) ? { ...p, category: [moved.get(p.id)] } : p)));
    await page.reload();
    await expect(main(page).getByRole('heading').last()).toHaveText('More');
    await expect(link(page, /^Cat (Naps|Songs)$/)).toHaveText(['Cat Naps', 'Cat Songs']);
    await expect(link(page, 'Auto Feeders')).toHaveCount(0); // MU-141 was the only one
    await link(page, 'More').click();
    await expect(h1(page, 'More')).toBeVisible();
    await expectProducts(page, 'Sunrise Timer Feeder', 'Morning Purr Brush');
  });

  test('leads to all products', async ({ page }) => {
    await link(page, 'See all 30 products').click();
    await expect(h1(page, 'All products')).toBeVisible();
  });
});

test.describe('a list of products', () => {
  test('has the products of one category and no others', async ({ page }) => {
    await page.goto('/subcategory.html?category=Dry%20Food');
    await expect(h1(page, 'Dry Food')).toBeVisible();
    await expect(page).toHaveTitle('Dry Food - MuShop');
    await expect(count(page, '2 products')).toBeVisible();
    await expectProducts(page, 'Harbor Salmon Kibble', 'Rooftop Chicken Kibble');
    await expect(main(page)).not.toContainText('nothing');
  });

  test('has the products of all categories of a department', async ({ page }) => {
    await page.goto('/category.html?category=Food');
    await openFilter(page);
    await page.getByRole('checkbox', { name: /^Dry Food/ }).check();
    await expect(count(page, '2 of \\d+ products')).toBeVisible(); // so there are others
    await expectProducts(page, 'Harbor Salmon Kibble', 'Rooftop Chicken Kibble');
  });

  for (const address of ['/category.html?category=dry%20food', '/subcategory.html?category=DRY%20fOOD'])
    test(`does not mind upper and lower case: ${address}`, async ({ page }) => {
      await page.goto(address);
      await expectProducts(page, 'Harbor Salmon Kibble', 'Rooftop Chicken Kibble');
    });

  test('has all products if no category is named', async ({ page }) => {
    await page.goto('/category.html');
    await expect(h1(page, 'All products')).toBeVisible();
    await expect(count(page, '30 products')).toBeVisible();
    await expect(prices(page)).toHaveCount(30);
  });

  for (const name of ['Dogs', 'Call this number', 'M\u00e4use & <b>', 'constructor', '__proto__'])
    test(`is empty for a category that does not exist, and does not repeat it: ${name}`, async ({ page }) => {
      await page.goto(`/category.html?category=${encodeURIComponent(name)}`);
      await expect(main(page)).toContainText('There is nothing here.');
      await expect(main(page)).not.toContainText(/filter/i);
      await expect(prices(page)).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
      await expect(page).toHaveTitle('Products - MuShop');
    });

  test('has a product that costs nothing, too', async ({ page }) => {
    await change(page, 'MU-301', { price: 0 });
    await page.goto('/subcategory.html?category=Brushes');
    await expect(main(page)).toContainText('$0.00');
    await expectProducts(page, 'Morning Purr Brush', 'Long Coat Slicker');
  });

  test('shows picture, brand and price of a product, and that one is sold out', async ({ page }) => {
    await page.goto('/subcategory.html?category=Placemats');
    await expect(main(page).locator('img').first()).toHaveAttribute('src', /\/MU-161\.svg$/);
    await expect(main(page)).toContainText('Mu Kitchen');
    await expect(main(page)).toContainText('$6.50');
    await expect(add(page, 'Fishbone Placemat')).toBeEnabled();
    await expect(button(page, 'Sold out: Picnic Placemat')).toBeDisabled();
  });

  test('opens a product wherever its card is clicked', async ({ page }) => {
    await page.goto('/subcategory.html?category=Brushes');
    await add(page, 'Morning Purr Brush').click({ trial: true }); // waits for the first moment
    await main(page).getByText('$9.40').click({ force: true }); // the link of the title lies above it
    await expect(h1(page, 'Morning Purr Brush')).toBeVisible();
  });

  // It could be the second of two quick ones, which was for the page before. Behind "Add to cart" lies the link of the card.
  test('takes no click on its cards in the first moment, as little as a filter or a review', async ({ page }) => {
    await page.addInitScript(() => {
      const sheet = new CSSStyleSheet();
      // So the moment does not end.
      sheet.replaceSync('button, .check, .products a { animation-play-state: paused !important }');
      document.adoptedStyleSheets = [sheet];
    });
    const hit = (control: Locator) =>
      control.evaluate((control) => {
        control.scrollIntoView({ block: 'center' });
        const { x, y, width, height } = control.getBoundingClientRect();
        return document.elementFromPoint(x + width / 2, y + height / 2)?.tagName;
      });
    await page.goto('/subcategory.html?category=Brushes');
    expect(await hit(add(page, 'Morning Purr Brush'))).toBe('DIV');
    expect(await hit(link(page, 'Morning Purr Brush'))).toBe('H2');
    await page.goto('/reviews.html'); // its paws are made like the boxes of a filter
    expect(await hit(page.getByRole('radio', { name: '3' }))).toBe('FIELDSET');
  });
});

test.describe('the search', () => {
  async function search(page: Page, words: string) {
    await page.goto('/about.html');
    await page.getByRole('searchbox', { name: 'Search the shop' }).fill(words);
    await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await expect(h1(page, `Results for "${words}"`)).toBeVisible();
    await expect(page).toHaveTitle(`Results for "${words}" - MuShop`);
  }

  test('finds the products that have every word', async ({ page }) => {
    await search(page, 'Harbor litter'); // the keyboard of a phone begins with a capital letter
    await expectProducts(page, 'Open Harbor Litter Box');
  });

  test('looks at the brand, the description and the category too', async ({ page }) => {
    await search(page, 'care cuddle brushes'); // Mu Care, "for the first cuddle of the day", Brushes
    await expectProducts(page, 'Morning Purr Brush');
  });

  test('says when no product has the words, and leads to the catalog', async ({ page }) => {
    await search(page, 'dog');
    await expect(page.getByText('Nothing here has these words.')).toBeVisible();
    await link(page, 'See the catalog').click();
    await expect(h1(page, 'Catalog')).toBeVisible();
  });

  test('takes what was typed as text, even if it looks like a page', async ({ page }) => {
    await search(page, '<b>salmon</b> & "tins"');
  });

  test('does not mind blanks around the words, and shows everything if there is nothing else', async ({ page }) => {
    await page.goto('/category.html?search=+brush+');
    await expect(h1(page, 'Results for "brush"')).toBeVisible();
    await page.goto('/category.html?search=+');
    await expect(h1(page, 'All products')).toBeVisible();
  });
});

test.describe('the filter', () => {
  const choice = (page: Page, name: RegExp) => page.getByRole('checkbox', { name });

  test('takes one or more categories', async ({ page }) => {
    await page.goto('/category.html?search=litter');
    await openFilter(page);
    await choice(page, /^Litter Boxes/).check();
    await expect(count(page, '2 of 6 products')).toBeVisible();
    await expectProducts(page, 'Hooded Hideout Litter Box', 'Open Harbor Litter Box');
    await choice(page, /^Deodorizers/).check();
    await expect(count(page, '4 of 6 products')).toBeVisible();
  });

  test('takes a brand', async ({ page }) => {
    await page.goto('/category.html?search=soft');
    await openFilter(page);
    await choice(page, /^Mu Home/).check();
    await expect(count(page, '1 of 3 products')).toBeVisible();
    await expectProducts(page, 'Crumb Chaser Broom Set');
  });

  test('has no line for products without a brand', async ({ page }) => {
    const none: Record<string, object> = {
      'MU-132': { brand: '' },
      'MU-161': { brand: ' ' },
      'MU-322': { brand: undefined },
    };
    await changeProducts(page, (all) => all.map((p) => ({ ...p, ...none[p.id] })));
    await page.goto('/category.html?search=clean');
    await openFilter(page);
    const lines = page.getByRole('group', { name: 'Brand' }).getByRole('checkbox');
    await expect(lines).toHaveCount(1);
    await expect(lines).toHaveAccessibleName('Mu Home 2');
    await lines.check();
    await expect(count(page, '2 of 5 products')).toBeVisible();
  });

  test('lets a choice be taken back', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    await choice(page, /^Brushes/).check();
    await choice(page, /^Bowls/).check();
    await expect(count(page, '5 of 30 products')).toBeVisible();
    await choice(page, /^Bowls/).uncheck();
    await expectProducts(page, 'Morning Purr Brush', 'Long Coat Slicker');
    await expect(page.getByText('Nothing fits.')).toHaveCount(0);
    await choice(page, /^Brushes/).uncheck();
    await expect(count(page, '30 products')).toBeVisible();
    await expect(page).toHaveURL('/category.html');
  });

  // Safari takes only 100 changes of the address in a short time, and somebody may hold an arrow key in a price.
  test('goes on working after very many quick changes', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    await choice(page, /^Brushes/).evaluate((box: HTMLInputElement) => {
      for (let i = 0; i < 121; i++) box.click();
    });
    await expect(count(page, '2 of 30 products')).toBeVisible();
    await choice(page, /^Bowls/).check();
    await expect(count(page, '5 of 30 products')).toBeVisible();
  });

  // The browser puts every text into an element of its own then.
  test('works on a page that the browser has translated', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    await page.evaluate(() => {
      const texts: Text[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) texts.push(walker.currentNode as Text);
      for (const text of texts) {
        if (!text.data.trim() || text.parentElement?.closest('script, style, option')) continue;
        const font = document.createElement('font');
        font.textContent = text.data;
        text.replaceWith(font);
      }
    });
    await choice(page, /^Brushes/).check();
    await expect(count(page, '2 of 30 products')).toBeVisible();
    await expectProducts(page, 'Morning Purr Brush', 'Long Coat Slicker');
  });

  test('takes a lowest and a highest price', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    await page.getByLabel('Price from').fill('8.60');
    await page.getByLabel('Price to').fill('9.90');
    await expect(count(page, '4 of 30 products')).toBeVisible();
    await expectProducts(
      page,
      'Morning Purr Brush', // $9.40
      'Low Tide Ceramic Bowl', // $8.75
      'Easy Grip Nail Clipper', // $8.60
      'Second Chance Floor Spray', // $9.90
    );
  });

  test('says how many products are behind each choice', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    for (const name of [
      /^Bowls\D*3\D*$/,
      /^Dry Food\D*2\D*$/,
      /^Mu Kitchen\D*16\D*$/,
      /^Mu Home\D*8\D*$/,
      /^Mu Care\D*6\D*$/,
    ])
      await expect(choice(page, name)).toBeVisible();
  });

  test('has a name for each of its fields', async ({ page }) => {
    await page.goto('/category.html?search=harbor');
    await openFilter(page);
    await expect(page.getByRole('form', { name: 'Filter' })).toMatchAriaSnapshot(`
      - combobox "Sort by":
        - option "Our choice" [selected]
        - option "Price, low to high"
        - option "Price, high to low"
        - option "Name"
      - group "Category":
        - checkbox "Dry Food 1"
        - checkbox "Litter Boxes 1"
      - group "Brand":
        - checkbox "Mu Home 1"
        - checkbox "Mu Kitchen 1"
      - spinbutton "Price from"
      - spinbutton "Price to"
      - button "Clear the filter"
    `);
  });

  test('takes prices with cents, and none at all', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    for (const field of [page.getByLabel('Price from'), page.getByLabel('Price to')])
      for (const [price, good] of Object.entries({ '-1': false, '8.65': true, '': true })) {
        await field.fill(price);
        expect(await field.evaluate((input: HTMLInputElement) => input.checkValidity()), price).toBe(good);
      }
  });

  test('finds nothing if nothing may cost anything', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    await page.getByLabel('Price to').fill('0');
    await expect(page.getByText('Nothing fits. Clear the filter.')).toBeVisible();
  });

  test('can be cleared, too, of what is no price', async ({ page }) => {
    await page.goto('/category.html');
    await openFilter(page);
    const price = page.getByLabel('Price to');
    await price.pressSequentially('15,60'); // Firefox takes this, and tells the page that the field is empty.
    await button(page, 'Clear the filter').click();
    await expect(count(page, '30 products')).toBeVisible();
    await expect(price).toHaveValue('');
    expect(await price.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(true);
  });

  test('shows every product when its address makes no sense', async ({ page }) => {
    for (const nonsense of ['from=x&to=x&sort=x', 'from=+&to=+&sort=+&only=+&brand=+']) {
      await page.goto(`/category.html?${nonsense}`);
      await expect(count(page, '30 products')).toBeVisible();
    }
  });

  test('offers no choice where there is only one', async ({ page }) => {
    await page.goto('/subcategory.html?category=Bowls'); // all of one brand
    await openFilter(page);
    await expect(page.getByLabel('Price from')).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
  });

  test('sorts by price and by name', async ({ page }) => {
    const brush = 'Morning Purr Brush'; // $9.40
    const mat = 'Fishbone Placemat'; // $6.50
    const broom = 'Crumb Chaser Broom Set'; // $14.50
    await page.goto('/category.html?search=soft');
    await openFilter(page);
    await expectProducts(page, brush, mat, broom);
    for (const [order, titles] of Object.entries({
      'Price, low to high': [mat, brush, broom],
      'Price, high to low': [broom, brush, mat],
      Name: [broom, mat, brush],
      'Our choice': [brush, mat, broom],
    })) {
      await page.getByLabel('Sort by').selectOption(order);
      await expectProducts(page, ...titles);
    }
    await expect(page).toHaveURL('/category.html?search=soft');
  });

  // People share such addresses, so these words have to stay the same in every version.
  test('is sorted as its address says', async ({ page }) => {
    for (const [sort, titles] of Object.entries({
      price: ['Fishbone Placemat', 'Morning Purr Brush', 'Crumb Chaser Broom Set'],
      'price-down': ['Crumb Chaser Broom Set', 'Morning Purr Brush', 'Fishbone Placemat'],
      name: ['Crumb Chaser Broom Set', 'Fishbone Placemat', 'Morning Purr Brush'],
    })) {
      await page.goto(`/category.html?search=soft&sort=${sort}`);
      await expectProducts(page, ...titles);
    }
  });

  // A screen reader can lose the products that only move to another place.
  test('makes a new list whenever it changes', async ({ page }) => {
    await page.goto('/category.html?category=Brushes');
    await openFilter(page);
    await main(page).evaluate((main) => {
      for (const item of main.querySelectorAll('.products > li')) item.classList.add('old');
    });
    await expect(page.locator('.old')).toHaveCount(2);
    await page.getByLabel('Sort by').selectOption('Price, high to low');
    await expectProducts(page, 'Long Coat Slicker', 'Morning Purr Brush');
    await expect(page.locator('.old')).toHaveCount(0);
  });

  test('keeps what fits in sight beside its last fields', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 650 });
    await page.goto('/category.html');
    await expect(count(page, '30 products')).toBeVisible();
    await page.getByLabel('Price to').fill('7');
    await expect(main(page).getByRole('link', { name: 'Fishbone Placemat' })).toBeInViewport();
    // If the box around the list stayed in sight, a screen reader would find none of the products in it.
    await expect(main(page).getByRole('list').locator('..')).toHaveCSS('position', 'static');
    await page.getByLabel('Price to').fill('5');
    await expect(page.getByText('Nothing fits. Clear the filter.')).toBeInViewport();
  });

  test('says when nothing is left, and can be cleared', async ({ page }) => {
    await page.goto('/category.html?search=soft');
    await openFilter(page);
    await page.getByLabel('Price from').fill('100');
    await expect(page.getByText('Nothing fits. Clear the filter.')).toBeVisible();
    await expect(main(page).getByRole('list')).toHaveCount(0);
    await button(page, 'Clear the filter').click();
    await expect(h1(page, 'Results for "soft"')).toBeVisible(); // the search is no part of the filter
    await expect(count(page, '3 products')).toBeVisible();
    await expect(page.getByLabel('Price from')).toHaveValue('');
    await expect(page).toHaveURL('/category.html?search=soft');
  });

  /** Uses every part of the filter. Without any one of them the list would be another one. */
  async function useAll(page: Page) {
    await page.goto('/category.html');
    await openFilter(page);
    for (const name of [/^Bowls/, /^Storage/, /^Brushes/, /^Mu Kitchen/]) await choice(page, name).check();
    await page.getByLabel('Price from').fill('10');
    await page.getByLabel('Price to').fill('30');
    await page.getByLabel('Sort by').selectOption('Price, low to high');
    await expectFiltered(page);
    await expect(page).toHaveURL((url) =>
      ['only', 'brand', 'from', 'to', 'sort'].every((name) => url.searchParams.has(name)),
    );
  }

  test('can be cleared, with all its parts', async ({ page }) => {
    await useAll(page);
    await button(page, 'Clear the filter').click();
    await expect(count(page, '30 products')).toBeVisible();
    await expect(page).toHaveURL('/category.html');
  });

  const expectFiltered = (page: Page) =>
    expectProducts(page, 'Slow Snack Puzzle Bowl', 'Counter Jar with Scoop', 'Click-Shut Kibble Bin');

  test('stays as it is when the page is loaded again', async ({ page }) => {
    await useAll(page);
    await page.reload();
    await expectFiltered(page);
    await openFilter(page);
    for (const name of [/^Bowls/, /^Storage/, /^Brushes/, /^Mu Kitchen/])
      await expect(choice(page, name)).toBeChecked();
    await expect(page.getByLabel('Price from')).toHaveValue('10');
    await expect(page.getByLabel('Price to')).toHaveValue('30');
    await expect(page.getByLabel('Sort by').getByRole('option', { selected: true })).toHaveText('Price, low to high');
  });

  test('is still there on the way back from a product', async ({ page }) => {
    await useAll(page);
    await link(page, 'Counter Jar with Scoop').click();
    await expect(h1(page, 'Counter Jar with Scoop')).toBeVisible();
    await page.goBack();
    await expect(count(page, '3 of 30 products')).toBeVisible();
    await expectFiltered(page);
  });

  test('goes along when somebody else gets the link', async ({ page, browser }) => {
    await useAll(page);
    const other = await browser.newContext();
    const theirs = await other.newPage();
    await theirs.goto(page.url());
    await expectFiltered(theirs);
    await other.close();
  });
});

test.describe('a product', () => {
  test('shows what is known about it', async ({ page }) => {
    await page.goto('/product.html?id=MU-121');
    await expect(h1(page, 'Catch-All Litter Mat')).toBeVisible();
    await expect(page).toHaveTitle('Catch-All Litter Mat - MuShop');
    await expectText(
      page,
      'Mu Home',
      '$18.00',
      'In stock',
      'A mat that keeps the litter where it belongs.',
      '60 x 45 cm',
      'gray, green',
    );
    await expect(main(page)).not.toContainText(/weight|perhaps/i); // nobody knows its weight
    await expect(page.getByRole('button', { name: /^Picture/ })).toHaveCount(0); // there is only one
  });

  test('has a button for each picture if there are several', async ({ page }) => {
    await change(page, 'MU-301', { imageUrl: ['MU-301.svg', 'MU-302.svg'] });
    await page.goto('/product.html?id=MU-301');
    await expect(page.getByRole('button', { name: /^Picture/ })).toHaveCount(2);
    await expect(button(page, 'Picture 2').locator('img')).toHaveAttribute('src', /MU-302\.svg$/);
    const large = main(page).getByRole('img', { name: 'Morning Purr Brush', exact: true });
    for (const [name, file] of [
      ['Picture 2', /MU-302\.svg$/],
      ['Picture 1', /MU-301\.svg$/],
    ] as const) {
      await button(page, name).click();
      await expect(large).toHaveAttribute('src', file);
      await expect(page.getByRole('button', { name: /^Picture/, pressed: true })).toHaveAccessibleName(name);
    }
  });

  test('shows its weight if that is known', async ({ page }) => {
    await page.goto('/product.html?id=MU-202');
    await expect(main(page)).toContainText(/weight\W*4 kg/i);
    await expect(main(page)).not.toContainText(/colors/i);
  });

  test('says where it belongs, and leads there', async ({ page }) => {
    await page.goto('/product.html?id=MU-201');
    const path = page.getByRole('navigation', { name: 'You are here' }).getByRole('link');
    await expect(path).toHaveText(['Catalog', 'Food', 'Dry Food']);
    await expect(path.first()).toHaveAttribute('href', '/catalog.html');
    await expect(path.nth(1)).toHaveAttribute('href', '/category.html?category=Food');
    await path.last().click();
    await expect(h1(page, 'Dry Food')).toBeVisible();
  });

  test('belongs to "Other" if it is in no category', async ({ page }) => {
    await change(page, 'MU-301', { category: [' '] });
    const all = page.waitForResponse('**/api/catalogue?*');
    await page.goto('/product.html?id=MU-301');
    const path = page.getByRole('navigation', { name: 'You are here' }).getByRole('link');
    await expect(path).toHaveText(['Catalog', 'More', 'Other']);
    await (await all).finished();
    await expect(page.getByText('More like this')).toHaveCount(0); // it is the only one
    await path.last().click();
    await expectProducts(page, 'Morning Purr Brush');
  });

  test('has a square place for its picture, whatever the shape of the picture is', async ({ page }) => {
    const wide = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"/>';
    await page.route('**/images/MU-301.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', body: wide }));
    await page.goto('/product.html?id=MU-301');
    const picture = main(page).getByRole('img', { name: 'Morning Purr Brush' });
    await expect(picture).toHaveJSProperty('naturalWidth', 1200);
    const box = await picture.boundingBox();
    expect(box?.width).toBeGreaterThan(100);
    expect(box?.height).toBeCloseTo(box?.width ?? 0, 0);
  });

  test('has the cat in place of a picture if it has none', async ({ page }) => {
    await change(page, 'MU-301', { imageUrl: [] });
    await page.goto('/product.html?id=MU-301');
    await expect(main(page).getByRole('img', { name: 'Morning Purr Brush' })).toHaveAttribute('src', '/cat.svg');
  });

  test('says when only a few are left', async ({ page }) => {
    await page.goto('/product.html?id=MU-302');
    await expect(main(page).getByText('Only 2 left')).toBeVisible();
    await expect(addThis(page, 'Long Coat Slicker')).toBeEnabled();
  });

  for (const [qty, text] of [
    [5, 'Only 5 left'],
    [6, 'In stock'],
  ] as const)
    test(`says "${text}" when there are ${qty}`, async ({ page }) => {
      await change(page, 'MU-301', { qty });
      await page.goto('/product.html?id=MU-301');
      await expect(main(page).getByText(text)).toBeVisible();
    });

  test('cannot be bought when it is sold out', async ({ page }) => {
    await page.goto('/product.html?id=MU-162');
    await expect(h1(page, 'Picnic Placemat')).toBeVisible();
    await expect(main(page).getByText('Sold out', { exact: true })).toHaveCount(2); // in its facts and on the button
    await expect(addThis(page, 'Picnic Placemat')).toBeDisabled();
  });

  test('comes with four others, among them all of its category', async ({ page }) => {
    await page.goto('/product.html?id=MU-151'); // one of three bowls
    await expect(page.getByRole('heading', { level: 2, name: 'More like this' })).toBeVisible();
    await expect(link(page, 'Babbling Brook Fountain')).toBeVisible();
    await expect(link(page, 'Slow Snack Puzzle Bowl')).toBeVisible();
    await expect(link(page, 'Sunrise Timer Feeder')).toBeVisible(); // of the same department
    await expect(link(page, 'Low Tide Ceramic Bowl')).toHaveCount(0); // this one is on the page already
    await expect(prices(page)).toHaveCount(5); // its own and four more
  });

  test('is called "Product" until its name is there', async ({ page }) => {
    await away(page, /^\/api\/catalogue/);
    await page.goto('/product.html?id=MU-301');
    await expect(h1(page, 'Product')).toBeVisible();
    await expect(page).toHaveTitle('Product - MuShop');
  });

  test('that does not exist is no broken page, whatever its name is', async ({ page }) => {
    await page.goto('/product.html?id=constructor');
    await expect(h1(page, 'There is no such product')).toBeVisible();
    await expect(page.getByText('Perhaps it was here once. Our cat says that it knows nothing.')).toBeVisible();
  });
});

test.describe('adding to the cart', () => {
  test('works in a list, says so and leads to the cart', async ({ page }) => {
    await page.goto('/subcategory.html?category=Brushes');
    await expect(cartLink(page, 'Cart, empty')).toHaveText('Cart');
    await add(page, 'Morning Purr Brush').click();
    await expect(cartLink(page, 'Cart, 1 item')).toHaveText('Cart 1');
    const goOn = spoken(page, 'Morning Purr Brush is in your cart.').getByRole('link', { name: 'Go to the cart' });
    await expect(goOn).toHaveAttribute('aria-live', 'off'); // a screen reader says only the news
    await goOn.click();
    await expect(h1(page, 'Your cart')).toBeVisible();
    await expect(line(page, 'Morning Purr Brush').quantity).toHaveValue('1');
  });

  test('works on the page of a product', async ({ page }) => {
    await page.goto('/product.html?id=MU-301');
    await addThis(page, 'Morning Purr Brush').click();
    await expect(spoken(page, 'Morning Purr Brush is in your cart.')).toBeVisible();
    await expect(cartLink(page, 'Cart, 1 item')).toBeVisible();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 1 });
  });

  test('counts a held Enter key once', async ({ page }) => {
    await page.goto('/subcategory.html?category=Brushes');
    await add(page, 'Morning Purr Brush').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await add(page, 'Long Coat Slicker').click(); // One change comes after the other, so this is the last one.
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 1, 'MU-302': 1 });
  });

  test('counts every click, also two quick ones', async ({ page }) => {
    await page.goto('/subcategory.html?category=Brushes');
    await add(page, 'Morning Purr Brush').dblclick();
    await add(page, 'Long Coat Slicker').click();
    await expect(cartLink(page, 'Cart, 3 items')).toBeVisible();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 2, 'MU-302': 1 });
  });

  // The message comes up at the lower edge of the window, and that can be right under a finger.
  test('counts the second of two quick taps at the lower edge of the window', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/category.html');
    const button = add(page, 'Morning Purr Brush');
    await button.click({ trial: true }); // waits for the first moment, in which it takes no click
    await button.evaluate((button) => scrollBy(0, button.getBoundingClientRect().bottom - innerHeight + 25));
    const { x, y, width, height } = (await button.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    const place = [x + width / 2, y + height / 2] as const;
    await page.mouse.click(...place, { clickCount: 2, delay: 100 });
    const message = page.getByText('Morning Purr Brush is in your cart.');
    await expect(message).toBeVisible();
    const over = await message.boundingBox();
    expect(over?.y).toBeLessThan(place[1]); // or this test would prove nothing
    await expect(cartLink(page, 'Cart, 2 items')).toBeVisible();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 2 });
  });

  // The first click takes the message away, and below it can be the card of a product.
  test('leads to the cart with two quick clicks, even if another product is on its way', async ({ page }) => {
    const [first, second] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    const waits = [first.promise, second.promise];
    await page.route('**/api/cart', async (route) => {
      if (route.request().method() === 'POST') await waits.shift();
      await route.continue();
    });
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/category.html');
    await add(page, 'Morning Purr Brush').click();
    await add(page, 'Harbor Salmon Kibble').click();
    first.resolve();
    await clickAndStay(page, page.getByRole('link', { name: 'Go to the cart' }));
    await clickAgain(page);
    second.resolve();
    await expect(h1(page, 'Your cart')).toBeVisible();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-202': 1, 'MU-301': 1 });
  });

  test('says when the browser keeps no cookie, and so the cart stays empty', async ({ page }) => {
    await page.route('**/api/cart', (route) => route.fulfill({ json: [] }));
    await page.goto('/product.html?id=MU-301');
    await addThis(page, 'Morning Purr Brush').click();
    await expect(page.getByText('This browser does not keep the cookie of the shop.')).toBeVisible();
    await expect(cartLink(page, 'Cart, empty')).toBeVisible();
  });

  for (const [how, leave] of Object.entries({
    'a link': (page: Page) => page.getByRole('banner').getByRole('link', { name: 'About' }).click(),
    'the search': async (page: Page) => {
      await page.getByLabel('Search the shop').fill('brush');
      await page.getByLabel('Search the shop').press('Enter');
    },
  }))
    test(`is finished before ${how} leads to another page`, async ({ page }) => {
      const letGo = await holdBack(page, '**/api/cart', 'POST');
      await page.goto('/subcategory.html?category=Brushes');
      await add(page, 'Morning Purr Brush').click();
      await add(page, 'Long Coat Slicker').click();
      await leave(page);
      await expect(spoken(page, 'One moment ...')).toBeVisible();
      letGo();
      await expect(page).not.toHaveURL(/subcategory/);
      await expect(cartLink(page, 'Cart, 2 items')).toBeVisible();
      expect(await inCart(page)).toEqual({ 'MU-301': 1, 'MU-302': 1 });
    });

  test('goes on when somebody loads the page again before all of it is sent', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can be told to send slowly.');
    await page.goto('/subcategory.html?category=Brushes');
    await expect(cartLink(page, 'Cart, empty')).toBeVisible();
    const network = await page.context().newCDPSession(page);
    const slow = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: 300 }; // bytes in a second
    await network.send('Network.emulateNetworkConditions', slow);
    const sent = page.waitForRequest((r) => r.method() === 'POST');
    await add(page, 'Morning Purr Brush').click();
    await sent;
    await page.reload();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 1 });
  });

  test('holds up nobody who stays on the page', async ({ page }) => {
    await page.route('**/api/cart', (route) => {
      if (route.request().method() === 'GET') return route.continue(); // the others never get an answer
    });
    await page.goto('/subcategory.html?category=Brushes');
    await add(page, 'Morning Purr Brush').click();
    await expect(cartLink(page, 'Cart, 1 item')).toBeVisible(); // at once
    await add(page, 'Morning Purr Brush').click();
    await expect(cartLink(page, 'Cart, 2 items')).toBeVisible();
    await page.getByRole('link', { name: 'Skip to the content' }).press('Enter');
    await expect(page).toHaveURL(/#content$/);
  });

  // A screen reader says what is added to a status, and the same words again would add nothing.
  test('says so every time, also for the same product', async ({ page }) => {
    await page.goto('/product.html?id=MU-301');
    const news = await page.getByRole('status').evaluateHandle((status) => {
      const words: (string | null)[] = [];
      new MutationObserver((changes) => {
        for (const { addedNodes } of changes) words.push(...[...addedNodes].map((node) => node.textContent));
      }).observe(status, { childList: true, subtree: true });
      return words;
    });
    for (let times = 1; times <= 3; times++) {
      await addThis(page, 'Morning Purr Brush').click();
      await expect.poll(() => news.jsonValue()).toHaveLength(times);
    }
  });

  // If two calls about the cart were on their way at the same time, the older answer could be the last word.
  test('counts a click that is faster than the first answer about the cart', async ({ page }) => {
    let open = 0;
    let most = 0;
    const clicked = Promise.withResolvers<void>();
    await page.route(/\/api\/cart(\/|$)/, async (route) => {
      most = Math.max(most, ++open);
      await clicked.promise;
      const response = await route.fetch();
      open--;
      await route.fulfill({ response });
    });
    await page.goto('/subcategory.html?category=Brushes');
    await add(page, 'Morning Purr Brush').click();
    await expect(spoken(page, 'One moment ...')).toBeVisible();
    await expect(cartLink(page, 'Cart')).toHaveCount(2); // in the header and at the end, and nobody knows how many yet
    clicked.resolve();
    await expect(cartLink(page, 'Cart, 1 item')).toBeVisible();
    await expect(spoken(page, 'Morning Purr Brush is in your cart.')).toBeVisible();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 1 });
    expect(most).toBe(1);
  });
});

test.describe('the message about a product that was added', () => {
  const message = (page: Page) => page.getByText('Morning Purr Brush is in your cart.');

  // As soon as the page is ready, time stands still, and only a test lets it pass.
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: '2026-12-25T10:00:00' });
    await page.goto('/subcategory.html?category=Brushes');
    await expect(cartLink(page, 'Cart, empty')).toBeVisible();
    await expect(add(page, 'Morning Purr Brush')).toBeEnabled();
    await page.clock.pauseAt('2026-12-25T11:00:00');
    await add(page, 'Morning Purr Brush').click();
    await expect(message(page)).toBeVisible();
    await page.mouse.move(0, 0); // on a phone the message comes up where the button was
  });

  test('goes away after six seconds', async ({ page }) => {
    await page.clock.runFor(5000);
    await expect(message(page)).toBeVisible();
    await page.clock.runFor(2000);
    await expect(message(page)).toHaveCount(0);
  });

  test('stays while the pointer is on it', async ({ page }) => {
    await message(page).hover();
    await page.clock.runFor(10_000);
    await expect(message(page)).toBeVisible();
    await page.mouse.move(0, 0);
    await page.clock.runFor(10_000);
    await expect(message(page)).toHaveCount(0);
  });

  test('stays while the focus is on it', async ({ page }) => {
    const way = page.getByRole('link', { name: 'Go to the cart' });
    await way.focus();
    await page.clock.runFor(10_000);
    await expect(message(page)).toBeVisible();
    await way.blur();
    await page.clock.runFor(10_000);
    await expect(message(page)).toHaveCount(0);
  });

  test('stays while the focus is on it, even if the pointer comes and goes', async ({ page }) => {
    await page.getByRole('link', { name: 'Go to the cart' }).focus();
    await message(page).hover();
    await page.mouse.move(0, 0);
    await page.clock.runFor(10_000);
    await expect(message(page)).toBeVisible();
  });
});

/** The controls of a product in the cart. Their names say which product they are for. */
const line = (page: Page, title: string) => ({
  less: button(page, `One less: ${title}`),
  more: button(page, `One more: ${title}`),
  quantity: page.getByRole('spinbutton', { name: `Quantity: ${title}` }),
  remove: button(page, `Remove ${title}`),
});

test.describe('the cart', () => {
  const brush = (page: Page) => line(page, 'Morning Purr Brush');

  test('says when it is empty, and leads to the catalog', async ({ page }) => {
    await page.goto('/cart.html');
    await expect(h1(page, 'Your cart')).toBeVisible();
    await expect(page.getByText('Your cart is empty.')).toBeVisible();
    await expect(main(page).locator('img')).toHaveAttribute('src', '/bag.svg');
    await link(page, 'See the catalog').click();
    await expect(h1(page, 'Catalog')).toBeVisible();
  });

  test('has sums to the cent and the shipping on top', async ({ page }) => {
    await putIntoCart(page, 'MU-301', 3);
    await putIntoCart(page, 'MU-131', 2); // 16.9 * 100 is a little less than 1690
    await page.goto('/cart.html');
    await expect(link(page, 'Morning Purr Brush')).toHaveAttribute('href', '/product.html?id=MU-301');
    await expect(main(page).locator('img').first()).toHaveAttribute('src', /\/MU-301\.svg$/);
    await expect(main(page)).toContainText(inOrder('$9.40 $28.20'));
    await expect(main(page)).toContainText(inOrder('$16.90 $33.80'));
    await expect(main(page)).toContainText(inOrder('Products $62.00 Shipping $4.99 Total $66.99'));
  });

  test('changes with "One more" and "One less"', async ({ page }) => {
    await putIntoCart(page, 'MU-301', 2);
    await page.goto('/cart.html');
    await brush(page).more.click();
    await expect(brush(page).quantity).toHaveValue('3');
    await expect(main(page)).toContainText(inOrder('Products $28.20 Shipping $4.99 Total $33.19'));
    await expect(spoken(page, 'Total')).toHaveText('Total $33.19'); // only this one of the three sums
    await expect(cartLink(page, 'Cart, 3 items')).toBeVisible();
    await brush(page).less.click();
    await brush(page).less.click();
    await expect(brush(page).quantity).toHaveValue('1');
    await expect(main(page)).toContainText(inOrder('Products $9.40 Shipping $4.99 Total $14.39'));
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 1 });
  });

  test('takes a number that is typed', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await page.goto('/cart.html');
    await brush(page).quantity.fill('12');
    await brush(page).quantity.press('Tab');
    await expect(main(page)).toContainText(inOrder('Products $112.80 Shipping $4.99 Total $117.79'));
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 12 });
    await brush(page).quantity.fill('1');
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 1 });
  });

  test('counts all quick clicks on "One more", even if the shop is slow', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    const clicked = Promise.withResolvers<void>();
    let calls = 0;
    await page.route('**/api/cart/update', async (route) => {
      calls++;
      await clicked.promise; // the first answer comes after the last click
      await route.continue();
    });
    await page.goto('/cart.html');
    for (let i = 0; i < 5; i++) await brush(page).more.click();
    await expect(brush(page).quantity).toHaveValue('6');
    clicked.resolve();
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 6 });
    await expect(brush(page).quantity).toHaveValue('6');
    expect(calls).toBe(2); // for the first click and for the last one
  });

  test('takes at most 99 of a product', async ({ page }) => {
    await putIntoCart(page, 'MU-301', 98);
    await page.route('**/api/cart/update', () => {}); // no answer that could correct the page
    await page.goto('/cart.html');
    await expect(brush(page).more).toBeEnabled();
    for (let i = 0; i < 2; i++) {
      await brush(page).more.press('Enter');
      await expect(brush(page).quantity).toHaveValue('99');
      await expect(brush(page).more).toBeDisabled(); // a screen reader says it
      await expect(brush(page).more).toBeFocused(); // so the keyboard can go on from there
    }
  });

  test('says when there are fewer than wanted', async ({ page }) => {
    await putIntoCart(page, 'MU-142', 15); // as many as there are
    await page.goto('/cart.html');
    await expect(main(page)).toContainText('$39.95 each');
    await expect(main(page)).not.toContainText(/left|stock/);
    await line(page, 'Babbling Brook Fountain').more.click();
    await expect(spoken(page, 'Only 15 left')).toBeVisible();
  });

  test('makes 99 of a larger number that is typed', async ({ page }) => {
    await putIntoCart(page, 'MU-301', 2);
    await page.goto('/cart.html');
    await expect(brush(page).quantity).toHaveAttribute('min', '1');
    await expect(brush(page).quantity).toHaveAttribute('max', '99');
    await brush(page).quantity.fill('150');
    await expect(brush(page).quantity).toHaveValue('99');
    await expect.poll(() => inCart(page)).toEqual({ 'MU-301': 99 });
  });

  test('keeps a product when its number is empty or zero, or when one less would be none', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await page.goto('/cart.html');
    for (const typed of ['0', '']) {
      await brush(page).quantity.fill(typed);
      await expect(brush(page).quantity).toHaveValue(typed); // somebody may go on typing
      await brush(page).quantity.press('Tab');
      await expect(brush(page).quantity).toHaveValue('1');
    }
    await brush(page).less.press('Enter');
    await expect(brush(page).quantity).toHaveValue('1');
    await expect(brush(page).less).toBeFocused();
    await expect(brush(page).less).toBeDisabled(); // a screen reader says it
    await page.reload();
    await expect(brush(page).quantity).toHaveValue('1');
  });

  test('lets go of one product and keeps the others', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await putIntoCart(page, 'MU-312');
    await page.goto('/cart.html');
    await brush(page).remove.click();
    await expect(brush(page).remove).toHaveCount(0);
    await expect(spoken(page, 'Morning Purr Brush is out of your cart.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to the cart' })).toHaveCount(0); // here it leads nowhere
    await expect(line(page, 'Patient Steel Comb').remove).toBeVisible();
    await expect(main(page)).toContainText(inOrder('Products $7.70 Shipping $4.99 Total $12.69'));
    await expect.poll(() => inCart(page)).toEqual({ 'MU-312': 1 });
  });

  // The next product moves up, so the second click is at its button.
  test('lets go of a product at once, also if the shop is slow', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await putIntoCart(page, 'MU-312');
    await page.goto('/cart.html');
    const letGo = await holdBack(page, '**/api/cart/*', 'DELETE');
    await brush(page).remove.click();
    await expect(brush(page).remove).toHaveCount(0);
    await expect(cartLink(page, 'Cart, 1 item')).toBeVisible();
    letGo();
    await expect(spoken(page, 'Morning Purr Brush is out of your cart.')).toBeVisible();
  });

  test('lets go of only one product after two quick clicks', async ({ page }) => {
    for (const id of ['MU-301', 'MU-312', 'MU-151']) await putIntoCart(page, id);
    await page.setViewportSize({ width: 1280, height: 1000 }); // everything fits, so nothing scrolls
    await page.goto('/cart.html');
    await clickAndStay(page, brush(page).remove);
    await expect(brush(page).remove).toHaveCount(0);
    await clickAgain(page);
    await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(2);
    await expect.poll(() => inCart(page)).toEqual({ 'MU-312': 1, 'MU-151': 1 });
  });

  test('does not jump to its top when a button "Remove" far down is clicked', async ({ page }) => {
    for (const id of ['MU-101', 'MU-102', 'MU-111', 'MU-112', 'MU-121', 'MU-301']) await putIntoCart(page, id);
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/cart.html');
    await brush(page).remove.click({ trial: true }); // goes there and waits for the first moment
    const place = () => page.evaluate(() => scrollY);
    const before = await place();
    expect(before).toBeGreaterThan(300);
    await brush(page).remove.click();
    await expect(cartLink(page, 'Cart, 5 items')).toBeVisible();
    expect(await place()).toBeGreaterThan(before - 250); // the page is shorter now
  });

  test('goes to its heading when a button "Remove" far down is pressed, so that the focus is in sight', async ({
    page,
  }) => {
    for (const id of ['MU-101', 'MU-102', 'MU-111', 'MU-112', 'MU-121', 'MU-301']) await putIntoCart(page, id);
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/cart.html');
    await brush(page).remove.press('Enter');
    await expect(h1(page, 'Your cart')).toBeFocused();
    await expect(h1(page, 'Your cart')).toBeInViewport();
  });

  test('gives the focus to its heading when a button "Remove" goes away', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await putIntoCart(page, 'MU-312');
    await page.goto('/cart.html');
    expect(await pressWhileReading(brush(page).remove)).toBe(false); // or a screen reader keeps the buttons of the line
    await expect(brush(page).remove).toHaveCount(0);
    await expectToGoOnAt(h1(page, 'Your cart'));
  });

  // As in Safari.
  test('gives the focus to its heading also if a button gets none from a click', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await page.goto('/cart.html');
    await expect(brush(page).remove).toBeVisible();
    await page.evaluate(() => addEventListener('mousedown', (event) => event.preventDefault()));
    await brush(page).remove.click();
    await expectToGoOnAt(h1(page, 'Your cart'));
  });

  test('is empty when the last product is removed', async ({ page }) => {
    await putIntoCart(page, 'MU-301', 3);
    await page.goto('/cart.html');
    await brush(page).remove.click();
    await expect(page.getByText('Your cart is empty.')).toBeVisible();
    await expect(spoken(page, 'Morning Purr Brush is out of your cart.')).toBeVisible();
    await expect(cartLink(page, 'Cart, empty')).toBeVisible();
    await expect.poll(() => inCart(page)).toEqual({});
  });

  // After an answer 204 a browser stays where it is, as if somebody had stopped it.
  test('says no longer "One moment ..." if the page behind a link does not come', async ({ page }) => {
    await putIntoCart(page, 'MU-301');
    await page.route('**/about.html', (route) => route.fulfill({ status: 204 }));
    await page.goto('/cart.html');
    const letGo = await holdBack(page, '**/api/cart/update');
    await brush(page).more.click();
    await page.getByRole('banner').getByRole('link', { name: 'About' }).click();
    await expect(spoken(page, 'One moment ...')).toBeVisible();
    const leaving = page.waitForRequest('**/about.html');
    letGo();
    await leaving;
    await expect(spoken(page, 'One moment ...')).toHaveCount(0);
  });

  test('has free shipping from exactly $10,000', async ({ page }) => {
    await putIntoCart(page, 'MU-141', 99); // $6,336.00
    await putIntoCart(page, 'MU-142', 80); // $3,196.00
    await putIntoCart(page, 'MU-221', 12); // $432.00
    await page.goto('/cart.html');
    await expect(main(page)).toContainText(
      /Products[^$]*\$9,?964\.00[^$]*Shipping[^$]*\$4\.99[^$]*Total[^$]*\$9,?968\.99/,
    );
    await line(page, 'Just Duck Dry Food').more.click();
    await expect(main(page)).toContainText(
      /Products[^$]*\$10,?000\.00\s*Shipping\W*(free|\$0\.00)\s*Total[^$]*\$10,?000\.00/i,
    );
  });

  test('is read again when somebody comes back from another tab', async ({ page }) => {
    await page.goto('/about.html');
    await expect(cartLink(page, 'Cart, empty')).toBeVisible();
    await putIntoCart(page, 'MU-301', 2); // in the other tab
    // While they are tested, all tabs are in front, so the events have to do.
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      window.dispatchEvent(new Event('focus'));
    });
    await expect(cartLink(page, 'Cart, 2 items')).toBeVisible();
  });

  test('says when the shop no longer has a product, which can only be removed', async ({ page }) => {
    await changeProducts(page, (all) => all.filter((p) => p.id !== 'MU-301'));
    await putIntoCart(page, 'MU-301');
    await page.goto('/cart.html');
    await expect(page.getByText('This product is gone')).toBeVisible();
    await expect(main(page).locator('img')).toHaveAttribute('src', '/cat.svg');
    await expect(main(page)).not.toContainText('each');
    await expect(page.getByRole('button', { name: /^One (more|less)/ })).toHaveCount(0);
    await page.getByRole('button', { name: /^Remove/ }).click();
    await expect(page.getByText('Your cart is empty.')).toBeVisible();
    await expect(spoken(page, 'It is out of your cart.')).toBeVisible();
  });
});

test.describe('the checkout', () => {
  const hint = (page: Page) => page.getByText('First save an address and choose a card.');

  test('has nothing to order when the cart is empty', async ({ page }) => {
    await customer(page, 'address and card');
    await page.goto('/checkout.html');
    await expect(page.getByText('Your cart is empty.')).toBeVisible();
    await expect(main(page).locator('img')).toHaveAttribute('src', '/bag.svg');
    await expect(link(page, 'See the catalog')).toHaveAttribute('href', '/catalog.html');
  });

  test('shows what is ordered and what it costs', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301', 2);
    await putIntoCart(page, 'MU-312');
    await page.goto('/checkout.html');
    await expect(h1(page, 'Checkout')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Your order' })).toBeVisible();
    await expectText(page, /2 x Morning Purr Brush\s*\$18\.80/, /1 x Patient Steel Comb\s*\$7\.70/, '$31.49');
  });

  test('waits for an address and a card', async ({ page }) => {
    await customer(page);
    await putIntoCart(page, 'MU-301');
    await page.goto('/checkout.html');
    await expect(hint(page)).toBeVisible();
    await expect(button(page, 'Place the order')).toBeDisabled();

    await page.getByRole('radio', { name: 'Test card ending in 4242, accepted' }).check();
    await button(page, 'Use this card').click();
    await expect(button(page, 'Change the card')).toBeVisible();
    await expect(button(page, 'Place the order')).toBeDisabled();

    for (const name of ['House number', 'Street', 'City', 'Postal code', 'Country'])
      await page.getByLabel(name).fill('9');
    await button(page, 'Save the address').click();
    await expect(button(page, 'Place the order')).toBeEnabled();
    await expect(hint(page)).toBeHidden();
  });

  test('asks for nothing as long as it does not know what is there', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    const letGo = await holdBack(page, '**/api/address');
    await page.goto('/checkout.html');
    await expect(button(page, 'Change the card')).toBeVisible();
    await expect(button(page, 'Place the order')).toBeDisabled();
    await expect(hint(page)).toHaveCount(0);
    letGo();
    await expect(button(page, 'Place the order')).toBeEnabled();
  });

  test('waits while the address or the card is being changed', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.goto('/checkout.html');
    await expect(button(page, 'Place the order')).toBeEnabled();
    await button(page, 'Change the address').click();
    await expect(button(page, 'Place the order')).toBeDisabled();
    await expect(hint(page)).toBeVisible();
    await button(page, 'Cancel').click();
    await expect(button(page, 'Place the order')).toBeEnabled();
    await button(page, 'Change the card').click();
    await expect(button(page, 'Place the order')).toBeDisabled();
    await expect(hint(page)).toBeVisible();
  });

  test('orders nothing if the cart is no longer the one on the page', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.goto('/checkout.html');
    await expect(main(page)).toContainText('$14.39');
    await putIntoCart(page, 'MU-301'); // one more, in another tab
    await button(page, 'Place the order').press('Enter');
    await expect(spoken(page, 'Your cart has just changed. Please look at it once more.')).toBeVisible();
    await expectText(page, '2 x Morning Purr Brush', '$23.79');
    await expect(button(page, 'Place the order')).toBeFocused();
    expect(await (await page.request.get('/api/orders')).json()).toEqual([]);
    await button(page, 'Place the order').click();
    await expect(page).toHaveURL(/\/orders\.html\?id=/);
  });

  test('does not mind in which order the products come', async ({ page }) => {
    await customer(page, 'address and card');
    for (const id of ['MU-301', 'MU-312']) await putIntoCart(page, id);
    await page.goto('/checkout.html');
    await expect(button(page, 'Place the order')).toBeEnabled();
    await page.route('**/api/cart', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      await route.fulfill({ response, json: (await response.json()).reverse() });
    });
    await button(page, 'Place the order').click();
    await expect(page).toHaveURL(/\/orders\.html\?id=/);
  });

  // The words come above the button, and the lines that are gone were above it, too. So it can be at the same place again.
  test('orders nothing with the second of two quick clicks', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.goto('/checkout.html');
    await expect(main(page)).toContainText('$14.39');
    await putIntoCart(page, 'MU-301'); // in another tab
    await clickAndStay(page, button(page, 'Place the order'));
    await expect(page.getByText('Your cart has just changed.')).toBeVisible();
    await expect(button(page, 'Place the order')).toBeInViewport();
    const { x, y, width, height } = (await button(page, 'Place the order').boundingBox()) as DOMRect;
    await page.mouse.move(x + width / 2, y + height / 2);
    await clickAgain(page);
    await button(page, 'Change the card').press('Enter'); // only when an order is on its way, this has to wait
    await expect(page.getByRole('radio')).toHaveCount(2);
    expect(await (await page.request.get('/api/orders')).json()).toEqual([]);
  });

  // Before the page orders, it looks whether the cart is still the same.
  for (const [url, method] of [
    ['**/api/cart', 'GET'],
    ['**/api/orders', 'POST'],
  ] as const)
    test(`makes the order before a link leads to another page, even if ${method} ${url} is slow`, async ({ page }) => {
      await customer(page, 'address and card');
      await putIntoCart(page, 'MU-301');
      await page.goto('/checkout.html');
      await expect(button(page, 'Place the order')).toBeEnabled();
      const letGo = await holdBack(page, url, method);
      await button(page, 'Place the order').click();
      await page.getByRole('banner').getByRole('link', { name: 'About' }).click();
      await expect(spoken(page, 'One moment ...')).toBeVisible();
      letGo();
      await expect(page).toHaveURL('/about.html');
      await expect(cartLink(page, 'Cart, empty')).toBeVisible();
      expect(await (await page.request.get('/api/orders')).json()).toHaveLength(1);
    });

  // A browser that translates a page replaces its texts by its own.
  test('also changes on a page that the browser has translated', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.goto('/checkout.html');
    await expectText(page, '1 x Morning Purr Brush');
    await expect(button(page, 'Place the order')).toBeEnabled();
    await main(page).evaluate((main) => {
      const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      while (walker.nextNode()) texts.push(walker.currentNode as Text);
      for (const text of texts) {
        const translated = document.createElement('font');
        translated.textContent = text.data;
        text.replaceWith(translated);
      }
    });
    await putIntoCart(page, 'MU-301', 2);
    await button(page, 'Place the order').click();
    await expectText(page, 'Your cart has just changed.', '3 x Morning Purr Brush');
  });

  test('makes one order, however often somebody clicks', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    let orders = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/orders')) orders++;
    });
    // After an answer 204 a browser stays where it is, as if the next page took forever.
    await page.route('**/orders.html?*', (route) => route.fulfill({ status: 204 }));
    await page.goto('/checkout.html');
    const leaving = page.waitForRequest('**/orders.html?*');
    await button(page, 'Place the order').dblclick();
    await leaving;
    await button(page, 'Place the order').click();
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200))); // time to do it wrong
    await expect(button(page, 'Place the order')).toBeVisible(); // and not "Your cart is empty."
    expect(orders).toBe(1);
  });

  test('says nothing more to somebody who comes back from an order', async ({ page }) => {
    await page.clock.install();
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-301');
    await page.route('**/orders.html?*', (route) => route.fulfill({ status: 204 }));
    await page.goto('/checkout.html');
    // The end of it, because until then Safari's engine also ends the calls that this page makes.
    const stays = page.waitForEvent('requestfailed', (request) => request.url().includes('/orders.html?'));
    await button(page, 'Place the order').click();
    await stays;
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(page.getByText('Your cart is empty.')).toBeVisible();
    await page.clock.runFor(1000);
    await expect(spoken(page, 'One moment ...')).toHaveCount(0);
  });

  test('says when there is less of a product than wanted, and keeps the cart', async ({ page }) => {
    await customer(page, 'address and card');
    await putIntoCart(page, 'MU-302', 3);
    await page.goto('/checkout.html');
    await button(page, 'Place the order').click();
    await expect(page.getByText('Only 2 of Long Coat Slicker left. Lower the number in your cart.')).toBeVisible();
    await expect(cartLink(page, 'Cart, 3 items')).toBeVisible();
  });
});

// The API of the older shops answers a little differently, and the pages work with both.
test.describe('in an older shop', () => {
  test('the answer about a product that does not exist can be empty', async ({ page }) => {
    await page.route('**/api/catalogue/MU-999', (route) => route.fulfill({ body: '' }));
    await page.goto('/product.html?id=MU-999');
    await expect(h1(page, 'There is no such product')).toBeVisible();
  });

  test('a weight, a size or colors can be "0", which means that nobody knows them', async ({ page }) => {
    await change(page, 'MU-121', { weight: '0', product_size: '0', colors: '0' });
    await page.goto('/product.html?id=MU-121');
    await expect(main(page)).toContainText('In stock');
    await expect(main(page)).not.toContainText(/weight|size|colors/i);
  });

  test('a category can begin with a blank', async ({ page }) => {
    await change(page, 'MU-301', { category: [' Brushes'] });
    await page.goto('/subcategory.html?category=Brushes');
    await expectProducts(page, 'Morning Purr Brush', 'Long Coat Slicker');
  });

  test('a brand can end with a blank', async ({ page }) => {
    await change(page, 'MU-101', { brand: 'Mu Home ' });
    for (const brand of ['Mu+Home', 'Mu+Home+']) {
      await page.goto(`/category.html?brand=${brand}`);
      await expect(count(page, '8 of 30 products')).toBeVisible();
    }
  });
});

test.describe('somebody new buys something', () => {
  /** The whole way. The two functions are the hands, with a mouse or with a keyboard. */
  async function buy(
    page: Page,
    press: (control: Locator, key?: 'Space') => Promise<void>,
    write: (field: Locator, text: string) => Promise<void>,
  ) {
    await page.goto('/');
    await press(add(page, 'Morning Purr Brush'));
    await press(cartLink(page, 'Cart, 1 item'));
    await press(page.getByRole('link', { name: 'Go to checkout' }));

    const account = page.getByRole('form', { name: 'Create an account' });
    await write(account.getByLabel('First name', { exact: true }), 'Tom');
    await write(account.getByLabel('Last name', { exact: true }), 'Tabby');
    await write(account.getByLabel('User name', { exact: true }), `cat-${crypto.randomUUID().slice(0, 13)}`);
    await write(account.getByLabel('Password', { exact: true }), 'nine lives');
    await press(account.getByRole('button', { name: 'Create the account' }));

    await write(page.getByLabel('House number'), '9');
    await write(page.getByLabel('Street'), 'Lives Lane');
    await write(page.getByLabel('City'), 'Purrville');
    await write(page.getByLabel('Postal code'), '12345');
    await write(page.getByLabel('Country'), 'USA');
    await press(button(page, 'Save the address'));
    await press(page.getByRole('radio', { name: 'Test card ending in 4242, accepted' }), 'Space');
    await press(button(page, 'Use this card'));
    await press(button(page, 'Place the order'));

    await expect(page).toHaveURL(/\/orders\.html\?id=/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Order \w{5}-\w{5}$/);
    await expectText(
      page,
      'We are packing it.',
      'Morning Purr Brush',
      'Lives Lane',
      'Purrville',
      'Card ending in 4242',
      '$14.39',
    );
    await expect(cartLink(page, 'Cart, empty')).toBeVisible();
  }

  test('with the mouse', async ({ page }) => {
    await buy(
      page,
      (control) => control.click(),
      (field, text) => field.fill(text),
    );
  });

  /** A guess how often one has to press Tab to come from the focus to this control, below 0 if it is further up. */
  function stepsTo(wanted: Element) {
    const now = document.activeElement ?? document.body;
    const follows = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) > 0;
    const all = document.querySelectorAll('a, button:enabled, input:enabled, select:enabled');
    const controls = [...all].filter((c) => c.checkVisibility());
    const on = controls.filter((c) => follows(now, c) && !follows(wanted, c));
    const back = controls.filter((c) => follows(c, now) && !follows(c, wanted));
    return on.length - back.length;
  }

  test('with the keyboard alone', async ({ page, tab }) => {
    test.slow(); // it presses Tab some hundred times

    /** Presses Tab, or Shift and Tab to go back, until the focus is on this control. */
    async function tabTo(control: Locator) {
      await expect(control).toBeEnabled();
      for (let tries = 0; tries < 10; tries++) {
        const steps = await control.evaluate(stepsTo);
        for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps < 0 ? `Shift+${tab}` : tab);
        if (!steps) break;
      }
      await expect(control, 'can be reached with the Tab key').toBeFocused();
      await expect(control, 'has a ring around it then').toHaveCSS('outline-style', 'solid');
    }

    await buy(
      page,
      async (control, key) => {
        await tabTo(control);
        await page.keyboard.press(key ?? 'Enter');
      },
      async (field, text) => {
        await tabTo(field);
        await page.keyboard.type(text);
      },
    );
  });
});
