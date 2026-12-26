// What all parts of a page share: the cart, the customer, and the news about what just happened.
import { createContext, type ReactNode, use, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import * as api from './api.ts';
import { newId } from './talk.ts';

/** Loads something when a part of the page appears. `again` forgets it and starts over. */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; problem?: string }>({});
  const [turn, setTurn] = useState(0);
  const start = useEffectEvent(load);
  useEffect(() => {
    let wanted = true;
    start().then(
      (data) => wanted && setState({ data }),
      (error) => wanted && setState({ problem: api.explain(error) }),
    );
    return () => {
      wanted = false;
    };
  }, [turn]);
  return {
    ...state,
    set: (data?: T) => setState({ data }),
    again: () => {
      setState({});
      setTurn((n) => n + 1);
    },
  };
}

export type Loaded<T> = ReturnType<typeof useLoad<T>>;

/** Listens to the window, or to a media query. It does so before the page is drawn, or it could miss something. */
export function useWindow(type: string, act: (event: Event) => void, from: EventTarget = window) {
  const listen = useEffectEvent(act);
  useLayoutEffect(() => {
    const listener = (event: Event) => listen(event);
    from.addEventListener(type, listener);
    return () => from.removeEventListener(type, listener);
  }, [type, from]);
}

// Asking who is signed in gives an error when nobody is. So the browser remembers whether it is worth asking.
export const mark = 'mushop-signed-in';

/** Every sign-in gets another mark, so that nobody finds here what somebody else has left. */
export function remember(isSignedIn: boolean) {
  try {
    if (!isSignedIn) localStorage.removeItem(mark);
    else if (!signedIn()) localStorage.setItem(mark, newId());
  } catch {
    // This browser keeps nothing.
  }
}

/** The mark of whoever is signed in, or null. */
export function signedIn() {
  try {
    return localStorage.getItem(mark);
  } catch {
    return 'maybe';
  }
}

interface News {
  text: string;
  /** Only good news has this, and goes away by itself: whether a link to the cart helps now. */
  cart?: boolean;
}

/** The page says this while something takes longer, and whoever is done takes only this away. */
export const wait: News = { text: 'One moment ...' };

/** Things move now, and the second of two quick clicks would hit another one. So nothing takes one for a moment. */
export const calm = (place: Element = document.body) => place.animate({ pointerEvents: ['none', 'none'] }, 500);

/** How many changes of the cart there were. */
let changes = 0;

export const noCookie =
  'This browser does not keep the cookie of the shop. Without it there is no cart and no account.';

function useEverything(always: boolean) {
  const cart = useLoad(api.getCart);
  const customer = useLoad(async () => {
    if (!always && !signedIn()) return null;
    const customer = await api.getCustomer();
    if (customer) remember(true);
    return customer;
  });
  const settings = useLoad(api.getSettings);
  const [news, say] = useState<News>();

  /** Shows a change of the cart at once, and after the newest one what the API has. */
  async function change(line: api.Line, sent: Promise<unknown>, done?: News) {
    const mine = ++changes;
    // Nothing for a moment, so that the same words are news again. But a cart that nobody knows yet shows no change.
    if (api.allWell()) say(cart.data ? undefined : wait);
    const lines = new Map(cart.data?.map((line) => [line.id, line])).set(line.id, line);
    if (cart.data) cart.set([...lines.values()].filter(({ quantity }) => quantity));
    await sent.then(
      () => done && api.allWell() && say(done),
      (error) => say({ text: api.explain(error) }),
    );
    if (mine !== changes) return;
    const now = await refresh(cart.again);
    if (done?.cart && api.allWell() && now?.length === 0) say({ text: noCookie });
  }

  /** Shows the cart as the API has it now, unless somebody has changed it since. */
  async function refresh(otherwise = () => {}) {
    const before = changes;
    const lines = await api.getCart().catch(otherwise);
    if (!lines || before !== changes) return;
    cart.set(lines);
    return lines;
  }

  function startOver() {
    say(undefined);
    cart.again();
    customer.again();
  }

  /** Leaving the page would lose the changes that wait for their turn. If one does not work, the page stays to say so. */
  async function hold(event: Event, leave: () => void) {
    if (!api.changing() || event.defaultPrevented) return;
    event.preventDefault();
    const told = !api.allWell(); // The page has said so already, and this click leads on.
    if (!told) {
      calm(); // The link may be in the news, which goes away.
      say(wait);
    }
    await api.changed();
    // A form that leads to another page has just done so. But the link was clicked later, so it has the last word.
    if (!told && !api.allWell()) return;
    say((now) => (now === wait ? undefined : now)); // Somebody may stop the browser before the next page comes.
    leave();
  }

  useWindow('submit', (event) => hold(event, () => (event.target as HTMLFormElement).submit()));
  useWindow('click', (event) => {
    const { target, button, metaKey, ctrlKey, shiftKey, altKey } = event as MouseEvent;
    const link = (target as Element).closest<HTMLAnchorElement>('a:not([href^="#"])');
    if (link && !(button || metaKey || ctrlKey || shiftKey || altKey)) hold(event, () => location.assign(link.href));
  });

  useWindow('signed-out', () => {
    remember(false);
    customer.set(null);
  });

  // After "back" a browser can show a kept copy of the page, but somebody may have signed out since.
  useWindow('pageshow', (event) => (event as PageTransitionEvent).persisted && startOver());

  // Other tabs have the same customer and the same cart.
  useWindow('storage', (event) => (event as StorageEvent).key === mark && startOver());
  useWindow('visibilitychange', () => document.hidden || refresh());

  return {
    cart,
    customer,
    settings,
    news,
    say,
    add: ({ id, title, price }: api.Product) => {
      const quantity = 1 + (cart.data?.find((line) => line.id === id)?.quantity ?? 0);
      const news = { text: `${title} is in your cart.`, cart: true };
      return change({ id, quantity, price }, api.addToCart(id), news);
    },
    setQuantity: (line: api.Line, quantity: number) =>
      change({ ...line, quantity }, api.setQuantity(line.id, quantity)),
    remove: (line: api.Line, title = 'It') => {
      const news = { text: `${title} is out of your cart.`, cart: false };
      return change({ ...line, quantity: 0 }, api.removeFromCart(line.id), news);
    },
  };
}

const Context = createContext<ReturnType<typeof useEverything> | null>(null);

/** `always`: whether this page asks who is signed in, even if this browser remembers nobody. */
export function Shop({ always, children }: { always: boolean; children: ReactNode }) {
  return <Context value={useEverything(always)}>{children}</Context>;
}

export function useShop() {
  const shop = use(Context);
  if (!shop) throw new Error('This part needs <Shop> around it.');
  return shop;
}
