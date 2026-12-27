// The drawing on the About page: what it says, that its words have room, and that nobody has to watch it move.
import type { Page } from '@playwright/test';
import { expect, expectNoBarrier, test } from './shop.ts';

/** The ways that each of the four steps takes. */
const stories = {
  'A person shops': [['you-api'], ['api-pages'], ['api-catalog', 'api-cart', 'api-customer'], ['api-order']],
  'An AI assistant shops': [['assistant-api'], ['api-catalog'], ['api-cart'], ['you-api', 'api-order']],
  'The helper answers': [['you-api'], ['api-agent'], ['agent-api', 'api-catalog'], ['you-api, back']],
  'A service is away': [['api-cart'], ['you-api, back'], ['api-catalog', 'api-customer', 'api-order'], []],
};
/** All ways, in the order of the drawing. */
const ways = [
  'you-api',
  'assistant-api',
  'api-pages',
  'api-catalog',
  'api-cart',
  'api-customer',
  'api-order',
  'agent-api',
  'api-agent',
];
const story = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
/** There are two plans of it, for a wide place and for a narrow one. Only one of them shows. */
const drawing = (page: Page) => page.getByRole('img', { name: /^The parts of the shop, and the ways between them\./ });

test.beforeEach(async ({ page }) => {
  await page.goto('/about.html');
  await expect(drawing(page)).toBeVisible();
});

test('every story has its steps in words, and their numbers in the drawing', async ({ page }) => {
  await expect(page.getByRole('group', { name: 'Follow a request' }).getByRole('radio')).toHaveCount(4);
  await expect(story(page, 'A person shops')).toBeChecked();
  for (const [name, steps] of Object.entries(stories)) {
    await story(page, name).check();
    await expect(page.locator('.steps ol').filter({ visible: true })).toHaveCount(1);
    await expect(page.locator('.steps li').filter({ visible: true })).toHaveCount(4);
    const numbers = steps.flatMap((step, i) => step.map(() => `${i + 1}`));
    expect((await drawing(page).locator('.number').allTextContents()).sort(), name).toEqual(numbers);
  }
});

test('the points go along the ways of their steps, in turn', async ({ page }) => {
  for (const [name, steps] of Object.entries(stories)) {
    await story(page, name).check();
    const seen = await drawing(page).evaluate((svg, ways) => {
      const steps: string[][] = [[], [], [], []];
      const lines = [...svg.querySelectorAll<SVGPathElement>('.way path:first-child')];
      for (const point of svg.querySelectorAll('.traveler')) {
        const [moving] = point.getAnimations() as [Animation];
        const turn = Math.round(Number(moving.effect?.getTiming().delay) / 100) / 16; // each has 1.6 seconds
        moving.pause();
        /** Whether the point shows there, so many milliseconds after its turn has begun. */
        const isAt = (line: SVGPathElement, length: number, time: number) => {
          moving.currentTime = turn * 1600 + time;
          const place = line.getPointAtLength(length).matrixTransform(line.getScreenCTM() ?? undefined);
          const { x, y, width, height } = point.getBoundingClientRect();
          const far = Math.hypot(x + width / 2 - place.x, y + height / 2 - place.y);
          return far < 5 && getComputedStyle(point).opacity === '1';
        };
        lines.forEach((line, i) => {
          const end = line.getTotalLength();
          if (isAt(line, 0, 0) && isAt(line, end, 1340)) steps[turn]?.push(`${ways[i]}`);
          if (isAt(line, end, 0) && isAt(line, 0, 1340)) steps[turn]?.push(`${ways[i]}, back`);
        });
      }
      const marked = ways.filter((_, i) => lines[i]?.closest('.on, .away'));
      return { steps, marked };
    }, ways);
    expect(seen.steps, name).toEqual(steps);
    const taken = new Set(steps.flat().map((way) => way.replace(', back', '')));
    expect(seen.marked, name).toEqual(ways.filter((way) => taken.has(way)));
  }
});

test('every way leads from one of its parts to the other', async ({ page }) => {
  const names: Record<string, string> = {
    you: 'You',
    assistant: 'AI assistants',
    api: 'MuShop API',
    pages: 'Storefront',
    catalog: 'Catalog',
    cart: 'Cart',
    customer: 'Customer',
    order: 'Order',
    agent: 'AI agent',
  };
  const ends = ways.map((way) => way.split('-').map((part) => names[part] ?? part));
  const found = await drawing(page).evaluate((svg) => {
    const parts = [...svg.querySelectorAll('.api, .part')];
    return [...svg.querySelectorAll<SVGPathElement>('.way path:first-child')].map((line) =>
      [0, line.getTotalLength()].map((length) => {
        const { x, y } = line.getPointAtLength(length).matrixTransform(line.getScreenCTM() ?? undefined);
        const there = parts.find((part) => {
          const { left, right, top, bottom } = part.getBoundingClientRect();
          return x > left - 3 && x < right + 3 && y > top - 3 && y < bottom + 3;
        });
        return there?.querySelector('.name')?.textContent;
      }),
    );
  });
  expect(found).toEqual(ends);
});

test('the arrow keys go from story to story, and nothing else on the page moves', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 }); // Here some stories need more lines than others.
  const below = page.getByRole('heading', { name: 'What it shows' });
  const before = await below.boundingBox();
  await story(page, 'A person shops').focus();
  for (const name of Object.keys(stories).slice(1)) {
    await page.keyboard.press('ArrowRight');
    await expect(story(page, name)).toBeChecked();
    expect(await below.boundingBox(), name).toEqual(before);
  }
});

test('the drawing says which service does not answer', async ({ page }) => {
  await expect(drawing(page)).not.toContainText('does not answer');
  await story(page, 'A service is away').check();
  await expect(drawing(page).locator('.part', { hasText: 'does not answer' })).toContainText('Cart');
});

for (const width of [320, 390, 768, 1024, 1280])
  test(`the words in the drawing have room in a window of ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const name of Object.keys(stories)) {
      await story(page, name).check();
      const outside = await drawing(page).evaluate((svg) =>
        [...svg.querySelectorAll('.part, .api, .label')].flatMap((group) => {
          const box = group.querySelector('rect')?.getBoundingClientRect() ?? new DOMRect();
          return [...group.querySelectorAll('text')]
            .filter((text) => {
              const { left, right } = text.getBoundingClientRect();
              return left < box.left + 2 || right > box.right - 2;
            })
            .map((text) => text.textContent);
        }),
      );
      expect(outside, name).toEqual([]);
    }
  });

test('a point goes along the ways until somebody stops it', async ({ page }) => {
  const point = drawing(page).locator('.traveler').first();
  const place = () => point.evaluate((one) => JSON.stringify(one.getBoundingClientRect()));
  await expect(point).toHaveCSS('opacity', '1');
  const before = await place();
  await expect.poll(place).not.toBe(before);
  await expect(point).toHaveCSS('opacity', '0'); // the turn of the next step
  await page.getByRole('button', { name: 'Stop the movement' }).click();
  await expect(drawing(page).locator('.traveler')).toHaveCount(0);
  await story(page, 'The helper answers').check();
  await expect(drawing(page).locator('.traveler')).toHaveCount(0);
  await page.getByRole('button', { name: 'Let it move' }).click();
  await expect(drawing(page).locator('.traveler')).not.toHaveCount(0);
});

for (const [who, media] of [
  ['who wants no movement', { reducedMotion: 'reduce' }],
  ['who prints the page', { media: 'print' }],
] as const)
  test(`nothing moves for somebody ${who}`, async ({ page }) => {
    await page.emulateMedia(media);
    await expect(drawing(page)).toBeVisible();
    for (const point of await drawing(page).locator('.traveler').all()) await expect(point).toBeHidden();
    await expect(page.getByRole('button', { name: 'Stop the movement' })).toBeHidden();
  });

test('the story of a service that is away has no barrier, light or dark', async ({ page }) => {
  await story(page, 'A service is away').check();
  await expectNoBarrier(page);
});
