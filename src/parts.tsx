// Small parts that many pages use.
import { type ComponentProps, type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { type Customer, explain, type Line, type Product } from './api.ts';
import { toDepartments } from './departments.ts';
import { Icon } from './icons.tsx';
import { calm, useShop, wait } from './shop.tsx';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = (cents: number) => dollars.format(cents / 100);

/** A number with its word: 1 product, 2 products. */
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A value from the address of the page. */
export const parameter = (name: string) => new URLSearchParams(location.search).get(name)?.trim() ?? '';

/** An address of the shop with a value in it. */
export const address = (page: string, name: string, value: string) =>
  `/${page}.html?${name}=${encodeURIComponent(value)}`;

/** Goes to another page. It ends as late as a call, so a form takes no second click while the page is leaving. */
export function leave(href: string, how: 'assign' | 'replace' = 'assign') {
  location[how](href);
  return new Promise((resolve) => {
    setTimeout(resolve, 20_000);
    addEventListener('pageshow', resolve); // Somebody has come back.
  });
}

/** Gives a heading the focus and shows it at once. WebKit itself does so later, and not at all if the page changes meanwhile. */
export function goTo(heading: HTMLElement) {
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'nearest' });
}

/**
 * A control goes away. The heading of its card or page gets the focus, unless somebody has gone on.
 * What takes the place of the control waits for the end of this, or a screen reader does not say the heading.
 */
export async function focusOn(id: string) {
  calm();
  const heading = document.getElementById(id);
  const control = document.activeElement;
  // Safari gives a button no focus when it is clicked. Then nobody has it.
  const here = control === document.body ? id === 'title' : heading?.closest('.card, main')?.contains(control);
  if (!heading || !here) return;
  heading.tabIndex = -1;
  getSelection()?.removeAllRanges(); // Or a screen reader reads on from where the control was, not from the heading.
  // The title can be far up. Only somebody who uses the keyboard has to go there, to see the focus.
  if (id !== 'title' || control?.matches(':focus-visible')) goTo(heading);
  else heading.focus({ preventScroll: true });
  await new Promise((resolve) => setTimeout(resolve, 100));
}

export function Page({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} - MuShop`;
  }, [title]);
  return (
    <Main>
      <h1 id="title">{title}</h1>
      {children}
    </Main>
  );
}

export const Main = ({ children }: { children: ReactNode }) => <main id="content">{children}</main>;

export function Links({ name, links }: { name: string; links: Record<string, string> }) {
  return (
    <nav aria-label={name}>
      <ul>
        {Object.entries(links).map(([text, href]) => (
          <li key={href}>
            <a href={href} aria-current={location.pathname === href ? 'page' : undefined}>
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A link on a line of its own. */
export const Next = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="next" href={href}>
    {children}
    <Icon name="arrow" />
  </a>
);

/** Some names, and what there is to say about each. */
export const Facts = ({ facts }: { facts: Record<string, string> }) => (
  <dl className="facts">
    {Object.entries(facts).map(([name, text]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
);

/** What just happened. */
export function News() {
  const { news, say } = useShop();
  // Good news goes away by itself, but not while somebody is on it with the pointer or the keyboard.
  useEffect(() => {
    if (news?.cart === undefined) return;
    const timer = setInterval(() => document.querySelector('.news:is(:hover, :focus-within)') || say(undefined), 6000);
    return () => clearInterval(timer);
  }, [news, say]);
  return (
    <div className="news" role="status">
      {news && (
        <p key={news.text}>
          {news.text}{' '}
          {news.cart && (
            <a href="/cart.html" aria-live="off">
              Go to the cart
            </a>
          )}
        </p>
      )}
    </div>
  );
}

interface MissingProps {
  parts: { data?: unknown; problem?: string; again: () => void }[];
  /** The heading above it. */
  heading?: string;
}

/** Stands where something from the API belongs, until all its parts are there. */
export function Missing({ parts, heading = 'title' }: MissingProps) {
  const { cart, customer, settings } = useShop();
  const problem = parts.find((part) => part.problem)?.problem;

  /** Asks for what the header and the chat need, too. They have no button of their own. */
  async function again() {
    await focusOn(heading);
    for (const part of [...parts, cart, customer, settings]) if (part.data === undefined) part.again();
  }

  return (
    // A screen reader can miss words whose place comes together with them.
    <div className={problem ? 'problem' : 'waiting'} aria-live={problem ? 'assertive' : undefined}>
      <p>{problem ?? 'One moment ...'}</p>
      {problem && (
        <button type="button" onClick={again}>
          Try again
        </button>
      )}
    </div>
  );
}

/** The address of the sign-in, which leads back to this page as it is now. */
export function toSignIn() {
  const here = location.pathname + location.search;
  return location.pathname === '/auth.html' ? here : address('auth', 'next', here);
}

/** For what only a customer can see. Everybody else goes to the sign-in, which leads back to this page. */
export function ForCustomers({ children }: { children: (customer: Customer) => ReactNode }) {
  const { customer } = useShop();
  useEffect(() => {
    if (customer.data === null) location.replace(toSignIn());
  }, [customer.data]);
  return customer.data ? children(customer.data) : <Missing parts={[customer]} />;
}

type Fields = Record<string, string>;

interface FormProps extends Omit<ComponentProps<'form'>, 'onSubmit'> {
  button: ReactNode;
  /** More buttons beside the first one. */
  more?: ReactNode;
  /** Not the main thing to do here. */
  quiet?: boolean;
  disabled?: boolean;
  send: (fields: Fields, form: HTMLFormElement) => Promise<unknown>;
}

/** Sends its fields, never twice at the same time, and shows what went wrong. */
export function Form({ button, more, quiet, disabled, send, children, ...rest }: FormProps) {
  const { say } = useShop();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);
  const busy = useRef(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    calm(); // Words about the last try go away.
    setProblem(undefined);
    setTries((n) => n + 1);
    say(undefined);
    const form = event.currentTarget;
    const slow = setTimeout(() => say((now) => now ?? wait), 400);
    try {
      await send(Object.fromEntries(new FormData(form)) as Fields, form);
    } catch (error) {
      const text = explain(error);
      calm(); // Words about this one come.
      if (form.isConnected) setProblem(text);
      else say({ text }); // Somebody changes the card while the order is on its way.
    }
    clearTimeout(slow);
    say((now) => (now === wait ? undefined : now));
    busy.current = false;
  }

  return (
    // "post", so that a password never gets into an address, whoever sends the form.
    <form method="post" {...rest} onSubmit={submit}>
      {children}
      {/* Also the same words in the same place can be missed. */}
      <div key={tries} aria-live="assertive">
        {problem && <p className="problem">{problem}</p>}
      </div>
      <p className="buttons">
        <button type="submit" className={quiet ? undefined : 'main'} disabled={disabled}>
          {button}
        </button>
        {more}
      </p>
    </form>
  );
}

export function Field({ label, ...input }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="field">
      {label}
      <input type="text" required {...input} />
    </label>
  );
}

export function AddButton({ product, large }: { product: Product; large?: boolean }) {
  const { add } = useShop();
  const text = product.stock ? 'Add to cart' : 'Sold out';
  return (
    <button
      type="button"
      className={large ? 'main' : undefined}
      aria-label={`${text}: ${product.title}`}
      disabled={!product.stock}
      onKeyDown={(event) => event.repeat && event.key === 'Enter' && event.preventDefault()} // or it adds many
      onClick={() => add(product)}
    >
      {product.stock > 0 && <Icon name={large ? 'cart' : 'plus'} />}
      {large || !product.stock ? text : 'Add'}
    </button>
  );
}

export function Products({ products, heading: Heading }: { products: Product[]; heading: 'h2' | 'h3' }) {
  return (
    <ul className="products">
      {products.map((product) => {
        const href = address('product', 'id', product.id);
        return (
          <li key={product.id} className="card">
            <img src={product.pictures[0]} alt="" width="240" height="240" loading="lazy" />
            <Heading>
              <a href={href}>{product.title}</a>
            </Heading>
            <p className="soft">{product.brand}</p>
            <div>
              <p className="price">{money(product.price)}</p>
              <AddButton product={product} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The departments with their categories. The picture is not of the first product, which the front page shows below. */
export const Departments = ({ products, heading: Heading }: { products: Product[]; heading: 'h2' | 'h3' }) => (
  <ul className="departments">
    {toDepartments(products).map(({ name, products, categories }) => (
      <li key={name} id={name.toLowerCase().split(' ').at(-1)} className="card">
        <img src={categories[0]?.products.at(-1)?.pictures[0]} alt="" width="240" height="240" />
        <Heading>
          <a href={address('category', 'category', name)}>{name}</a>
        </Heading>
        <p className="soft">{count(products.length, 'product')}</p>
        <ul className="chips">
          {categories.map(({ name, products }) => (
            <li key={name}>
              <a href={address('subcategory', 'category', name)}>{name}</a> <span>{products.length}</span>
            </li>
          ))}
        </ul>
      </li>
    ))}
  </ul>
);

/** Says that there is nothing, and where to go now. */
export function Nothing({ picture = 'hiding', text, links = { 'See the catalog': '/catalog.html' } }: NothingProps) {
  return (
    <div className="nothing">
      <img src={`/${picture}.svg`} alt="" width="320" height="240" />
      <p>{text}</p>
      <p>
        {Object.entries(links).map(([text, href], i) => (
          <a key={href} className={i ? 'button' : 'button main'} href={href}>
            {text}
          </a>
        ))}
      </p>
    </div>
  );
}

interface NothingProps {
  picture?: 'hiding' | 'bag' | 'oops';
  text: string;
  links?: Record<string, string>;
}

/** What is left of a product, for somebody who wants some of it. */
export function stock({ stock }: Product, wanted = 1) {
  if (!stock) return 'Sold out';
  return stock > 5 && stock >= wanted ? 'In stock' : `Only ${stock} left`;
}

/** The total of an order is known. The one of a cart is counted here, in the same way as in the API. */
export function Totals({ lines, total }: { lines: Line[]; total?: number }) {
  const products = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const all = total ?? products + (products && products < 10_000_00 ? 4_99 : 0);
  return (
    <>
      <dl className="totals">
        <dt>Products</dt>
        <dd>{money(products)}</dd>
        <dt>Shipping</dt>
        <dd>{money(all - products)}</dd>
      </dl>
      <p className="total" aria-live="polite">{`Total ${money(all)}`}</p>
    </>
  );
}
