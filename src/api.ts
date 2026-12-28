// Every call to the API. Only this file knows how its answers look, and which calls have to wait for others.
import { type Message, newId, type Step } from './talk.ts';

export interface Product {
  id: string;
  title: string;
  brand: string;
  description: string;
  /** In cents, like every amount in these pages. */
  price: number;
  stock: number;
  /** There is always one. */
  categories: string[];
  /** Addresses, the main picture first. There is always one. */
  pictures: string[];
  weight?: string;
  size?: string;
  colors?: string;
}

/** A product in the cart or in an order. */
export interface Line {
  id: string;
  quantity: number;
  price: number;
}

export interface Customer {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface NewAddress {
  number: string;
  street: string;
  city: string;
  postcode: string;
  country: string;
}

export interface Address extends NewAddress {
  id: string;
}

export interface Card {
  id: string;
  lastDigits: string;
}

export interface Order {
  id: string;
  date: Date;
  total: number;
  sent: boolean;
  lines: Line[];
  address: Address;
  card: Card;
}

/** What the API tells the pages about itself. All of it can be missing. */
interface Settings {
  /** Where the pictures of the products are, if not in the API. */
  staticAssetPrefix?: string;
  /** Who answers in the chat: an AI agent, or a few rules. Without this there is no chat. */
  chat?: 'agent' | 'rules';
  /** A ready-made customer to try the shop with. */
  guest?: { username: string; password: string };
}

/** Something did not work. The message is for the visitor. */
export class Problem extends Error {
  status: number;

  constructor(message?: string, status = 0) {
    super(message || 'The shop does not answer at the moment.');
    this.status = status;
  }
}

/** What the visitor reads about an error. Only a Problem has words for them. The rest are mistakes in these pages. */
export function explain(error: unknown) {
  if (error instanceof Problem) return error.message;
  reportError(error);
  return new Problem().message;
}

/** From this shop. With the whole address, because browsers refuse a short one on a page like http://name@shop/. */
const get = (path: string, request?: RequestInit) => fetch(location.origin + path, request);

/** Firefox and Safari also end the calls of a page that somebody leaves. So the words about it come a little later. */
const gone = () => new Promise((resolve) => setTimeout(resolve, 1000));

async function call<T>(method: string, path: string, body?: object, headers: Record<string, string> = {}) {
  try {
    const answer = await get(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
      keepalive: method !== 'GET' || path === '/logout', // A change goes on when somebody leaves the page.
    });
    const text = await answer.text();
    const data = json(text);
    // Then nobody is signed in, or not anymore.
    if (answer.status === 401) dispatchEvent(new Event('signed-out'));
    // A whole page does not come from the API, but from something in front of it.
    const page = /^\s*</.test(text);
    if (!answer.ok || page) throw new Problem(data?.message, answer.status);
    return data as T | undefined;
  } catch (e) {
    if (e instanceof Problem) throw e;
    await gone();
    throw new Problem();
  }
}

/** Some answers are empty, or a word. */
function json(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function list<T>(path: string) {
  const data = await call<T[]>('GET', path);
  if (!Array.isArray(data)) throw new Problem();
  return data;
}

/** One thing, or null if there is none. */
const one = <T>(path: string, none = 404) =>
  call<T>('GET', path).then(
    (data) => data ?? null,
    (e: Problem) => {
      if (e.status === none) return null;
      throw e;
    },
  );

// The calls about the cart and all changes go to the API one after the other. So an older answer never comes last,
// and somebody new, who gets a cart with the first answer, does not get two.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(send: () => Promise<T>) {
  const answer = last.then(send);
  last = answer.catch(() => {});
  return answer;
}

// How many changes are on their way, and whether one of them did not work.
let changes = 0;
let failed = false;

async function change<T>(send: () => Promise<T>) {
  if (!changes++) failed = false;
  try {
    return await inTurn(send);
  } catch (e) {
    failed = true;
    throw e;
  } finally {
    changes--;
  }
}

const send = (...request: Parameters<typeof call>) => change(() => call(...request));

export const changing = () => changes > 0;
/** Whether all changes have worked that are on their way together. */
export const allWell = () => !failed;
/** Waits until no change is on its way anymore. */
export async function changed() {
  while (changes) await last;
}

export const cents = (dollars: number) => Math.round(dollars * 100);

let settings: Promise<Settings | undefined> | undefined;
/** Nothing means that the API does not answer. */
export const getSettings = () => {
  settings ??= call<Settings>('GET', '/config').then(
    (data) => data ?? {},
    () => {
      settings = undefined; // so that the next one asks again
      return undefined;
    },
  );
  return settings;
};

/** Asks the helper, who gets the whole talk with every question, and gives the steps of its answer as they come. */
export async function* askHelper(threadId: string, messages: Message[], signal: AbortSignal): AsyncGenerator<Step> {
  // Many agents refuse a question without the empty fields, or with half an emoji, with which an earlier answer can end.
  const empty = { tools: [], context: [], state: {}, forwardedProps: {} };
  const question = { protocolVersion: '1.0', threadId, runId: newId(), messages, ...empty };
  try {
    const answer = await get('/api/helper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(question, (_, value) => value?.toWellFormed?.() ?? value),
      signal,
    });
    if (answer.status === 404) throw new Problem('This shop has no helper at the moment.', 404);
    if (!answer.ok || !answer.body) throw new Problem(json(await answer.text())?.message, answer.status);
    for await (const step of events(answer.body)) {
      if (step.type === 'RUN_ERROR') throw new Problem(step.message);
      if (step.type !== 'RUN_FINISHED') yield step;
      else if ((step.outcome?.type ?? 'success') === 'success') return;
      else throw new Problem('The helper stopped before it was done. Ask for one thing at a time.');
    }
  } catch (e) {
    if (e instanceof Problem || signal.aborted) throw e;
    await gone();
  }
  throw new Problem('The answer did not get through. Try again.');
}

/** Reads a stream of server-sent events. An empty line ends an event. */
async function* events(body: ReadableStream<BufferSource>): AsyncGenerator<Step> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    let rest = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const blocks = (rest + value).split(/\r?\n\r?\n/);
      rest = blocks.pop() ?? '';
      for (const block of blocks) {
        const lines = block.split(/\r?\n/).filter((line) => line.startsWith('data:'));
        const data = lines.map((line) => line.slice(5)).join('\n');
        if (data) yield JSON.parse(data, (_, value) => value ?? undefined); // Some agents send null for what they do not have.
      }
    }
  } finally {
    reader.cancel().catch(() => {}); // It may be broken already.
  }
}

export const getVersion = async (): Promise<string> => (await (await get('/config.json')).json()).version;

interface ProductAnswer {
  id: string;
  brand?: string;
  title: string;
  description: string;
  weight?: string;
  product_size?: string;
  colors?: string;
  qty: number;
  price: number;
  imageUrl: string[] | null;
  category: string[] | null;
}

/** The names without blanks around them, and without the empty ones. */
export const clean = (names: string[]) => names.map((name) => name.trim()).filter(Boolean);

function toProduct(answer: ProductAnswer, { staticAssetPrefix }: Settings = {}): Product {
  const pictures = (staticAssetPrefix || '/api/catalogue/images').replace(/\/$/, '');
  const known = (text?: string) => (text === '0' ? undefined : text);
  const categories = clean(answer.category ?? []);
  return {
    id: answer.id,
    title: answer.title,
    brand: answer.brand?.trim() ?? '',
    description: answer.description,
    price: cents(answer.price),
    stock: answer.qty,
    categories: categories.length ? categories : ['Other'],
    pictures: answer.imageUrl?.length
      ? answer.imageUrl.map((name) => `${pictures}/${encodeURIComponent(name)}`)
      : ['/cat.svg'],
    weight: known(answer.weight),
    size: known(answer.product_size),
    colors: known(answer.colors),
  };
}

async function readProducts() {
  const [settings, answers] = await Promise.all([getSettings(), list<ProductAnswer>('/catalogue?size=1000')]);
  return answers.map((answer) => toProduct(answer, settings));
}

let products: Promise<Product[]> | undefined;
/** The page and the helper ask in the same moment, and share the answer. */
export function getProducts() {
  products ??= readProducts();
  setTimeout(() => {
    products = undefined;
  });
  return products;
}

export async function getProduct(id: string) {
  const [settings, answer] = await Promise.all([
    getSettings(),
    one<ProductAnswer>(`/catalogue/${encodeURIComponent(id)}`),
  ]);
  return answer && toProduct(answer, settings);
}

interface LineAnswer {
  itemId: string;
  quantity: number;
  unitPrice: number;
}

const toLine = ({ itemId, quantity, unitPrice }: LineAnswer): Line => ({
  id: itemId,
  quantity,
  price: cents(unitPrice),
});

const readCart = async () => (await list<LineAnswer>('/cart')).map(toLine);
export const getCart = () => inTurn(readCart);
export const addToCart = (id: string) => send('POST', '/cart', { id, quantity: 1 });
export const removeFromCart = (id: string) => send('DELETE', `/cart/${encodeURIComponent(id)}`);

/** The quantity that somebody has chosen last, for each product. */
const chosen = new Map<string, number>();

/** Somebody who holds an arrow key chooses many. Only the newest one is sent when its turn comes. */
export function setQuantity(id: string, quantity: number) {
  chosen.set(id, quantity);
  return change(async () => chosen.get(id) === quantity && call('POST', '/cart/update', { id, quantity }));
}

/** Null means that nobody is signed in. */
export const getCustomer = () => one<Customer>('/profile', 401);
export const signOut = () => send('GET', '/logout');

/** Signs somebody in, and gives who it is then: null, if this browser does not keep the cookie. */
const enter = (...request: Parameters<typeof call>) =>
  change(async () => {
    await call(...request).catch((e: Problem) => {
      throw e.status === 401 ? new Problem('This user name and password do not match.', 401) : e;
    });
    return getCustomer().catch(() => undefined); // The sign-in itself has worked.
  });

// The keyboard of a phone likes to add a blank to a name.
export const register = (customer: Customer & { password: string }) =>
  enter('POST', '/register', { ...customer, username: customer.username.trim() });

export function signIn(username: string, password: string) {
  const bytes = new TextEncoder().encode(`${username.trim()}:${password}`);
  const basic = `Basic ${btoa(String.fromCodePoint(...bytes))}`;
  return enter('POST', '/login', undefined, { Authorization: basic });
}

export const getAddress = () => one<Address>('/address');
export const removeAddress = (id: string) => send('DELETE', `/addresses/${encodeURIComponent(id)}`);

// What is read back belongs to the change, so "Cancel" waits for that, too.
export const saveAddress = (address: NewAddress) => change(() => call('POST', '/address', address).then(getAddress));

interface CardAnswer {
  id: string;
  longNum: string;
}

const toCard = ({ id, longNum }: CardAnswer): Card => ({ id, lastDigits: longNum.slice(-4) });

export const getCard = async () => {
  const card = await one<CardAnswer>('/card');
  return card && toCard(card);
};
export const removeCard = (id: string) => send('DELETE', `/cards/${encodeURIComponent(id)}`);

/** The number belongs to nobody: it is one of the well-known numbers for tests. */
export const saveCard = (longNum: string) =>
  change(() => call('POST', '/card', { longNum, expires: '12/40', ccv: '123' }).then(getCard));

interface OrderAnswer {
  id?: string;
  orderId?: number;
  orderDate: string;
  total: number;
  shipment: object | null;
  items: LineAnswer[];
  address: Address;
  card: CardAnswer;
}

const toOrder = (answer: OrderAnswer): Order => ({
  id: String(answer.id ?? answer.orderId),
  date: new Date(answer.orderDate),
  total: cents(answer.total),
  sent: !!answer.shipment,
  lines: answer.items.map(toLine),
  address: answer.address,
  card: toCard(answer.card),
});

export const getOrders = async () => (await list<OrderAnswer>('/orders')).map(toOrder);

export async function getOrder(id: string) {
  const order = await one<OrderAnswer>(`/orders/${encodeURIComponent(id)}`);
  return order && toOrder(order);
}

/** Whether an order was sent, and no good answer has come. */
let lost = false;

/**
 * Orders what is in the cart, unless `look` throws something about it, and gives the number of the order.
 * If only the last answer got lost, the cart is empty now, and the API gives that order again.
 */
export const placeOrder = (look: (cart: Line[], lost: boolean) => void) =>
  change(async () => {
    look(await readCart(), lost);
    lost = true;
    const order = await call<OrderAnswer>('POST', '/orders');
    if (!order) throw new Problem();
    lost = false;
    // Some versions of the API leave the products in the cart.
    await call('DELETE', '/cart').catch(() => {});
    return toOrder(order).id;
  });

export const subscribe = (email: string) => send('POST', '/newsletter', { email });
