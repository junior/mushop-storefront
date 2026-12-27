// The chat with the shop's helper, at the bottom right of every page. An AI agent answers, or a few rules do.
import {
  Component,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import * as api from './api.ts';
import { AddButton, address, Field, money, News, stock } from './parts.tsx';
import { calm, mark, signedIn, useLoad, useShop, useWindow, wait } from './shop.tsx';
import { Answer, fit, type Message, newId, pieces } from './talk.ts';

/** A question, and what the visitor sees of the answer. */
interface Turn {
  question: { id: string; role: string; content: string };
  answer: string;
}

/** What somebody reads: a line of a question and its answer, how many pixels below the top it stands, and how wide it is. */
interface Place {
  question: string;
  line: number;
  below: number;
  width: number;
}

/** What this tab keeps, from page to page. */
interface Talk {
  /** Who answers. With this an open panel is there at once on the next page, and nothing jumps. */
  by?: string;
  /** When somebody has used the chat last. */
  time: number;
  /** The mark of the customer, or null as long as nobody has signed in. */
  customer: string | null;
  open: boolean;
  /** As long as nobody has scrolled, the last question stands at the top. */
  place?: Place;
  /** Some agents know the talk by it. */
  thread: string;
  /** The talk as the agent wants to have it. */
  messages: Message[];
  turns: Turn[];
  /** The question that is on its way. Somebody can go to another page before its answer comes. */
  asked: string;
  /** What stands in the field. */
  draft: string;
}

const nothing = (): Talk => ({
  time: Date.now(),
  customer: signedIn(),
  open: false,
  thread: newId(),
  messages: [],
  turns: [],
  asked: '',
  draft: '',
});

/** The number belongs to the form of what is kept. Another version of these pages can have another one. */
const key = 'mushop-talk-1';

/** If nobody uses the chat for so long, the talk is gone. */
const hour = 3_600_000;

/** Whether a talk is for whoever sits here now. What a guest has asked goes along when they sign in. */
const isOurs = ({ customer }: Talk) => !customer || customer === signedIn();

/** Reads what the tab has kept, if it is still worth something, and if the same one still answers. */
function read(by?: string): Talk {
  try {
    const talk: Talk = JSON.parse(sessionStorage.getItem(key) ?? '');
    const texts = talk.turns.flatMap(({ question, answer }) => [question.content, answer]);
    const good =
      [talk.thread, talk.asked, talk.draft, ...texts].every((text) => typeof text === 'string') &&
      Array.isArray(talk.messages);
    if (good && Math.abs(Date.now() - talk.time) < hour && isOurs(talk) && (!by || by === talk.by)) {
      const customer = signedIn();
      if (customer !== talk.customer) write({ ...talk, customer }); // From now on it ends when they sign out.
      // A question without an answer stands in the field again. And no page begins with the panel over it.
      const draft = join(talk.asked, talk.draft);
      return { ...talk, customer, open: talk.open && wide.matches, asked: '', draft };
    }
  } catch {
    // There is none, or it is broken.
  }
  write(undefined);
  return nothing();
}

function write(talk: Talk | undefined) {
  try {
    sessionStorage.removeItem(key); // If the new one does not fit, the old one would come back.
    if (talk) sessionStorage.setItem(key, JSON.stringify(talk));
  } catch {
    // This browser keeps nothing. Then the talk ends with the page.
  }
}

const join = (...texts: string[]) => texts.filter(Boolean).join(' ');

/** In such a window the panel stands beside the page, in all others over it. The styles have the same numbers. */
const wide = matchMedia('(width >= 80rem) and (height >= 40rem)');
const touch = matchMedia('(pointer: coarse)');

/** The box that scrolls. In a low window everything in the panel scrolls together. */
const scrolls = (talk?: Element | null) =>
  talk && getComputedStyle(talk).overflowY === 'visible' ? talk.closest('dialog') : talk;
const top = (one: Element) => one.getBoundingClientRect().top;
/** A question and the lines of its answer. */
const linesOf = (turn?: Element | null) => [...(turn?.querySelectorAll('h3, .piece') ?? [])];

/** Says who answers, or nothing if the shop has no helper. As long as the API has not said it, the last page knew. */
export function useWho() {
  const { data: settings } = useShop().settings;
  return settings ? settings.chat : read().by;
}

/** Stands at the end of the page: nobody wants to hear the whole talk before every page. A link at the top leads here. */
export const Helper = ({ by }: { by: string }) => (
  <Extra>
    <Chat key={by} by={by} />
  </Extra>
);

/** The chat is an extra. If it breaks, this page goes on without it, and the next one begins a new talk. */
class Extra extends Component<{ children: ReactNode }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidCatch = () => write(undefined);
  render = () => !this.state.broken && this.props.children;
}

/** The talk, and the question that is on its way. */
function useTalk(by: string) {
  const { say: tell, customer } = useShop();
  const [talk, setTalk] = useState(() => read(by));
  const newest = useRef(talk);
  const place = useRef(talk.place);
  /** The question on its way, with the words that have come already. */
  const [growing, setGrowing] = useState<Turn>();
  const request = useRef<AbortController>(undefined);
  const [problem, setProblem] = useState<string>();
  /** What a screen reader says. Nobody can listen to an answer that grows, so it comes when it is complete. */
  const [said, say] = useState<{ answer?: string; text?: string }>({});

  function keep(change: Partial<Talk>) {
    const customer = newest.current.customer ?? signedIn();
    newest.current = { ...newest.current, by, time: Date.now(), customer, place: place.current, ...change };
    setTalk(newest.current);
    write(newest.current);
  }

  function begin(talk = nothing()) {
    request.current?.abort();
    request.current = undefined;
    setGrowing(undefined);
    setProblem(undefined);
    say({});
    place.current = talk.place;
    keep({ ...talk, open: newest.current.open });
  }

  // The page has found out who is signed in. From now on the talk is theirs, and ends when they are not anymore.
  useEffect(() => {
    if (!isOurs(newest.current)) begin();
    else if (customer.data) keep({ time: newest.current.time });
  }, [customer.data]);

  // After "back" a browser can show a kept copy of this page.
  useWindow('pageshow', (event) => (event as PageTransitionEvent).persisted && begin(read(by)));
  // In another tab somebody has signed in or out.
  useWindow('storage', (event) => {
    if ((event as StorageEvent).key !== mark) return;
    if (isOurs(newest.current)) keep({});
    else begin();
  });
  // The hour passes on a page that stays open, too.
  const forget = useEffectEvent(() => begin());
  useEffect(() => {
    const timer = setTimeout(forget, talk.time + hour - Date.now());
    return () => clearTimeout(timer);
  }, [talk.time]);

  /** Asks, and says at the end whether the question stands in the field again. */
  async function ask(words: string) {
    const content = words.trim();
    if (!content) return;
    if (request.current)
      return say({ text: 'The last answer is still on its way. Your new question waits in the field.' });
    const stop = new AbortController();
    request.current = stop;
    const { thread, messages, turns, draft } = newest.current;
    const question = { id: newId(), role: 'user', content };
    place.current = undefined;
    keep({ asked: content, draft: words === draft ? '' : draft });
    setGrowing({ question, answer: '' });
    setProblem(undefined);
    say({});

    const sent = fit([...messages, question]);
    const earlier = turns.map((turn) => turn.question);
    const answer = new Answer(sent.slice(0, -1), question, earlier);
    let why: string | undefined;
    const slow = setTimeout(() => say((now) => (now.text ? now : wait)), 400);
    const late = setTimeout(() => {
      why = 'The helper took too long. Try again with a simpler question.';
      stop.abort();
    }, 130_000); // The API itself gives up after two minutes.
    try {
      for await (const step of api.askHelper(thread, sent, stop.signal)) {
        const before = answer.text;
        answer.follow(step);
        if (answer.text !== before) setGrowing({ question, answer: answer.text });
        if (answer.tooLong) throw new api.Problem('The answer got too long, so it ends here.');
      }
    } catch (error) {
      if (!stop.signal.aborted) why = api.explain(error);
    }
    clearTimeout(slow);
    clearTimeout(late);
    if (request.current !== stop) return; // Somebody has started over.
    request.current = undefined;

    const { text } = answer;
    const { open, draft: next } = newest.current;
    const silent = !pieces(text).length;
    if (silent && !stop.signal.aborted) why ??= 'The helper had nothing to say. Ask in other words.';
    const spoken = { answer: text, text: why };
    flushSync(() => {
      setGrowing(undefined);
      setProblem(why);
      say(spoken);
      keep({
        asked: '',
        // Words that have come stay, whatever happened then. Without any, the question goes back into the field.
        ...(silent
          ? { draft: join(content, next) }
          : { turns: [...turns, { question, answer: text }].slice(-20), messages: fit(answer.finish()) }),
        // An agent that remembers can be in the middle of something. So it gets the talk under another name.
        ...((why || stop.signal.aborted) && { thread: newId() }),
      });
    });
    setTimeout(() => say((now) => (now === spoken ? {} : now)), 5000); // Nobody has to find it twice.
    // Not in place of the news on which somebody is with the pointer or the keyboard.
    if (!open && !document.querySelector('.news:is(:hover, :focus-within)'))
      tell({ text: why ?? 'The helper has answered.', cart: false });
    return silent && !next;
  }

  return {
    ...talk,
    turns: growing ? [...talk.turns, growing] : talk.turns,
    growing,
    problem,
    said,
    place,
    keep,
    ask,
    stop: () => request.current?.abort(),
    startOver: () => begin(),
  };
}

function Chat({ by }: { by: string }) {
  const { news } = useShop();
  const talk = useTalk(by);
  const [beside, setBeside] = useState(wide.matches);
  const panel = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const seen = useRef<Element>(undefined);
  const size = () => `${panel.current?.offsetWidth}x${panel.current?.offsetHeight}`;
  /** Where these pages have scrolled to last, and how large the panel was then. */
  const own = useRef<{ top?: number; size?: string }>({});
  const isHere = () => panel.current?.contains(document.activeElement);

  /** Whether somebody uses real keys. Those of a touch screen come over the talk when the field gets the focus. */
  const keys = useRef(!touch.matches);
  useWindow('pointerdown', () => {
    keys.current = !touch.matches;
  });
  useWindow('keydown', (event) => {
    keys.current ||= (event as KeyboardEvent).key === 'Tab';
  });

  /** What has the focus in the panel. If it goes away, somebody goes on in the same place as after a question. */
  const focused = useRef<Element>(undefined);
  /** The same, once somebody has scrolled away from it and reads on. */
  const left = useRef<Element>(undefined);
  useLayoutEffect(() => {
    if (!focused.current || focused.current.isConnected) return;
    focused.current = undefined;
    goOn();
  });

  /** Puts the focus where somebody goes on: into the field, or else on the talk, without a frame there. */
  const goOn = () =>
    panel.current
      ?.querySelector<HTMLElement>(keys.current ? 'input' : '.talk')
      ?.focus({ focusVisible: keys.current, preventScroll: true }); // The talk itself knows where it has to stand.

  /** The panel takes room from the page, or gives it back. What somebody looks at there stays where it is. */
  function change(talks: Partial<Talk>) {
    calm();
    const inSight = (one?: Element) => one && top(one) > 100 && top(one) < innerHeight - 100;
    // The same as the last time if it is still there. So closing takes back what opening has done.
    if (!inSight(seen.current))
      seen.current = [...document.querySelectorAll('main a'), ...document.querySelectorAll('main *')].find(inSight);
    const before = seen.current && top(seen.current);
    flushSync(() => talk.keep(talks));
    if (scrollY && seen.current && before) scrollBy(0, top(seen.current) - before);
  }

  /** If somebody has scrolled, they read the first line that is in sight now. */
  function look() {
    const box = scrolls(panel.current?.querySelector('.talk'));
    // A click beside the panel has closed it already. Or it has another size now, and `stay` comes next.
    if (!panel.current?.open || !box || size() !== own.current.size) return;
    if (box.scrollTop === own.current.top) return;
    own.current.top = undefined;
    const { top: from, bottom: to } = box.getBoundingClientRect();
    const isWhole = ({ top, bottom }: DOMRect) => top > from - 1 && bottom < to + 1;
    left.current = focused.current && !isWhole(focused.current.getBoundingClientRect()) ? focused.current : undefined;
    const isInSight = (one: Element) => one.getBoundingClientRect().bottom > from + 8; // Less than that has no words.
    const turns = [...box.querySelectorAll('.turn')];
    const turn = turns.find(isInSight) ?? turns.at(-1);
    const lines = linesOf(turn);
    const line = lines.find(isInSight) ?? lines.at(-1);
    if (!turn || !line) return;
    const below = top(line) - from;
    talk.place.current = { question: turn.id, line: lines.indexOf(line), below, width: line.clientWidth };
  }

  /** With the keyboard of a phone somebody writes as long as they are in the field, until they scroll away from it. */
  const isTyping = () => !keys.current && document.activeElement?.id === 'ask' && focused.current !== left.current;

  /** In a low window the field is the end of all that scrolls. The keyboard of a phone can make such a window. */
  function toField(box: Element) {
    box.scrollTop = box.scrollHeight;
    own.current = { top: box.scrollTop, size: size() };
  }

  // Words that come would push the field away from somebody who writes the next question there.
  useLayoutEffect(() => {
    const box = isTyping() && scrolls(panel.current?.querySelector('.talk'));
    if (box && box === panel.current) toField(box);
  }, [talk.growing]);

  /** What they read stays where it is, whatever comes or goes above it. If nobody has scrolled, that is the last question. */
  function stay(list: HTMLElement | null, isResize = false) {
    const box = scrolls(list);
    if (!list || !box) return;
    const isLow = box !== list;
    const last = list.querySelector('.turn:last-child');
    // Of a long question only the end is in sight, so that half of the talk is free for its answer.
    const above = Math.max(0, (last?.querySelector('h3')?.offsetHeight ?? 0) - box.clientHeight / 2);
    list.style.setProperty('--above', `${above}px`);

    // Its question can be gone, or has never got an answer.
    if (talk.place.current && !document.getElementById(talk.place.current.question)) talk.place.current = undefined;
    const { current: place } = talk.place;
    const line = linesOf(place ? document.getElementById(place.question) : last)[place?.line ?? 0];
    let below = place?.below ?? Number.parseFloat(getComputedStyle(list).paddingTop) - above;
    // When a phone is turned, the words of a long line that are above the top take fewer rows, or more.
    if (place && line && below < 0) below *= place.width / line.clientWidth;
    // The keyboard of a phone comes and goes with a resize. While somebody writes, what they have read before stays the place.
    if (isResize && !keys.current) left.current = undefined;
    const isWriting = !place && !talk.growing && (talk.draft || (!last && keys.current));
    if (isLow && (isTyping() || isWriting)) return toField(box);
    if (line) box.scrollTop += top(line) - top(box) - below;
    own.current = { top: box.scrollTop, size: size() };
  }

  // "resize" of the window is no help here: Safari can send it before the panel has its new size.
  const resized = useEffectEvent(() => stay(panel.current?.querySelector<HTMLElement>('.talk') ?? null, true));
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => resized());
    if (panel.current) observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);

  // The news takes room from the talk, and so does another window. Somebody with a keyboard has to see where they are.
  useLayoutEffect(() => {
    const { current: one } = focused;
    if (one !== left.current && one?.matches('.talk :focus-visible')) one.scrollIntoView({ block: 'nearest' });
  }, [news, beside]);

  function show() {
    change({ open: true });
    goOn();
  }

  function hide() {
    // Safari gives a button no focus when it is clicked. Then nobody has it.
    const here = isHere() || document.activeElement === document.body;
    look();
    // In a low window "Close" scrolls along. Where it is in sight, above the talk, nobody reads.
    const list = panel.current?.querySelector('.talk');
    const box = scrolls(list);
    if (list && box && top(list) > top(box)) talk.place.current = undefined;
    change({ open: false });
    if (here) button.current?.focus();
  }

  const resize = () => {
    if (matchMedia('print').matches) return; // Paper is narrow, but only for a moment.
    setBeside(wide.matches);
    // Now the panel would come over the page. It does so only for somebody who is in it.
    if (!wide.matches && !isHere()) talk.keep({ open: false });
  };
  useWindow('change', resize, wide);
  // On the next page the talk stands at the same place. This alone does not mean that somebody uses it.
  useWindow('pagehide', () => {
    look();
    if (talk.open) talk.keep({ time: talk.time });
  });

  return (
    // Whoever holds the Enter key presses nothing twice, and nothing that comes in its place.
    <aside
      id="helper"
      aria-label="Helper"
      onKeyDown={(event) => event.repeat && event.key === 'Enter' && event.preventDefault()}
    >
      <dialog
        ref={panel}
        aria-labelledby="helper-name"
        closedby={beside ? 'none' : 'any'}
        onCancel={(event) => {
          // Nothing takes a click for a moment, and the browser thinks that it was beside the panel.
          if (getComputedStyle(document.body).pointerEvents === 'none') event.preventDefault();
        }}
        onClose={() => talk.open && !panel.current?.open && hide()}
        onKeyDown={(event) => event.key === 'Escape' && !event.nativeEvent.isComposing && hide()}
        onFocus={(event) => {
          focused.current = event.target;
        }}
        onBlur={(event) => {
          // Somebody who only looks at another window comes back to it.
          if (document.activeElement !== event.target) focused.current = undefined;
        }}
        onScrollCapture={look}
      >
        {talk.open && <Panel by={by} talk={talk} beside={beside} goOn={goOn} stay={stay} hide={hide} />}
      </dialog>
      {/* The link at the top leads to this button, or else to the field, and gives it the focus. */}
      <button
        type="button"
        id={talk.open ? undefined : 'ask'}
        className="main"
        aria-haspopup="dialog"
        ref={button}
        onClick={show}
      >
        <img src="/cat.svg" alt="" width="32" height="32" />
        <span>Ask the helper</span>
      </button>
    </aside>
  );
}

interface PanelProps {
  by: string;
  talk: ReturnType<typeof useTalk>;
  beside: boolean;
  goOn: () => void;
  stay: (list: HTMLElement | null) => void;
  hide: () => void;
}

const examples = ['Find a brush under 15 dollars', 'Show me bowls for a small cat'];
/** As long as the catalog has not come. Always the same, so that nothing is taken apart again. */
const none: api.Product[] = [];

function Panel({ by, talk, beside, goOn, stay, hide }: PanelProps) {
  const { turns, growing, draft, said, problem } = talk;
  const isAgent = by !== 'rules';
  const products = useLoad(api.getProducts);
  const list = useRef<HTMLElement>(null);
  const send = useRef<HTMLButtonElement>(null);
  const focus = useRef<Element>(null);
  /** When "Stop" was pressed with a key, or went away under one. */
  const stopped = useRef(0);

  useLayoutEffect(() => {
    const dialog = list.current?.closest('dialog');
    if (!dialog) return;
    if (beside)
      dialog.open = true; // The attribute alone leaves the focus where it is.
    else {
      dialog.inert = true; // or it takes the focus for a moment, and Safari scrolls there later
      dialog.showModal();
      dialog.inert = false;
    }
    if (focus.current instanceof HTMLElement) focus.current.focus({ preventScroll: true });
    return () => {
      focus.current = dialog.contains(document.activeElement) ? document.activeElement : null;
      dialog.close();
    };
  }, [beside]);

  // A new question moves to the top, so that there is room for its answer. The oldest one goes away, and the cards take
  // room, too.
  useLayoutEffect(
    () => stay(list.current),
    [turns[0]?.question.id, turns.at(-1)?.question.id, turns.length && products.data],
  );
  useLayoutEffect(() => {
    if (talk.place.current) stay(list.current);
  }, [!growing]);
  // Safari can draw all this before it has the styles, and then nothing here has its size yet.
  useWindow('load', () => stay(list.current));

  // "Stop" is "Ask" now, perhaps right under a finger, or under a key.
  useLayoutEffect(() => {
    if (growing || !send.current) return;
    calm(send.current);
    if (document.activeElement === send.current) stopped.current = Date.now();
  }, [!growing]);

  // The answer is said once, so it does not change when the products come after it.
  const spoken = useMemo(() => join(said.answer ? inWords(said.answer, products.data) : '', said.text ?? ''), [said]);

  async function ask(words: string) {
    calm(); // The examples go away.
    goOn();
    if (products.problem) products.again();
    const isBack = await talk.ask(words);
    // A question that did not work stands in the field again, and other words take its place.
    const field = send.current?.form?.querySelector('input');
    if (isBack && field === document.activeElement) field?.select();
  }

  return (
    <>
      <div className="top">
        <h2 id="helper-name">The shop's helper</h2>
        <button
          type="button"
          onClick={() => {
            calm();
            talk.startOver();
            goOn();
          }}
        >
          Start over
        </button>
        <button type="button" onClick={hide}>
          Close
        </button>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: The keyboard can scroll it only when it has the focus. */}
      <section className="talk" aria-label="The talk with the helper" tabIndex={0} ref={list}>
        <p>Hello. What does your cat need?</p>
        <p id="helper-who" className="soft">
          {isAgent
            ? 'An AI agent answers here, and it can be wrong. It gets everything that you write here.'
            : 'I am no AI, only a few rules, and I understand simple sentences.'}
        </p>
        {!turns.length && (
          <p className="buttons">
            {examples.map((example) => (
              <button key={example} type="button" onClick={() => ask(example)}>
                {example}
              </button>
            ))}
          </p>
        )}
        {turns.map(({ question, answer }) => (
          <div key={question.id} id={question.id} className="turn">
            <h3>
              <span className="unseen">You: </span>
              {question.content}
            </h3>
            <Reply answer={answer} products={growing?.question === question ? undefined : (products.data ?? none)} />
          </div>
        ))}
      </section>
      {!beside && <News />}
      {/* One place for both: a screen reader would leave out the answer if what went wrong came from another one. */}
      <p className="unseen" role="status">
        {spoken}
      </p>
      {problem && <p className="problem">{problem}</p>}
      <form
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          ask(draft);
        }}
      >
        <Field
          label="Your question"
          id="ask"
          value={draft}
          onChange={(event) => talk.keep({ draft: event.target.value })}
          maxLength={2000}
          autoComplete="off"
          enterKeyHint="send"
          aria-describedby={isAgent ? 'helper-who helper-not' : 'helper-who'}
        />
        {/* The same button, so it keeps the focus when the answer is there. */}
        <button
          ref={send}
          type={growing ? 'button' : 'submit'}
          className={growing ? undefined : 'main'}
          onClick={(event) => {
            // The Enter key clicks here, too, also from the field.
            if (!growing && Date.now() - stopped.current > 500) return;
            event.preventDefault(); // It is "Ask" again before this click is over, and would send the question once more.
            if (!growing) return;
            if (!event.detail) stopped.current = Date.now();
            talk.stop();
            goOn();
          }}
        >
          {growing ? 'Stop' : 'Ask'}
        </button>
        {isAgent && (
          <p id="helper-not" className="soft">
            Do not write a password, a card number or an address.
          </p>
        )}
      </form>
    </>
  );
}

/** As long as an answer grows, there are no `products`, and only its words. */
function Reply({ answer, products }: { answer: string; products?: api.Product[] }) {
  const parts = useMemo(() => pieces(answer, products), [answer, products]);
  if (!parts.length) return <p className="waiting">{wait.text}</p>;
  return parts.map(({ line, text, products: named, list }) => (
    <div key={line} className="piece">
      {text && <p>{text}</p>}
      {list && products && (
        <a className="button" href={list}>
          See the list
        </a>
      )}
      {named.map((product) => (
        <div key={product.id} className="card">
          <img src={product.pictures[0]} alt="" width="56" height="56" />
          <div>
            <a href={address('product', 'id', product.id)}>{product.title}</a>
            <p>
              <b>{money(product.price)}</b> <span className="soft">{stock(product)}</span>
            </p>
          </div>
          <AddButton product={product} />
        </div>
      ))}
    </div>
  ));
}

/** What the page shows of an answer: also the name and the price of a product of which the helper has only said the id. */
const inWords = (answer: string, products?: api.Product[]) =>
  pieces(answer, products)
    .map(({ text, products: named, list }) =>
      join(
        text,
        ...named.map((one) => `${one.title}, ${money(one.price)}, ${stock(one)}.`),
        list ? 'See the list.' : '',
      ),
    )
    .join('\n');
