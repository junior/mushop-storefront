// The chat with the helper. In most tests an agent answers whose words the test writes, one step after the other. In the
// others the rules answer that are built into the API.
import type { Locator, Page } from '@playwright/test';
import {
  away,
  button,
  clickAgain,
  clickAndStay,
  customer,
  expect,
  expectNoBarrier,
  h1,
  holdBack,
  main,
  putIntoCart,
  settings,
  spoken,
  stretchMoments,
  test,
} from './shop.ts';

declare global {
  interface Window {
    /** The last question of this page, and how the answer gets into it. */
    agent: { asked: Question[]; stopped: boolean; write: (text: string) => void; end: () => void };
  }
}
interface Question extends Record<string, unknown> {
  threadId: string;
  messages: { id: string; role: string; content: string }[];
}

/** Takes the place of the API when the page asks the helper. A real agent would need a model. */
async function pretend(page: Page) {
  await settings(page, { chat: 'agent' });
  await page.addInitScript(() => {
    const real = window.fetch;
    const nobody = () => {
      throw new Error('Nobody has asked.');
    };
    const agent: Window['agent'] = { asked: [], stopped: false, write: nobody, end: nobody };
    window.agent = agent;
    window.fetch = async (address, request) => {
      if (!String(address).endsWith('/api/helper')) return real(address, request);
      agent.asked.push(JSON.parse(String(request?.body)));
      const body = new ReadableStream({
        start(stream) {
          agent.write = (text) => {
            // A network can cut it anywhere, also in the middle of a letter.
            for (const byte of new TextEncoder().encode(text)) stream.enqueue(Uint8Array.of(byte));
          };
          agent.end = () => stream.close();
          request?.signal?.addEventListener('abort', () => {
            agent.stopped = true;
            stream.error(request.signal?.reason);
          });
        },
        cancel() {
          agent.stopped = true;
        },
      });
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
    };
  });
  const write = (text: string) => page.evaluate((text) => window.agent.write(text), text);
  return {
    asked: () => page.evaluate(() => window.agent.asked),
    stopped: () => page.evaluate(() => window.agent.stopped),
    write,
    say: (...steps: object[]) => write(steps.map((step) => `data: ${JSON.stringify(step)}\n\n`).join('')),
    end: () => page.evaluate(() => window.agent.end()),
  };
}

const words = (delta: string, messageId = 'answer') => ({ type: 'TEXT_MESSAGE_CHUNK', messageId, delta });
const done = { type: 'RUN_FINISHED', outcome: { type: 'success' } };
const asleep = { type: 'RUN_ERROR', message: 'The model is asleep.' };

/** Under this name the tab keeps the talk. */
const key = 'mushop-talk-1';

/** Here the panel stands beside the page. */
const large = { width: 1280, height: 720 };
/** And here over it. */
const small = { width: 1024, height: 700 };
const sizes = { 'a large window': large, 'a small window': small };

const panel = (page: Page) => page.getByRole('dialog', { name: "The shop's helper" });
const talk = (page: Page) => panel(page).getByRole('region', { name: 'The talk with the helper' });
const questions = (page: Page) => talk(page).getByRole('heading', { level: 3 });
const field = (page: Page) => panel(page).getByLabel('Your question');
const opener = (page: Page) => button(page, 'Ask the helper');
const problem = (page: Page) => panel(page).locator('.problem');
const isModal = (page: Page) => panel(page).evaluate((dialog) => dialog.matches(':modal'));

async function open(page: Page) {
  await opener(page).click();
  await expect(panel(page)).toBeVisible();
}

async function ask(page: Page, question: string) {
  const before = await questions(page).count();
  await field(page).fill(question);
  await field(page).press('Enter');
  await expect(questions(page).nth(before)).toHaveText(`You: ${question}`);
}

/** Goes back there from the field with the Tab key. In Firefox a focus that comes from a script is not that of a keyboard. */
async function tabTo(page: Page, control: Locator) {
  const isThere = () => control.evaluate((one) => one === document.activeElement);
  await field(page).focus();
  for (let i = 0; i < 20 && !(await isThere()); i++) await page.keyboard.press('Shift+Tab');
  await expect(control).toBeFocused();
}

/** The answer is complete: the next question can go. */
const expectAnswer = async (page: Page, ...texts: string[]) => {
  await expect(button(page, 'Stop')).toHaveCount(0);
  for (const text of texts) await expect(talk(page)).toContainText(text);
};

/** Lines that nobody can mix up. */
const lines = (from: number) => Array.from({ length: 40 }, (_, i) => `Line ${from + i}.`).join('\n');

/** Another window, as when somebody turns a phone. Safari tells the page of it some time later. */
async function resize(page: Page, size: { width: number; height: number }) {
  const heard = await page.evaluateHandle(() => ({
    after: new Promise((done) => {
      addEventListener('resize', () => requestAnimationFrame(() => setTimeout(done)), { once: true });
    }),
  }));
  await page.setViewportSize(size);
  await heard.evaluate(({ after }) => after);
}

/** Browsers hold a place by themselves when something above it changes. Older ones do not. */
const holdNothing = (page: Page) =>
  panel(page).evaluate((panel) => {
    for (const box of [panel, panel.querySelector<HTMLElement>('.talk')])
      box?.style.setProperty('overflow-anchor', 'none');
  });

/** Scrolls all that the box with the talk holds, by hand. Safari tells the page of it some time later. */
const scroll = (page: Page, by: number) =>
  talk(page).evaluate((talk, by) => {
    const box = getComputedStyle(talk).overflowY === 'visible' ? talk.closest('dialog') : talk;
    const before = box?.scrollTop;
    const heard = new Promise((done) => box?.addEventListener('scroll', () => setTimeout(done), { once: true }));
    if (box) box.scrollTop += by;
    return box?.scrollTop === before || heard;
  }, by);

/** Scrolls until this line stands at the top. */
const readOn = async (page: Page, line: string) => {
  const scrollThere = async () => {
    const below = await talk(page)
      .getByText(line)
      .evaluate((line) => {
        const talk = line.closest('.talk');
        const box = talk && getComputedStyle(talk).overflowY === 'visible' ? talk.closest('dialog') : talk;
        return line.getBoundingClientRect().top - (box?.getBoundingClientRect().top ?? 0);
      });
    await scroll(page, below);
  };
  await scrollThere();
  await scrollThere(); // The products can come right after the first time, before the browser tells that it has scrolled.
};

/** The first line that is in sight is this one, and it stands so many pixels below the top. */
const expectToRead = (page: Page, words: string, pixels = 0) =>
  expect(async () => {
    const [line, below] = await talk(page).evaluate((talk) => {
      const box = getComputedStyle(talk).overflowY === 'visible' ? talk.closest('dialog') : talk;
      const top = box?.getBoundingClientRect().top ?? 0;
      const lines = [...talk.querySelectorAll('h3, .piece')];
      const line = lines.find((one) => one.getBoundingClientRect().bottom > top + 2);
      return [line?.textContent, (line?.getBoundingClientRect().top ?? 0) - top] as const;
    });
    expect(line).toContain(words);
    expect(Math.abs(below - pixels)).toBeLessThan(2); // Browsers round it.
  }).toPass({ timeout: 5000 });

/** What went wrong stands above the field, and a screen reader says it behind the words that have come. */
async function expectProblem(page: Page, why: string, before = '') {
  await expect(spoken(page, `${before} ${why}`.trim())).toHaveCount(1);
  await expect(problem(page)).toHaveText(why);
}

test.describe('the chat', () => {
  for (const answer of [{}, { helper: '/api/' }, { chat: '' }])
    test(`is not there if the API says only ${JSON.stringify(answer)}`, async ({ page }) => {
      await settings(page, answer);
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'See all 30 products' })).toBeVisible();
      await expect(opener(page)).toHaveCount(0);
      await expect(page.getByRole('complementary')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Skip to the helper' })).toHaveCount(0);
      await page.goto('/faq.html');
      await expect(main(page).locator('details')).toHaveCount(7);
      await expect(main(page)).not.toContainText(/helper/i);
    });

  test('is not there as long as the API does not answer', async ({ page }) => {
    await away(page, '/config');
    await page.goto('/about.html');
    await expect(main(page)).toContainText('microservices');
    await expect(opener(page)).toHaveCount(0);
  });

  for (const [chat, who] of Object.entries({
    rules: 'I am no AI, only a few rules',
    agent: 'An AI agent answers here, and it can be wrong. It gets everything that you write here.',
  }))
    test(`says who answers: ${chat}`, async ({ page }) => {
      await settings(page, { chat });
      await page.goto('/contacts.html');
      const cat = opener(page).locator('img');
      await expect.poll(() => cat.evaluate((cat: HTMLImageElement) => cat.naturalWidth)).toBeGreaterThan(0);
      await open(page);
      await expect(talk(page)).toContainText('Hello. What does your cat need?');
      await expect(talk(page)).toContainText(who);
      const not = chat === 'agent' ? 'Do not write a password, a card number or an address.' : '';
      await expect(field(page)).toHaveAccessibleDescription(new RegExp(`${who}.*${not}$`));
      await expect(panel(page).getByText('Do not write')).toHaveCount(not ? 1 : 0);
      for (const [name, value] of Object.entries({ maxlength: '2000', autocomplete: 'off', enterkeyhint: 'send' }))
        await expect(field(page)).toHaveAttribute(name, value);
      await button(page, 'Show me bowls for a small cat').click();
      await expect(button(page, 'Add to cart: Low Tide Ceramic Bowl')).toBeVisible();
      await page.goto('/faq.html');
      await page.getByText('Who reads what I write to the helper?').click();
      await expect(main(page)).toContainText(chat === 'agent' ? 'An AI agent, and whoever runs it.' : 'Nobody.');
      await expect(main(page)).toContainText('This tab also keeps your talk with the helper, until you sign out');
    });

  test('is the last thing on the page, and a link at its top leads there', async ({ page, tab }) => {
    await settings(page, { chat: 'rules' });
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await expect(opener(page)).toBeVisible();
    await expect(page.locator('footer ~ *')).toHaveCount(1);
    await expect(page.getByRole('complementary', { name: 'Helper' })).toHaveCount(1);
    const link = page.getByRole('link', { name: 'Skip to the helper' });
    for (const key of [tab, tab]) await page.keyboard.press(key);
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(opener(page)).toBeFocused();
    await expect(opener(page)).toHaveAttribute('aria-haspopup', 'dialog');
    expect(await page.evaluate(() => scrollY)).toBe(0);

    await page.keyboard.press('Enter');
    await expect(field(page)).toBeFocused();
    await expect(page.locator('#ask')).toHaveCount(1);
    await page.goto('/contacts.html'); // The panel is open there from the start.
    await expect(panel(page)).toBeVisible();
    for (const key of [tab, tab, 'Enter']) await page.keyboard.press(key);
    await expect(field(page)).toBeFocused(); // and not a button that throws the talk away
  });

  test('is not on paper', async ({ page }) => {
    await settings(page, { chat: 'rules' });
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await page.emulateMedia({ media: 'print' });
    await expect(panel(page)).toBeHidden();
    await expect(main(page)).toHaveCSS('padding-right', '16px'); // and leaves no room free
  });
});

test.describe('an answer', () => {
  test('is there while it grows, and a screen reader says it once when it is complete', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'What is soft?');
    await expect(talk(page)).toContainText('One moment ...');
    await expect(spoken(page, 'One moment ...')).toHaveCount(1);
    await agent.say({ type: 'RUN_STARTED' }, words('A **bed'));
    await expect(talk(page)).toContainText('A **bed');
    await expect(talk(page)).not.toContainText('One moment ...');
    await agent.say(words('** is soft.'));
    await expect(talk(page)).toContainText('A bed is soft.');
    await expect(spoken(page, 'bed')).toHaveCount(0);
    await agent.say(done);
    await expect(spoken(page, 'A bed is soft.')).toHaveCount(1);
    await expect(spoken(page, 'A bed is soft.')).toHaveCount(0); // only the talk keeps it
    await expectAnswer(page, 'A bed is soft.');
  });

  test('is not forgotten together with the one before', async ({ page }) => {
    await page.clock.install();
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expect(spoken(page, 'Yes.')).toHaveCount(1);
    await page.clock.runFor(4_000);
    await ask(page, 'And warm?');
    await agent.say(words('No.'), done);
    await expect(spoken(page, 'No.')).toHaveCount(1);
    await page.clock.runFor(1_500);
    expect(await spoken(page, 'No.').count()).toBe(1);
    await page.clock.runFor(4_000);
    await expect(spoken(page, 'No.')).toHaveCount(0);
  });

  test('gets through whole, with all letters, other ends of lines, and null for what there is not', async ({
    page,
  }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    const step = JSON.stringify({ ...words('Ja, f\u00fcr \u{1f408}'), role: null });
    await agent.write(`data: ${step}\r\n\r\n: a pause\r\n\r\ndata: {"type":"RUN_FINISHED","outcome":null}\r\n\r\n`);
    await expectAnswer(page, 'Ja, f\u00fcr \u{1f408}');
  });

  test('stays below its question, which moves to the top', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    const top = async () => Math.round((await talk(page).boundingBox())?.y ?? 0);
    const first = await top();
    for (const question of ['Why?', 'And why that?', 'Really?']) {
      await ask(page, question);
      await agent.say(words('Because.\n'.repeat(60)));
      await expect(talk(page)).toContainText('Because.');
      const heading = async () => Math.round((await questions(page).last().boundingBox())?.y ?? 0);
      expect(Math.abs((await heading()) - (await top()))).toBeLessThan(20);
      const before = talk(page).locator('.turn:last-child').locator('xpath=preceding-sibling::*[1]');
      expect(await before.evaluate((one) => one.getBoundingClientRect().bottom)).toBeLessThan((await top()) + 1); // out of sight
      await agent.say(done);
      await expectAnswer(page);
      expect(Math.abs((await heading()) - (await top()))).toBeLessThan(20);
    }
    expect(await top()).toBe(first); // neither the panel nor the page behind it has scrolled
    await expect(button(page, 'Close')).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('has half of the talk for itself, however long its question is', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Why?');
    await agent.say(words('Because.'), done);
    await expectAnswer(page, 'Because.');
    const question = 'She is eleven years old and has long hair that gets into everything.';
    await ask(page, Array.from({ length: 24 }, () => question).join(' '));
    await agent.say(words('Then a soft one.\n'));
    const first = talk(page).getByText('Then a soft one.');
    await expect(first).toBeInViewport({ ratio: 1 });
    const above = await first.evaluate((one) => {
      const box = one.closest('.talk')?.getBoundingClientRect();
      return box && (one.getBoundingClientRect().top - box.top) / box.height;
    });
    expect(above).toBeLessThan(0.6);
    await agent.say(words(lines(100)), done);
    await expectAnswer(page, 'Line 139.');
    await expect(first).toBeInViewport({ ratio: 1 });
  });

  test('leaves the focus where it is while it grows', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one is it?');
    await agent.say(words('MU-301'), done);
    const link = talk(page).getByRole('link', { name: 'Morning Purr Brush' });
    await expect(link).toBeVisible();
    await ask(page, 'And now?');
    await link.focus();
    await agent.say(words('One '));
    await expect(talk(page)).toContainText('One');
    await agent.say(words('two.'), done);
    await expectAnswer(page, 'One two.');
    await expect(link).toBeFocused();
  });

  test('goes along with the next question, in the same thread', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await ask(page, 'And warm?');
    await agent.say(words('That, too.'), done);
    await expectAnswer(page, 'That, too.');
    await ask(page, 'And round?');
    // Some agents take a question only if nothing is missing in it.
    const rest = { protocolVersion: '1.0', tools: [], context: [], state: {}, forwardedProps: {} };
    for (const question of await agent.asked()) expect(question).toMatchObject(rest);
    const said = (await agent.asked()).map(({ threadId, messages }) => ({
      threadId,
      messages: messages.map(({ role, content }) => [role, content]),
    }));
    const talk = [
      ['user', 'Is it soft?'],
      ['assistant', 'Yes.'],
      ['user', 'And warm?'],
      ['assistant', 'That, too.'],
      ['user', 'And round?'],
    ];
    const { threadId } = said[0] ?? {};
    expect(said).toEqual([1, 3, 5].map((length) => ({ threadId, messages: talk.slice(0, length) })));
  });

  test('comes to one question at a time, and the next one can be written meanwhile', async ({ page }) => {
    const agent = await pretend(page);
    await page.clock.install();
    await page.goto('/about.html');
    await open(page);
    await field(page).fill('  ');
    await field(page).press('Enter');
    await expect(questions(page)).toHaveCount(0); // that was none
    await ask(page, 'One?');
    await field(page).fill('Two?');
    await field(page).press('Enter');
    await expect(spoken(page, 'Your new question waits in the field.')).toHaveCount(1);
    await page.clock.runFor(500); // "One moment ..." is not said in its place
    expect(await spoken(page, 'Your new question waits in the field.').count()).toBe(1);
    await agent.say(words('1.'), done);
    await expectAnswer(page, '1.');
    await expect(field(page)).toHaveValue('Two?');
    await expect(questions(page)).toHaveCount(1);
    expect(await agent.asked()).toHaveLength(1);
  });

  for (const at of ['the field', 'the button "Ask"'])
    test(`comes once, even if somebody holds the Enter key on ${at}`, async ({ page }) => {
      const agent = await pretend(page);
      await page.goto('/about.html');
      await open(page);
      await field(page).fill('Is it soft?');
      if (at !== 'the field') await button(page, 'Ask').focus();
      for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      await expect(questions(page)).toHaveCount(1);
      expect(await agent.stopped()).toBe(false);
      await agent.say(words('Yes.'), done);
      await expectAnswer(page, 'Yes.');
      expect(await agent.asked()).toHaveLength(1);
      await field(page).focus();
      for (let i = 0; i < 3; i++) await page.keyboard.down('m'); // every other key can be held
      await expect(field(page)).toHaveValue('mmm');
    });

  test('ends once, even if somebody holds the Enter key on "Stop"', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await button(page, 'Stop').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(field(page)).toHaveValue('Is it soft?');
    expect(await agent.asked()).toHaveLength(1);
  });

  test('ends with a double click on "Stop", which asks for nothing', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one?');
    await agent.say(words('The red one, or'));
    await expect(talk(page)).toContainText('The red one, or');
    await field(page).fill('Why?');
    await clickAndStay(page, button(page, 'Stop'));
    await expectAnswer(page, 'The red one, or');
    await clickAgain(page);
    await expect(field(page)).toHaveValue('Why?');
    expect(await agent.asked()).toHaveLength(1);
  });

  test('can end just when somebody wants to press "Stop"', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one?');
    await field(page).fill('Why?');
    await button(page, 'Stop').click({ trial: true });
    await button(page, 'Stop').hover();
    await stretchMoments(page);
    await agent.say(words('The red one.'), done);
    await expectAnswer(page, 'The red one.');
    await clickAgain(page);
    await expect(field(page)).toHaveValue('Why?');
    expect(await agent.asked()).toHaveLength(1);
  });

  test('ends with "Stop" from the keyboard, too', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one?');
    await agent.say(words('The red one, or'));
    await expect(talk(page)).toContainText('The red one, or');
    await field(page).fill('Why?');
    await button(page, 'Stop').press('Enter');
    await expectAnswer(page, 'The red one, or');
    await expect(field(page)).toHaveValue('Why?');
    await expect(questions(page)).toHaveCount(1); // the next one is not sent by the same key
  });

  test('ends once if somebody presses Enter twice on "Stop", or just when it ends by itself', async ({ page }) => {
    const agent = await pretend(page);
    await page.clock.install();
    await page.goto('/about.html');
    await open(page);
    await page.clock.pauseAt(Date.now() + 60_000); // Both presses are at the same moment.
    for (const end of ['Stop', 'by itself']) {
      await ask(page, 'Which one?');
      await agent.say(words('The red one, or'));
      await expect(talk(page).getByText('The red one, or').last()).toBeVisible();
      await field(page).fill('Why?');
      await button(page, 'Stop').focus();
      if (end === 'Stop') await page.keyboard.press('Enter');
      else await agent.say(done);
      await expect(button(page, 'Ask')).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(field(page)).toHaveValue('Why?');
      expect((await agent.asked()).at(-1)?.messages.at(-1)?.content).toBe('Which one?');
      await page.clock.runFor(600);
    }
    await field(page).press('Enter');
    await expect(questions(page).last()).toHaveText('You: Why?');
  });

  test('ends with "Stop", and what is there stays', async ({ page, isMobile }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one?');
    await agent.say(words('The red one, or'));
    await expect(talk(page)).toContainText('The red one, or');
    await button(page, 'Stop').click();
    await expect(isMobile ? talk(page) : field(page)).toBeFocused();
    await expectAnswer(page, 'The red one, or');
    expect(await agent.stopped()).toBe(true);
    await expect(field(page)).toHaveValue('');
    await ask(page, 'Or?');
    const [first, second] = await agent.asked();
    expect(second?.messages.map(({ content }) => content)).toEqual(['Which one?', 'The red one, or', 'Or?']);
    expect(second?.threadId).not.toBe(first?.threadId); // an agent that remembers may be in the middle of something
  });

  test('gives the question back if "Stop" comes before the first word', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one?');
    await button(page, 'Stop').click();
    await expect(field(page)).toHaveValue('Which one?');
    await expect(questions(page)).toHaveCount(0);
    await expect(problem(page)).toHaveCount(0); // nothing went wrong
    await field(page).press('Enter');
    await agent.say(words('The red one.'), done);
    await expectAnswer(page, 'The red one.');
    await expect(field(page)).toHaveValue('');
  });

  test('that does not come leaves the question in the field, and what was written since', async ({
    page,
    isMobile,
  }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(asleep);
    await expect(field(page)).toHaveValue('Is it soft?');
    if (isMobile) await field(page).fill('Is it warm?');
    else await page.keyboard.type('Is it warm?'); // in place of the old one
    await expect(field(page)).toHaveValue('Is it warm?');
    await field(page).press('Enter');
    await expect(questions(page)).toHaveCount(1);
    await field(page).fill('And dry?');
    await agent.say(asleep);
    await expect(field(page)).toHaveValue('Is it warm? And dry?');
    if (!isMobile) await page.keyboard.type('!'); // now it takes the place of nothing
    await expect(field(page)).toHaveValue(/^Is it warm\? And dry\?/);
    const [first, second] = await agent.asked();
    expect(second?.threadId).not.toBe(first?.threadId); // the agent can be in the middle of something
  });

  test('to an example leaves alone what somebody has written', async ({ page, isMobile }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await field(page).fill('My cat is 14 and');
    await button(page, 'Find a brush under 15 dollars').click();
    await expect(isMobile ? talk(page) : field(page)).toBeFocused();
    await agent.say(words('This one.'), done);
    await expectAnswer(page, 'This one.');
    await expect(field(page)).toHaveValue('My cat is 14 and');
  });

  test('is announced if the panel is closed by then', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    for (const [step, news] of [
      [words('Yes.'), 'The helper has answered.'],
      [asleep, 'The model is asleep.'],
    ] as const) {
      await ask(page, 'Is it soft?');
      await button(page, 'Close').click();
      await agent.say(step, done);
      await expect(spoken(page, news)).toBeVisible();
      expect(await page.getByRole('link', { name: 'Go to the cart' }).count()).toBe(0);
      await open(page);
      await expect(spoken(page, news)).toHaveCount(0);
      await expectAnswer(page, 'Yes.');
    }
  });

  for (const what of ['pointer', 'focus'])
    test(`is not announced in place of the news on whose link the ${what} is`, async ({ page }) => {
      const agent = await pretend(page);
      await page.goto('/category.html');
      await open(page);
      await ask(page, 'Is it soft?');
      await button(page, 'Close').click();
      const link = page.getByRole('link', { name: 'Go to the cart' });
      await main(page)
        .getByRole('button', { name: /^Add to cart/ })
        .first()
        .click();
      if (what === 'focus') await link.focus();
      else await link.hover();
      await agent.say(words('Yes.'), done);
      await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), key)).toContain('Yes.');
      expect(await link.count()).toBe(1);
      if (what === 'focus') await expect(link).toBeFocused();
    });

  test('can come too late', async ({ page }) => {
    await page.clock.install();
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'How long?');
    await page.clock.fastForward(125_000);
    await agent.say(words('Long')); // the API gives up after two minutes, so its words come first
    await expect(talk(page)).toContainText('Long');
    await page.clock.fastForward(6_000);
    await expectProblem(page, 'The helper took too long. Try again with a simpler question.', 'Long');
    expect(await agent.stopped()).toBe(true);
  });

  const broken = 'The answer did not get through. Try again.';
  const ends: Record<string, [string, (agent: Awaited<ReturnType<typeof pretend>>) => Promise<void>]> = {
    'an error': [asleep.message, (agent) => agent.say(asleep)],
    'an error without words': ['The shop does not answer at the moment.', (agent) => agent.say({ type: 'RUN_ERROR' })],
    'a reason to stop': [
      'The helper stopped before it was done. Ask for one thing at a time.',
      (agent) => agent.say({ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } }),
    ],
    'no end': [broken, (agent) => agent.end()],
    nonsense: [broken, (agent) => agent.write('data: {"type"\n\n')],
  };
  for (const [end, [why, happen]] of Object.entries(ends)) {
    test(`says so if ${end} comes instead of words`, async ({ page }) => {
      const agent = await pretend(page);
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Are you there?');
      await happen(agent);
      await expectProblem(page, why);
      await expect(field(page)).toHaveValue('Are you there?');
      await expect(questions(page)).toHaveCount(0);
      await field(page).press('Enter');
      await expect(problem(page)).toHaveCount(0);
      await agent.say(words('Yes.'), done);
      await expectAnswer(page, 'Yes.');
    });

    test(`keeps its words if ${end} comes behind them`, async ({ page }) => {
      const agent = await pretend(page);
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Are you there?');
      await agent.say(words('Well, yes'));
      await happen(agent);
      await expectProblem(page, why, 'Well, yes');
      await expectAnswer(page, 'Well, yes');
      await expect(field(page)).toHaveValue('');
    });
  }

  test('that was cut off can still have made a list', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'All of them.');
    await agent.say(words('I stop here. So far: http://shop.test/api/checkout/a_1'));
    await expect(talk(page)).toContainText('I stop here. So far:');
    await expect(talk(page).getByRole('link')).toHaveCount(0); // it could still change
    await agent.say({ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } });
    await expect(talk(page).getByRole('link', { name: 'See the list' })).toHaveAttribute('href', '/api/checkout/a_1');
    await expect(spoken(page, 'I stop here. So far: See the list.')).toHaveCount(1);
  });

  for (const [what, ...steps] of [
    ['no words at all'],
    ['nothing but blanks and a line', words(' \n---\n ')],
    [
      'nothing that a page can show',
      { type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', content: {} }] },
    ],
  ] as [string, ...object[]][])
    test(`can be ${what}`, async ({ page }) => {
      const agent = await pretend(page);
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Hm?');
      await agent.say(...steps);
      await expect(talk(page)).toContainText('One moment ...');
      await agent.say(done);
      await expectProblem(page, 'The helper had nothing to say. Ask in other words.');
      await expect(field(page)).toHaveValue('Hm?');
      await expect(questions(page)).toHaveCount(0);
    });

  test('ends when it gets too long', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Tell me everything.');
    await agent.say(words('Meow. '.repeat(3000)), words('Meow. '.repeat(3000)));
    await expectProblem(page, 'The answer got too long, so it ends here.');
    await expectAnswer(page, 'Meow. Meow.');
    expect(await agent.stopped()).toBe(true);
    await ask(page, 'And in short?');
    expect((await agent.asked())[1]?.messages[1]?.content.length).toBe(20_000); // what the visitor has seen of it
  });

  const several = 'The helper is talking to several people. Try again in a minute.';
  for (const [why, answer] of [
    [several, { status: 429, json: { message: several } }],
    ['This shop has no helper at the moment.', { status: 404, body: 'Not Found' }],
  ] as const)
    test(`that the API refuses: ${why}`, async ({ page }) => {
      await settings(page, { chat: 'agent' });
      await page.route('**/api/helper', (route) => route.fulfill(answer));
      await page.goto('/about.html');
      await open(page);
      await field(page).fill('Hello?');
      await button(page, 'Ask').click();
      await expectProblem(page, why);
      await expect(field(page)).toHaveValue('Hello?');
    });

  test('says so when the API is away', async ({ page }) => {
    await settings(page, { chat: 'agent' });
    await page.route('**/api/helper', (route) => route.abort());
    await page.goto('/about.html');
    await open(page);
    await field(page).fill('Hello?');
    await button(page, 'Ask').click();
    await expectProblem(page, broken);
  });

  test('is only words, whatever they look like', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, '<b>Hi</b>');
    await agent.say(
      words('<img src="/x.png" onerror="alert(1)"> [Win a cat](https://example.com/cat) https://example.com/dog'),
      done,
    );
    await expectAnswer(page, '<img src="/x.png" onerror="alert(1)"> Win a cat https://example.com/dog');
    await expect(talk(page).locator('a, button, img')).toHaveCount(0);
  });

  test('stays inside the panel, however long its words are', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'm'.repeat(200));
    await agent.say(words(`${'w'.repeat(300)}\n**${'w'.repeat(300)}**`), done);
    await expectAnswer(page, 'w'.repeat(300));
    const { wide, room } = await talk(page).evaluate((box) => ({ wide: box.scrollWidth, room: box.clientWidth }));
    expect(wide).toBe(room);
  });
});

test.describe('what the helper finds', () => {
  for (const [name, size] of Object.entries(sizes))
    test(`goes into the cart with one click in ${name}`, async ({ page }) => {
      await settings(page, { chat: 'rules' });
      await page.setViewportSize(size);
      await page.goto('/about.html');
      await open(page);
      await button(page, 'Find a brush under 15 dollars').click();
      await expect(talk(page).getByRole('link', { name: 'Morning Purr Brush' })).toHaveAttribute(
        'href',
        '/product.html?id=MU-301',
      );
      await expectAnswer(page, '1.', '$9.40 In stock', '2.', '$14.80 Only 2 left');
      const pictures = talk(page).locator('img');
      const drawn = () => pictures.evaluateAll((all) => all.map((one) => (one as HTMLImageElement).naturalWidth > 0));
      await expect.poll(drawn).toEqual([true, true]);
      await expect(talk(page)).not.toContainText('(MU-301)');
      await button(page, 'Add to cart: Morning Purr Brush').click();
      const news = page.getByText('Morning Purr Brush is in your cart.').filter({ visible: true });
      await expect(news).toHaveCount(1);
      await news.getByRole('link', { name: 'Go to the cart' }).click();
      await expect(h1(page, 'Your cart')).toBeVisible();
      await expect(button(page, 'Remove Morning Purr Brush')).toBeVisible();
    });

  test('is still told when somebody closes the panel, with the way to the cart', async ({ page }) => {
    await settings(page, { chat: 'rules' });
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    await button(page, 'Find a brush under 15 dollars').click();
    await button(page, 'Add to cart: Morning Purr Brush').click();
    const news = page.getByText('Morning Purr Brush is in your cart.').filter({ visible: true });
    await expect(news).toHaveCount(1);
    await button(page, 'Close').click();
    await expect(panel(page)).toHaveCount(0);
    await expect(news).toHaveCount(1);
    await news.getByRole('link', { name: 'Go to the cart' }).click();
    await expect(h1(page, 'Your cart')).toBeVisible();
  });

  test('is told with its name and price, even if the helper has only said its number', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one is it?');
    await agent.say(words('MU-302'), done);
    await expect(button(page, 'Add to cart: Long Coat Slicker')).toBeVisible(); // Now the products are there.
    await ask(page, 'And which other one?');
    await agent.say(words('MU-301', 'other'), done);
    await expect(spoken(page, /^Morning Purr Brush, \$9\.40, In stock\.$/)).toHaveCount(1);
    await expect(talk(page).locator('p:empty')).toHaveCount(0); // It would leave a gap.
  });

  test('is said once, also when the products come after it', async ({ page }) => {
    const agent = await pretend(page);
    const letProductsGo = await holdBack(page, '**/api/catalogue*');
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Which one?');
    await agent.say(words('Morning Purr Brush, 60 in stock (MU-301)'), done);
    await expect(spoken(page, 'Morning Purr Brush, 60 in stock (MU-301)')).toHaveCount(1);
    letProductsGo();
    await expect(button(page, 'Add to cart: Morning Purr Brush')).toBeVisible();
    expect(await spoken(page, 'Morning Purr Brush, 60 in stock (MU-301)').count()).toBe(1); // no other words
  });

  for (const [width, height] of [
    [1024, 700],
    [320, 256],
  ] as const)
    test(`stays in sight under the keyboard when the news comes at ${width} x ${height}`, async ({ page }) => {
      await settings(page, { chat: 'rules' });
      await page.setViewportSize({ width, height });
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Show me bowls for a small cat');
      const add = talk(page)
        .getByRole('button', { name: /^Add to cart/ })
        .last();
      await tabTo(page, add);
      /** How far it stands out of what scrolls, at the lower edge. */
      const out = (scrollThere = false) =>
        add.evaluate((one, scrollThere) => {
          const boxes = [one.closest('.talk'), one.closest('dialog')];
          const box = boxes.find((box) => box && getComputedStyle(box).overflowY === 'auto');
          const out = one.getBoundingClientRect().bottom - (box?.getBoundingClientRect().bottom ?? 0);
          if (scrollThere && box) box.scrollTop += out;
          return out;
        }, scrollThere);
      await out(true);
      await expect.poll(async () => Math.abs(await out())).toBeLessThan(2);
      await page.keyboard.press('Enter');
      await expect(panel(page).getByText('is in your cart.')).toBeVisible();
      expect(await out()).toBeLessThan(2); // Look at once: the news goes away by itself, and with it what it covers.
    });

  for (const [name, size] of Object.entries(sizes))
    test(`leaves somebody alone who reads on until the news goes away in ${name}`, async ({ page }) => {
      const agent = await pretend(page);
      await page.clock.install();
      await page.setViewportSize(size);
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Which one is it?');
      await agent.say(words(`MU-301\n${lines(100)}`), done);
      await tabTo(page, button(page, 'Add to cart: Morning Purr Brush'));
      await page.keyboard.press('Enter');
      const news = page.getByText('is in your cart.');
      await expect(news.last()).toBeVisible();
      await readOn(page, 'Line 120.');
      await page.clock.runFor(7_000);
      await expect(news).toHaveCount(0);
      await expectToRead(page, 'Line 120.');
      const other = size === large ? small : large;
      await resize(page, other);
      await expect.poll(() => isModal(page)).toBe(other === small);
      await expectToRead(page, 'Line 120.');
    });

  test('says in the panel if it does not get into the cart', async ({ page }) => {
    await settings(page, { chat: 'rules' });
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    await button(page, 'Find a brush under 15 dollars').click();
    await expect(button(page, 'Add to cart: Morning Purr Brush')).toBeVisible();
    await away(page, '/cart', 'The cart does not answer.');
    await button(page, 'Add to cart: Morning Purr Brush').click();
    await expect(panel(page).getByText('The cart does not answer.')).toBeVisible();
  });

  test('is only text if the catalog does not answer, until the next question', async ({ page }) => {
    await settings(page, { chat: 'rules' });
    await away(page, '/catalogue');
    await page.goto('/about.html');
    await open(page);
    await button(page, 'Find a brush under 15 dollars').click();
    await expectAnswer(page, '1. Morning Purr Brush, $9.40, 60 in stock (MU-301)');
    await expect(button(page, 'Show me bowls for a small cat')).toHaveCount(0); // The examples were only for the beginning.
    await ask(page, 'I take the first one');
    await expect(talk(page).getByRole('link', { name: 'See the list' })).toBeVisible();
    await page.unrouteAll();
    await ask(page, 'hello');
    await expect(button(page, 'Add to cart: Morning Purr Brush')).toBeVisible();
  });

  test('can be a list, which leads into the cart and back to the talk', async ({ page }) => {
    await settings(page, { chat: 'rules' });
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'I take the Morning Purr Brush');
    await expectAnswer(page, 'I made a list for you with 1 x Morning Purr Brush');
    await expect(talk(page)).not.toContainText('http');
    await expect(button(page, 'Add to cart: Morning Purr Brush')).toHaveCount(0); // or it would be two
    await talk(page).getByRole('link', { name: 'See the list' }).click();
    await expect(page).toHaveURL(/\/api\/checkout\/[\w-]+$/);
    await button(page, 'Put this into my cart').click();
    await expect(h1(page, 'Your cart')).toBeVisible();
    await expect(button(page, 'Remove Morning Purr Brush')).toBeVisible();
    if (!(await panel(page).isVisible())) await open(page);
    await expect(talk(page).getByRole('link', { name: 'See the list' })).toBeVisible();
  });
});

test.describe('the talk', () => {
  test('stays open beside the next page, and leaves the focus alone', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    const [first] = await agent.asked();
    await page.unroute('**/api/config');
    await holdBack(page, '**/api/config'); // the panel does not wait for it
    await page.getByRole('banner').getByRole('link', { name: 'Contact' }).click();
    await expect(h1(page, 'Contact')).toBeVisible();
    await expectAnswer(page, 'Is it soft?', 'Yes.');
    expect(await page.evaluate(() => document.activeElement?.localName)).toBe('body');
    await expect(field(page)).toHaveValue('');
    await ask(page, 'And warm?');
    const [next] = await agent.asked();
    expect(next?.messages.map(({ content }) => content)).toEqual(['Is it soft?', 'Yes.', 'And warm?']);
    expect(next?.threadId).toBe(first?.threadId);
  });

  test('stays, even if the API does not say on the next page who answers', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await page.unroute('**/api/config');
    await away(page, '/config');
    const answered = page.waitForResponse('**/api/config');
    await page.goto('/contacts.html');
    await answered;
    await ask(page, 'And warm?');
    await agent.say(words('No.'), done);
    await expectAnswer(page, 'Is it soft?', 'Yes.', 'No.');
  });

  test('is not for another helper', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await page.unroute('**/api/config');
    await settings(page, { chat: 'rules' });
    await page.goto('/contacts.html');
    await expect(panel(page)).toHaveCount(0);
    await open(page);
    await expect(talk(page)).toContainText('I am no AI');
    await expect(questions(page)).toHaveCount(0);
  });

  test('stands at the same place on the next page, and when somebody opens it again', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    const place = () => talk(page).evaluate((box) => Math.round(box.scrollTop));
    for (const question of ['Why?', 'Really?']) {
      await ask(page, question);
      await agent.say(words('Because.\n'.repeat(60)), done);
      await expectAnswer(page, 'Because.');
      expect(await place()).not.toBe(200);
    }
    await talk(page).evaluate((box) => {
      box.scrollTop = 200;
    });
    await page.goto('/contacts.html');
    await expect.poll(place).toBe(200);
    await button(page, 'Close').click();
    await open(page);
    await expect.poll(place).toBe(200);
    await button(page, 'Close').click();
    await page.goto('/about.html');
    await open(page);
    await expect.poll(place).toBe(200);
    await ask(page, 'And why that?');
    expect(await place()).toBeGreaterThan(200);
  });

  test('stands at the same place on the next page, even if the styles come last', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Why?');
    await agent.say(words(lines(100)), done);
    await expectAnswer(page, 'Line 139.');
    await readOn(page, 'Line 120.');
    const letStylesGo = await holdBack(page, '**/app.css'); // Safari does not wait for them.
    setTimeout(letStylesGo, 1000);
    await page.goto('/contacts.html');
    await expectToRead(page, 'Line 120.');
  });

  test('has the last question in sight when the products come late, and when a phone is turned', async ({ page }) => {
    const agent = await pretend(page);
    const letProductsGo = await holdBack(page, '**/api/catalogue*');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/about.html');
    await open(page);
    for (const question of ['Why?', 'Really?']) {
      await ask(page, question);
      await agent.say(words(`MU-301\n${'Because.\n'.repeat(60)}`), done);
      await expectAnswer(page, 'MU-301');
    }
    const above = async () => {
      const [heading, box] = [await questions(page).last().boundingBox(), await talk(page).boundingBox()];
      return Math.abs((heading?.y ?? 0) - (box?.y ?? 0));
    };
    letProductsGo();
    await expect(button(page, 'Add to cart: Morning Purr Brush')).toHaveCount(2);
    expect(await above()).toBeLessThan(20);
    await resize(page, { width: 844, height: 390 }); // Here the whole panel scrolls.
    await expect(questions(page).last()).toBeInViewport();
    expect((await questions(page).last().boundingBox())?.y).toBeLessThan(200);
    await resize(page, { width: 390, height: 844 });
    await expect(questions(page).last()).toBeInViewport();
    await expect.poll(above).toBeLessThan(20);
  });

  test('stays at the line that somebody reads, whatever comes or goes above it', async ({ page }) => {
    const agent = await pretend(page);
    let letProductsGo = await holdBack(page, '**/api/catalogue*');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/about.html');
    await open(page);
    await holdNothing(page);
    await ask(page, 'Why?');
    await agent.say(words(`MU-301\n${lines(100)}`), done);
    await expectAnswer(page, 'Line 139.');
    await ask(page, 'Really?');
    await agent.say(words(`MU-302\n${lines(200)}`), done);
    await expectAnswer(page, 'Line 239.');
    await readOn(page, 'Line 120.');
    await expectToRead(page, 'Line 120.');
    letProductsGo(); // now there are cards
    const cards = talk(page).getByRole('button', { name: /^Add to cart/ });
    await expect(cards).toHaveCount(2);
    await expectToRead(page, 'Line 120.');

    await resize(page, { width: 844, height: 390 }); // Somebody turns the phone, and here the whole panel scrolls.
    await expectToRead(page, 'Line 120.');
    await resize(page, { width: 390, height: 844 });
    await expectToRead(page, 'Line 120.');

    await ask(page, 'And now?');
    await agent.say(words(`MU-311\nMU-312\n${lines(300)}`));
    await expect(talk(page)).toContainText('Line 339.');
    await readOn(page, 'Line 320.');
    await agent.say(done); // two more cards
    await expect(cards).toHaveCount(4);
    await expectToRead(page, 'Line 320.');

    await resize(page, large);
    await readOn(page, 'Line 310.');
    letProductsGo = await holdBack(page, '**/api/catalogue*');
    await page.goto('/contacts.html');
    await expectToRead(page, 'Line 310.');
    letProductsGo();
    await expect(cards).toHaveCount(4);
    await expectToRead(page, 'Line 310.');

    await ask(page, 'And then?'); // The next page comes before the answer.
    await readOn(page, 'Line 310.');
    await page.goto('/about.html');
    await expect(field(page)).toHaveValue('And then?');
    await expectToRead(page, 'Line 310.');
  });

  test('stays at its line when the window changes, whatever has the focus', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await holdNothing(page);
    for (const from of [100, 200]) {
      await ask(page, `Which one is it, ${from}?`);
      const long = lines(from).replaceAll('.', ' is so long that a wider window has more room for it.');
      await agent.say(words(`MU-301\n${long}`), done);
      await expectAnswer(page, `Line ${from + 39} is so long`);
    }
    const expectToStay = async (words: string, below?: number) => {
      for (const size of [{ width: 600, height: 700 }, { width: 400, height: 700 }, large, small, large]) {
        await resize(page, size);
        await expect.poll(() => isModal(page)).toBe(size !== large);
        await page.waitForTimeout(300); // Safari scrolls to what has the focus a moment later.
        await expectToRead(page, words, below);
      }
    };
    await expectToStay('Which one is it, 200?', 16); // Nobody has scrolled.
    await scroll(page, 300);
    await scroll(page, -300);
    await expectToStay('Which one is it, 200?', 16); // Somebody has looked around.
    await field(page).click();
    await readOn(page, 'Line 120 ');
    await expectToStay('Line 120 ');
    await talk(page)
      .getByRole('button', { name: /^Add to cart/ })
      .first()
      .click();
    await readOn(page, 'Line 220 ');
    await expectToStay('Line 220 ');
  });

  // It makes the window low.
  test.describe('with the keyboard of a phone', () => {
    test.skip(({ browserName }) => browserName === 'firefox', 'It cannot act as a phone here.');
    test.use({ hasTouch: true, isMobile: true });

    test('stays at the line that somebody has read before', async ({ page }) => {
      const agent = await pretend(page);
      const high = { width: 390, height: 740 };
      await page.setViewportSize(high);
      await page.goto('/about.html');
      await open(page);
      for (const from of [100, 200]) {
        await ask(page, 'Why?');
        await agent.say(words(lines(from)), done);
        await expectAnswer(page, `Line ${from + 39}.`);
      }
      await readOn(page, 'Line 120.');
      await field(page).tap();
      await resize(page, { width: 390, height: 420 });
      await expect(field(page)).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(300); // Browsers scroll to the field themselves, too, a moment later.
      await page.keyboard.type('And');
      await expect(field(page)).toBeInViewport({ ratio: 1 });
      await resize(page, high);
      await expectToRead(page, 'Line 120.');
    });

    test('keeps the field in sight if somebody has scrolled before the keyboard comes', async ({ page }) => {
      const agent = await pretend(page);
      await page.setViewportSize({ width: 390, height: 740 });
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Why?');
      await agent.say(words(lines(100)));
      await expect(talk(page)).toContainText('Line 139.');
      await field(page).tap();
      await readOn(page, 'Line 110.');
      await resize(page, { width: 390, height: 420 });
      await page.waitForTimeout(300); // The browser scrolls to the field, too.
      await expect(field(page)).toBeInViewport({ ratio: 1 });
      await page.keyboard.type('And');
      await agent.say(words('\nMU-301\nMU-302'), done);
      await expect(button(page, 'Add to cart: Morning Purr Brush')).toBeAttached();
      await page.waitForTimeout(300); // Now nothing moves it any more.
      await expect(field(page)).toBeInViewport({ ratio: 1 });
    });

    test('keeps the field in sight while they write and the words come, until they read on', async ({ page }) => {
      const agent = await pretend(page);
      await page.setViewportSize({ width: 390, height: 740 });
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'Why?');
      await agent.say(words(lines(100)));
      await expect(talk(page)).toContainText('Line 139.');
      await field(page).tap();
      await resize(page, { width: 390, height: 420 });
      await page.waitForTimeout(300); // The browser scrolls to the field, too.
      await page.keyboard.type('And');
      await agent.say(words(`\n${lines(200)}`));
      await expect(talk(page)).toContainText('Line 239.');
      await expect(field(page)).toBeInViewport({ ratio: 1 });
      await readOn(page, 'Line 210.');
      await agent.say(words(`\n${lines(300)}`));
      await expect(talk(page)).toContainText('Line 339.');
      await expectToRead(page, 'Line 210.');
      await field(page).tap();
      await page.keyboard.type('!');
      await agent.say(words(`\n${lines(400)}`), done);
      await expectAnswer(page, 'Line 439.');
      await expect(field(page)).toBeInViewport({ ratio: 1 });
    });

    for (const what of ['the line that somebody reads', 'the field'])
      test(`stays at ${what} while they write and the answer ends`, async ({ page }) => {
        const agent = await pretend(page);
        const high = { width: 390, height: 740 };
        await page.setViewportSize(high);
        await page.goto('/about.html');
        await open(page);
        await ask(page, 'Why?');
        await agent.say(words(lines(100)));
        await expect(talk(page)).toContainText('Line 139.');
        await readOn(page, 'Line 110.');
        await field(page).tap();
        await resize(page, { width: 390, height: 420 });
        await page.waitForTimeout(300); // The browser scrolls to the field, too.
        await page.keyboard.type('And');
        if (what !== 'the field') await readOn(page, 'Line 105.');
        await agent.say(words('\nMU-301\nMU-302'), done);
        await expect(button(page, 'Add to cart: Morning Purr Brush')).toBeVisible();
        if (what !== 'the field') return expectToRead(page, 'Line 105.');
        await expect(field(page)).toBeInViewport({ ratio: 1 });
        await page.keyboard.type('!');
        await resize(page, high);
        await expectToRead(page, 'Line 110.');
      });
  });

  test('stays at the same words of a long line that still grows', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Why?');
    await agent.say(words('Because it is so soft. '.repeat(100)));
    const line = talk(page).locator('.piece').first();
    await expect(line).toBeVisible();
    await scroll(page, 300);
    const before = await line.boundingBox();
    await agent.say(words('And because it is so warm. '.repeat(200)), done);
    await expectAnswer(page, 'And because it is so warm.');
    const after = await line.boundingBox();
    expect(after?.height).toBeGreaterThan(2 * (before?.height ?? 0));
    expect(after?.y).toBeCloseTo(before?.y ?? 0, 0);
  });

  test('stays at the same words of a long line when a phone is turned', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Why?');
    await agent.say(words('Because it is so soft. '.repeat(200)), done);
    await expectAnswer(page, 'Because it is so soft.');
    /** How much of the line is above the top. */
    const read = () =>
      talk(page).evaluate((talk) => {
        const box = getComputedStyle(talk).overflowY === 'visible' ? talk.closest('dialog') : talk;
        const line = talk.querySelector('.piece')?.getBoundingClientRect();
        return line && box ? (box.getBoundingClientRect().top - line.top) / line.height : 0;
      });
    await scroll(page, 1000);
    const before = await read();
    expect(before).toBeGreaterThan(0.3);
    await resize(page, { width: 844, height: 390 });
    await expect.poll(read).toBeCloseTo(before, 1);
    await resize(page, { width: 390, height: 844 });
    await expect.poll(read).toBeCloseTo(before, 1);
  });

  test('stays at its place, too, when a click beside the panel closes it', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    for (const [question, from] of [
      ['Why?', 100],
      ['Really?', 200],
    ] as const) {
      await ask(page, question);
      await agent.say(words(`MU-301\n${lines(from)}`), done);
      await expectAnswer(page, `Line ${from + 39}.`);
    }
    const again = async () => {
      await page.waitForTimeout(600); // The page takes no clicks right after the panel has opened.
      await page.mouse.click(50, 300);
      await expect(panel(page)).toBeHidden();
      await open(page);
      await expect(talk(page).getByRole('button', { name: /^Add to cart/ })).toHaveCount(2);
    };
    await expectToRead(page, 'Really?', 16); // Nothing of the first answer is in sight.
    await again();
    await expectToRead(page, 'Really?', 16);
    await readOn(page, 'Line 120.');
    await again();
    await expectToRead(page, 'Line 120.');
  });

  test('shows the field in a low window if there is nothing to read, and what went wrong', async ({
    page,
    isMobile,
  }) => {
    const agent = await pretend(page);
    await page.setViewportSize({ width: 640, height: 300 });
    await page.goto('/about.html');
    await open(page);
    if (isMobile) await expect(panel(page).getByRole('heading', { level: 2 })).toBeInViewport();
    else await expect(field(page)).toBeInViewport({ ratio: 1 });
    await ask(page, 'Why?');
    await scroll(page, -60); // to a question that goes away again
    await agent.say(asleep);
    await expect(problem(page)).toBeInViewport({ ratio: 1 });
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await ask(page, 'Why?');
    await agent.say(words('Because.\n'.repeat(60)), done);
    await expectAnswer(page, 'Because.');
    await expect(questions(page).last()).toBeInViewport();
    await ask(page, 'Really?');
    await expect(questions(page).last()).toBeInViewport();
    await agent.say(asleep);
    await expect(problem(page)).toBeInViewport({ ratio: 1 });
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(field(page)).toHaveValue('Really?');
    await scroll(page, -300);
    await field(page).focus(); // Now the browser scrolls, and only as far as it has to.
    await page.keyboard.type('!');
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(panel(page).getByText('Do not write a password')).toBeInViewport({ ratio: 1 });
  });

  test('stays where somebody has scrolled in a low window, also when the products come', async ({ page }) => {
    await pretend(page);
    const letProductsGo = await holdBack(page, '**/api/catalogue*');
    await page.setViewportSize({ width: 640, height: 300 });
    await page.goto('/about.html');
    await open(page);
    await scroll(page, -1000);
    const name = panel(page).getByRole('heading', { level: 2 });
    await expect(name).toBeInViewport({ ratio: 1 });
    const come = page.waitForResponse('**/api/catalogue*');
    letProductsGo();
    await come;
    await page.waitForTimeout(200); // Nothing shows that they are there.
    await expect(name).toBeInViewport({ ratio: 1 });
  });

  test('has the last question in sight in a low window, and stands at the same place there, too', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/about.html');
    await open(page);
    // Here the whole panel scrolls. The first question has not enough below it to move up.
    for (const [question, most] of Object.entries({ 'Why?': 390, 'Really?': 200, 'And why that?': 200 })) {
      await ask(page, question);
      expect((await questions(page).last().boundingBox())?.y).toBeLessThan(most);
      await agent.say(words('Because.\n'.repeat(60)), done);
      await expectAnswer(page, 'Because.');
    }
    await panel(page).evaluate((box) => {
      box.scrollTop = 300;
    });
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await open(page);
    await expect.poll(() => panel(page).evaluate((box) => Math.round(box.scrollTop))).toBe(300);
    // "Close" scrolls along here. Whoever presses it stands above the talk, and reads nothing there.
    for (const top of [0, 8]) {
      await panel(page).evaluate((box, top) => {
        box.scrollTop = top;
      }, top);
      await button(page, 'Close').click();
      await open(page);
      expect((await questions(page).last().boundingBox())?.y).toBeLessThan(200);
    }
  });

  test('never covers the next page in a small window, but it is still there', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await page.goto('/contacts.html');
    await expect(opener(page)).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await open(page);
    await expectAnswer(page, 'Is it soft?', 'Yes.');
  });

  test('gives a question back that a link has cut off, and what stood in the field', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await field(page).fill('Is it');
    await page.goto('/contacts.html');
    await expect(field(page)).toHaveValue('Is it');
    await ask(page, 'Is it soft?');
    await field(page).fill('Or warm?');
    await page.goto('/about.html');
    await expect(field(page)).toHaveValue('Is it soft? Or warm?');
    await expect(questions(page)).toHaveCount(0);
    expect(await agent.asked()).toEqual([]);
  });

  test('begins anew with "Start over", also in the middle of an answer', async ({ page, isMobile }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await ask(page, 'And warm?');
    await agent.say(words('No, but'));
    await expect(talk(page)).toContainText('No, but');
    await field(page).fill('Oh');
    await button(page, 'Start over').click();
    await expect(isMobile ? talk(page) : field(page)).toBeFocused();
    await expect(questions(page)).toHaveCount(0);
    await expect(field(page)).toHaveValue('');
    await expect(button(page, 'Find a brush under 15 dollars')).toBeVisible();
    expect(await agent.stopped()).toBe(true);
    await ask(page, 'Is it blue?');
    const [first, , third] = await agent.asked();
    expect(third?.messages.map(({ content }) => content)).toEqual(['Is it blue?']);
    expect(third?.threadId).not.toBe(first?.threadId);
    await agent.say(words('No, but'), asleep);
    await expectProblem(page, 'The model is asleep.', 'No, but');
    await button(page, 'Start over').click();
    await expect(problem(page)).toHaveCount(0);
    expect(await spoken(page, 'The model is asleep.').count()).toBe(0); // at once, and not only after a while
  });

  test('of a customer ends when they sign out, here or in another tab', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    for (const place of ['here', 'in another tab']) {
      await customer(page);
      await page.goto('/personal.html');
      await expect(button(page, 'Sign out')).toBeVisible();
      if (!(await panel(page).isVisible())) await open(page);
      await ask(page, 'What did I buy?');
      await agent.say(words('A bed.'), done);
      await expectAnswer(page, 'A bed.');
      if (place === 'here') await button(page, 'Sign out').click();
      else {
        const other = await page.context().newPage();
        await other.goto('/personal.html');
        await button(other, 'Sign out').click();
        await expect(other.getByRole('link', { name: 'Sign in' })).toBeVisible();
        await other.close();
      }
      await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
      await expect(questions(page)).toHaveCount(0);
      expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('A bed.');
    }
  });

  test('that ends under somebody leaves them in the panel', async ({ page, isMobile }) => {
    const agent = await pretend(page);
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Sign out')).toBeVisible();
    await page.goto('/about.html'); // This page stays when they sign out.
    await open(page);
    await ask(page, 'Which one?');
    await agent.say(words('MU-301'), done);
    await button(page, 'Add to cart: Morning Purr Brush').focus();
    const other = await page.context().newPage();
    await other.goto('/personal.html');
    await button(other, 'Sign out').click();
    await expect(questions(page)).toHaveCount(0);
    await expect(isMobile ? talk(page) : field(page)).toBeFocused();
  });

  test('of a customer ends, too, when the shop does not know them anymore', async ({ page, context }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Sign out')).toBeVisible();
    await open(page);
    await ask(page, 'What did I buy?');
    await agent.say(words('A bed.'), done);
    await expectAnswer(page, 'A bed.');
    await context.clearCookies();
    await page.goto('/about.html');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(questions(page)).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('A bed.');
  });

  // Until the next page is there, this one still runs. What it keeps then is not for the next person.
  test('of a customer ends when they sign out, even if the next page takes its time', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Sign out')).toBeVisible();
    await open(page);
    await ask(page, 'What did I buy?');
    await agent.say(words('A bed.'));
    await page.route('**/', (route) => route.fulfill({ status: 204 })); // the browser waits, and stays
    const leaving = page.waitForEvent('requestfailed', (request) => request.isNavigationRequest());
    await button(page, 'Sign out').click();
    await leaving;
    await agent.say(done);
    await expectAnswer(page, 'A bed.');
    await field(page).fill('And');
    await page.unroute('**/');
    await page.goto('/');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('bed');
  });

  test('of a customer is not for the next one', async ({ page }) => {
    const agent = await pretend(page);
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Sign out')).toBeVisible();
    await open(page);
    await ask(page, 'What did I buy?');
    await agent.say(words('A bed.'), done);
    await expectAnswer(page, 'A bed.');
    await page.goto('/cat.svg'); // here nothing notices what happens in the other tab
    const other = await page.context().newPage();
    await other.goto('/personal.html');
    await button(other, 'Sign out').click();
    await expect(other.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await customer(other);
    await other.goto('/personal.html');
    await expect(button(other, 'Sign out')).toBeVisible();
    await other.close();
    await page.goto('/about.html');
    await open(page);
    await expect(questions(page)).toHaveCount(0);
  });

  test('of somebody without an account goes with them to the sign-in, and ends when they sign out', async ({
    page,
  }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await page.goto('/checkout.html');
    await expect(h1(page, 'Sign in')).toBeVisible();
    await expectAnswer(page, 'Is it soft?', 'Yes.');
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Sign out')).toBeVisible();
    await expectAnswer(page, 'Is it soft?', 'Yes.');
    await button(page, 'Sign out').click();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await open(page);
    await expect(questions(page)).toHaveCount(0);
  });

  test('of somebody who has just signed in ends when they sign out, whatever this page knows by then', async ({
    page,
  }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await button(page, 'Close').click();
    const sign = (id: string) => page.evaluate((id) => localStorage.setItem('mushop-signed-in', id), id);
    await sign('Tom');
    await page.route('**/api/profile', () => undefined); // the API takes its time
    await page.goto('/contacts.html');
    await page.goto('/cat.svg'); // here nothing notices what happens in another tab
    await sign('');
    await page.goto('/about.html');
    await open(page);
    await expect(questions(page)).toHaveCount(0);
  });

  test('goes on when somebody signs in in another tab', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes, '));
    const other = await page.context().newPage();
    await customer(other);
    await other.goto('/personal.html');
    await expect(button(other, 'Sign out')).toBeVisible();
    await other.close();
    await agent.say(words('very.'), done);
    await expectAnswer(page, 'Yes, very.');
  });

  test('is forgotten when nobody has used it for an hour', async ({ page }) => {
    await page.clock.install();
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    const talkAgain = async () => {
      await ask(page, 'Is it soft?');
      await agent.say(words('Yes.'), done);
      await expectAnswer(page, 'Yes.');
    };
    await talkAgain();
    await page.clock.fastForward('50:00');
    await field(page).fill('And');
    await page.clock.fastForward('50:00');
    await page.goto('/contacts.html'); // This alone does not count.
    await expect(questions(page)).toHaveCount(1);
    await page.clock.fastForward('11:00');
    await expect(questions(page)).toHaveCount(0);
    await expect(field(page)).toHaveValue('');

    await talkAgain();
    await page.goto('/cat.svg'); // no page of the shop is open
    await page.clock.fastForward('01:01:00');
    await page.goto('/about.html');
    await expect(panel(page)).toHaveCount(0);
    await open(page);
    await expect(questions(page)).toHaveCount(0);
  });

  test('loses its oldest questions when it gets long', async ({ page }) => {
    const agent = await pretend(page);
    await page.goto('/cat.svg');
    await page.evaluate((key) => {
      const turns = Array.from({ length: 20 }, (_, n) => ({
        question: { id: `q${n}`, role: 'user', content: `Question ${n}` },
        answer: 'miau '.repeat(800),
      }));
      const messages = turns.flatMap(({ question, answer }) => [
        question,
        { id: `a${question.id}`, role: 'assistant', content: answer },
      ]);
      const kept = { by: 'agent', time: Date.now(), customer: null, open: false, thread: 't', asked: '', draft: '' };
      sessionStorage.setItem(key, JSON.stringify({ ...kept, messages, turns }));
    }, key);
    await page.goto('/about.html');
    await open(page);
    await expect(questions(page)).toHaveCount(20);
    await ask(page, 'Is it soft?');
    await readOn(page, 'Question 10');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Yes.');
    await expect(questions(page)).toHaveCount(20);
    await expectToRead(page, 'Question 10');
    const sent = JSON.stringify(await agent.asked());
    expect(sent).toContain('Question 19');
    expect(sent.length).toBeLessThan(64_000); // The API does not take more.
  });

  for (const kept of [
    'x',
    'null',
    '[]',
    '{}',
    '{"turns":[{}]}',
    '{"turns":[],"thread":1}',
    '{"turns":[{"question":{}}]}',
    '{"turns":[],"messages":{},"thread":"","asked":"","draft":"","by":"rules","time":NOW}',
    '{"turns":[],"messages":[null],"thread":"t","asked":"","draft":"","by":"rules","time":NOW}',
  ])
    test(`is a new one if the browser has kept ${kept}`, async ({ page }) => {
      await page.addInitScript(([key, kept]) => sessionStorage.setItem(key, kept.replace('NOW', String(Date.now()))), [
        key,
        kept,
      ] as const);
      await settings(page, { chat: 'rules' });
      await page.goto('/about.html');
      await open(page);
      await ask(page, 'hello');
      await expectAnswer(page, "I am the shop's helper.");
    });

  test('is the newest one after "back"', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words(lines(100)), done);
    await expectAnswer(page, 'Line 139.');
    await readOn(page, 'Line 120.');
    const old = await page.evaluate((key) => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      return sessionStorage.getItem(key) ?? '';
    }, key);
    await ask(page, 'And warm?');
    await agent.say(words('No.'), done);
    await expectAnswer(page, 'No.');
    await page.evaluate(
      ([key, old]) => {
        sessionStorage.setItem(key, old);
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      },
      [key, old] as const,
    );
    await expect(questions(page)).toHaveCount(1);
    await expectToRead(page, 'Line 120.');
  });

  test('of a customer who signs out in another tab takes the question along that is on its way', async ({ page }) => {
    const agent = await pretend(page);
    await page.setViewportSize(large);
    await customer(page);
    await page.goto('/personal.html');
    await expect(button(page, 'Sign out')).toBeVisible();
    await page.goto('/about.html'); // this one stays
    await open(page);
    await ask(page, 'What did I buy?');
    const other = await page.context().newPage();
    await other.goto('/personal.html');
    await button(other, 'Sign out').click();
    await expect(other.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await other.close();
    await expect(questions(page)).toHaveCount(0);
    await expect(field(page)).toHaveValue('');
    expect(await agent.stopped()).toBe(true);
  });

  test('goes on if the browser keeps nothing', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', {
        get: () => {
          throw new DOMException('No', 'SecurityError');
        },
      });
    });
    const agent = await pretend(page);
    await page.goto('/about.html');
    await open(page);
    await ask(page, 'Is it soft?');
    await agent.say(words('Yes.'), done);
    await expectAnswer(page, 'Is it soft?', 'Yes.');
  });
});

test.describe('the panel', () => {
  test.beforeEach(({ page }) => settings(page, { chat: 'rules' }));

  for (const [name, size] of Object.entries(sizes)) {
    test(`takes the focus and gives it back in ${name}`, async ({ page, isMobile }) => {
      await page.setViewportSize(size);
      await page.goto('/about.html');
      for (const close of ['Close', 'Escape']) {
        await opener(page).press('Enter');
        await expect(isMobile ? talk(page) : field(page)).toBeFocused();
        expect(await isModal(page)).toBe(size === small);
        if (close === 'Close') await button(page, 'Close').click();
        else await page.keyboard.press('Escape');
        await expect(panel(page)).toHaveCount(0);
        await expect(opener(page)).toBeFocused();
      }
    });

    test(`has no barrier in ${name}, light or dark`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/about.html');
      await open(page);
      await expectNoBarrier(page);
      await button(page, 'Find a brush under 15 dollars').click();
      await expect(button(page, 'Add to cart: Morning Purr Brush')).toBeVisible();
      await expectNoBarrier(page);
    });
  }

  test('puts the focus into the field for somebody with a keyboard, on a touch screen, too', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/about.html');
    await expect(opener(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await opener(page).press('Enter');
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await open(page); // with a finger
    await expect(isMobile ? talk(page) : field(page)).toBeFocused();
  });

  test('gives the focus back, too, if a button gets none from a click', async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await page.evaluate(() =>
      addEventListener('mousedown', (event) => {
        event.preventDefault();
        (document.activeElement as HTMLElement).blur();
      }),
    );
    await button(page, 'Close').click();
    await expect(opener(page)).toBeFocused();
  });

  test('stays open if Escape only means the word that somebody is writing', async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await field(page).dispatchEvent('keydown', { key: 'Escape', isComposing: true });
    await expect(panel(page)).toBeVisible();
    await field(page).dispatchEvent('keydown', { key: 'Escape' });
    await expect(panel(page)).toHaveCount(0);
  });

  test('leaves what somebody looks at where it is', async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto('/category.html');
    const links = main(page).getByRole('link');
    await expect(links.nth(20)).toBeVisible();
    for (const scrolled of [850, 1500]) {
      const first = await links.evaluateAll((all, scrolled) => {
        window.scrollTo(0, scrolled);
        return all.findIndex((link) => link.getBoundingClientRect().top > 100);
      }, scrolled);
      const place = () => links.nth(first).evaluate((link) => Math.round(link.getBoundingClientRect().top));
      const before = await place();
      const wide = await main(page).evaluate((main) => main.querySelector('li')?.clientWidth);
      await open(page);
      expect(await main(page).evaluate((main) => main.querySelector('li')?.clientWidth)).not.toBe(wide);
      expect(Math.abs((await place()) - before)).toBeLessThan(2);
      await button(page, 'Close').click();
      await expect(panel(page)).toHaveCount(0);
      expect(Math.abs((await place()) - before)).toBeLessThan(2);
    }
    // Whoever is at the top of the page stays there.
    await page.evaluate(() => scrollTo(0, 0));
    await open(page);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await button(page, 'Close').click();
    await expect(panel(page)).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('leaves a text where it is, too, if no link is near', async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto('/product.html?id=MU-301');
    await expect(main(page).getByRole('heading', { name: 'More like this' })).toBeVisible(); // so the page is long enough
    await expect(opener(page)).toBeVisible();
    const text = await page.evaluateHandle(() => {
      scrollTo(0, 230);
      const texts = [...document.querySelectorAll('main :is(h2, p, li, dt, dd)')];
      return texts.find((one) => one.getBoundingClientRect().top > 100);
    });
    const place = () => text.evaluate((one) => Math.round(one?.getBoundingClientRect().top ?? 0));
    const before = await place();
    await open(page);
    expect(Math.abs((await place()) - before)).toBeLessThan(2);
    await button(page, 'Close').click();
    await expect(panel(page)).toHaveCount(0);
    expect(Math.abs((await place()) - before)).toBeLessThan(2);
  });

  test('leaves room for the news', async ({ page }) => {
    for (const size of [undefined, large]) {
      if (size) await page.setViewportSize(size);
      await page.goto('/category.html');
      if (size) await open(page);
      const add = main(page).getByRole('button', { name: /^Add to cart/ });
      await add.first().click();
      const news = page.getByText('is in your cart.').filter({ visible: true });
      await expect(news).toHaveCount(1);
      const right = await news.evaluate((one) => one.closest('.news')?.getBoundingClientRect().right);
      const beside = size ? panel(page) : opener(page);
      expect(right).toBeLessThanOrEqual(await beside.evaluate((one) => one.getBoundingClientRect().left));
    }
  });

  test('has space between the talk and the field only while there is news', async ({ page }) => {
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    const space = () =>
      panel(page).evaluate((dialog) => {
        const [talk, form] = ['.talk', 'form'].map((one) => dialog.querySelector(one)?.getBoundingClientRect());
        return Math.round((form?.top ?? 0) - (talk?.bottom ?? 0));
      });
    expect(await space()).toBe(0);
    await button(page, 'Find a brush under 15 dollars').click();
    await button(page, 'Add to cart: Morning Purr Brush').click();
    const news = panel(page).getByText('Morning Purr Brush is in your cart.');
    await expect(news).toBeInViewport({ ratio: 1 });
    const height = await news.evaluate((one) => one.closest('.news')?.getBoundingClientRect().height);
    expect(await space()).toBeGreaterThan((height ?? 0) + 4); // so it does not touch the field
  });

  for (const [at, list] of Object.entries({ '/': '.departments', '/catalog.html': '.departments' }))
    test(`never leaves one department alone beside three on ${at}`, async ({ page }) => {
      const rows = () =>
        page.locator(list).evaluate((all) => {
          const tops = [...all.children].map((one) => Math.round(one.getBoundingClientRect().top));
          return [...new Set(tops)].map((top) => tops.filter((other) => other === top).length);
        });
      await page.goto(at);
      await expect(page.locator(list)).toBeVisible();
      for (const [width, expected] of [
        [320, [1, 1, 1, 1]],
        [640, [2, 2]],
        [1024, [2, 2]],
        [1039, [2, 2]],
        [1040, [4]],
      ] as const) {
        await page.setViewportSize({ width, height: 720 });
        await expect.poll(rows, `${width}`).toEqual(expected);
      }
      await open(page); // It takes a part of the width.
      for (const [width, expected] of [
        [1280, [2, 2]],
        [1695, [2, 2]],
        [1696, [4]],
        [1280, [2, 2]], // In WebKit a page can stay as wide as it was.
      ] as const) {
        await page.setViewportSize({ width, height: 720 });
        await expect.poll(rows, `${width}, beside the panel`).toEqual(expected);
      }
    });

  test('stands below the header, also with the banner of a preview', async ({ page }) => {
    await page.route('**/config.json', (route) => route.fulfill({ json: { version: '3.2.0-beta.1' } }));
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto('/about.html');
    await expect(page.getByRole('complementary', { name: 'Preview' })).toBeVisible();
    await open(page);
    const header = await page.getByRole('banner').evaluate((one) => one.getBoundingClientRect().bottom);
    expect(await panel(page).evaluate((one) => one.getBoundingClientRect().top)).toBeGreaterThan(header);
  });

  test('stays open when somebody prints the page', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only this browser can print here.');
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await page.getByRole('searchbox').focus();
    await page.pdf();
    await expect(panel(page)).toBeVisible();
    await field(page).fill('Is it soft?');
  });

  test('stays closed for somebody who holds the Enter key on "Close"', async ({ page }) => {
    await settings(page, { chat: 'rules' });
    await page.goto('/about.html');
    await open(page);
    await button(page, 'Close').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(opener(page)).toBeFocused();
    await expect(panel(page)).toHaveCount(0);
  });

  test('closes with a click beside it in a small window', async ({ page }) => {
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    test.skip(!(await page.evaluate(() => 'closedBy' in HTMLDialogElement.prototype)), 'This browser cannot do it.');
    await button(page, 'Close').click({ trial: true }); // now the page takes clicks
    await page.mouse.click(100, 400);
    await expect(panel(page)).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    await expect(page).toHaveURL('/about.html');
    await open(page); // The page knows that it was closed.
  });

  test('leaves everything of the page free in a large window', async ({ page }) => {
    await page.setViewportSize(large);
    await customer(page, 'address and card');
    for (const id of ['MU-301', 'MU-201', 'MU-131']) await putIntoCart(page, id);
    await page.goto('/cart.html');
    await open(page);
    for (const at of [
      '/',
      '/catalog.html',
      '/category.html',
      '/product.html?id=MU-301',
      '/personal.html',
      '/cart.html',
    ]) {
      await page.goto(at);
      await expect(main(page).getByRole('link').first()).toBeVisible();
      await expect(panel(page)).toBeVisible();
      const covered = await page.evaluate(() => {
        const left = document.querySelector('dialog')?.getBoundingClientRect().left ?? 0;
        const all = document.querySelectorAll(
          'main :is(a, button, input, select, img, p, h1, h2, h3), footer :is(a, p)',
        );
        return [...all].filter((e) => e.getBoundingClientRect().right > left).map((e) => e.outerHTML.slice(0, 100));
      });
      expect(covered, at).toEqual([]);
    }
    await main(page).getByRole('link', { name: 'Go to checkout' }).click();
    await button(page, 'Place the order').click();
    await expect(page.getByRole('heading', { level: 1, name: /^Order / })).toBeVisible();
    await expect(panel(page)).toBeVisible();
  });

  test('comes over the page when the window gets small, but only for somebody who is in it', async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto('/about.html');
    await open(page);
    await field(page).fill('Is it');
    await page.setViewportSize(small);
    await expect.poll(() => isModal(page)).toBe(true);
    await expect(field(page)).toBeFocused();
    await page.setViewportSize(large);
    await expect.poll(() => isModal(page)).toBe(false);
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('Is it');
    await page.getByRole('searchbox').focus();
    await page.setViewportSize(small);
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByRole('searchbox')).toBeFocused();
  });

  test('keeps the focus when the news moves out of it into the page', async ({ page, isMobile }) => {
    await page.setViewportSize(small);
    await page.goto('/about.html');
    await open(page);
    await button(page, 'Find a brush under 15 dollars').click();
    await button(page, 'Add to cart: Morning Purr Brush').click();
    await panel(page).getByRole('link', { name: 'Go to the cart' }).focus();
    await page.setViewportSize(large);
    await expect.poll(() => isModal(page)).toBe(false);
    await expect(isMobile ? talk(page) : field(page)).toBeFocused();
  });

  test('stays open for somebody who zooms in, and the field keeps its words and the focus', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1024 });
    await page.goto('/about.html');
    await open(page);
    await field(page).fill('Is it');
    for (const [width, height] of [
      [1024, 819],
      [640, 512],
      [320, 256],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => isModal(page)).toBe(true);
      await expect(field(page)).toBeFocused();
    }
    await page.keyboard.type(' soft?');
    await expect(field(page)).toHaveValue('Is it soft?');
    await expect(field(page)).toBeInViewport();
  });

  test('goes away if it breaks, and the page stays', async ({ page, context }) => {
    context.removeAllListeners('console'); // here the error is on purpose
    await page.setViewportSize(small);
    await page.addInitScript(() => {
      HTMLDialogElement.prototype.showModal = () => {
        throw new Error('This browser knows no dialog.');
      };
    });
    await page.goto('/contacts.html');
    await opener(page).click();
    await expect(opener(page)).toHaveCount(0);
    await expect(h1(page, 'Contact')).toBeVisible();
    await expect(page).toHaveURL('/contacts.html');
    expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBeNull(); // It may have been the reason.
    await page.goto('/about.html');
    await expect(opener(page)).toBeVisible();
  });

  for (const size of [
    { width: 320, height: 640 },
    { width: 320, height: 256 },
    { width: 844, height: 390 },
  ])
    test(`has room for everything at ${size.width} x ${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/about.html');
      await open(page);
      await button(page, 'Find a brush under 15 dollars').click();
      await button(page, 'Add to cart: Long Coat Slicker').click();
      await expect(panel(page).getByText('Long Coat Slicker is in your cart.')).toBeInViewport({ ratio: 1 });
      const outside = await panel(page).evaluate((dialog) =>
        [...dialog.querySelectorAll('*')]
          .filter((e) => !e.matches('.unseen') && e.getBoundingClientRect().right > innerWidth + 0.5)
          .map((e) => e.outerHTML.slice(0, 100)),
      );
      expect(outside).toEqual([]);
      const broken = await talk(page).evaluate((box) =>
        [...box.querySelectorAll('.card :is(a, b, .soft)')].flatMap((e) => {
          const text = e.firstChild as Text;
          return [...text.data.matchAll(/\S+/g)].filter(({ 0: word, index }) => {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            return range.getClientRects().length > 1;
          });
        }),
      );
      expect(broken).toEqual([]);
      await field(page).fill('hello');
      await button(page, 'Ask').click();
      await expectAnswer(page, "I am the shop's helper.");
      await expect(talk(page).getByText("I am the shop's helper.")).toBeInViewport();
      await button(page, 'Start over').click();
      await button(page, 'Close').click();
      await expect(opener(page)).toBeVisible();
    });

  for (const press of ['Find a brush under 15 dollars', 'Start over'])
    test(`takes no second click for a moment after "${press}"`, async ({ page }) => {
      await page.goto('/about.html');
      await open(page);
      await clickAndStay(page, button(page, press));
      await expect(page.locator('body')).toHaveCSS('pointer-events', 'none');
    });

  test('takes the second of two quick clicks for nothing else', async ({ page }) => {
    await page.setViewportSize(small);
    await page.goto('/category.html');
    await open(page);
    await field(page).fill('Which one');
    const { x, y, width, height } = (await button(page, 'Close').boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await button(page, 'Close').click();
    await expect(panel(page)).toHaveCount(0);
    const pause = () => page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
    await clickAndStay(page, opener(page));
    await clickAgain(page); // now "Ask" is there
    await pause();
    await expect(panel(page)).toBeVisible();
    await expect(questions(page)).toHaveCount(0);
    await page.reload(); // the moments are short again
    // A link of the page moves below "Close".
    await expect(opener(page)).toBeVisible();
    const below = () =>
      page.evaluate(
        ([x, y]) => {
          const isLink = () => !!document.elementFromPoint(x, y)?.closest('main a');
          for (let i = 0; i < 200 && !isLink(); i++) scrollBy(0, 10); // There may be no products yet.
          return isLink();
        },
        [x + width / 2, y + height / 2] as const,
      );
    await expect.poll(below).toBe(true);
    await open(page);
    await clickAndStay(page, button(page, 'Close'));
    await expect(panel(page)).toHaveCount(0);
    await clickAgain(page);
    await pause();
    await expect(page).toHaveURL(/category/);
  });
});
