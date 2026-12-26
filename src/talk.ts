// The talk with the helper, in the form of AG-UI 1.0. The class Answer follows an agent like internal/page/talk.js in
// mushop-api, where that was tried with agents of many kinds.

import type { Product } from './api.ts';

type Content = string | { type: string; text?: string }[];

interface Call {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface Message {
  id: string;
  role: string;
  content?: Content;
  /** A user with a name is another agent. */
  name?: string;
  toolCalls?: Call[];
  toolCallId?: string;
}

export interface Step {
  type: string;
  messageId?: string;
  role?: string;
  name?: string;
  toolCallId?: string;
  toolCallName?: string;
  parentMessageId?: string;
  delta?: string;
  content?: Content;
  messages?: Message[];
  subagentRunId?: string;
  message?: string;
  outcome?: { type?: string };
}

/** Whether a message has the words of an agent. If several work together, some pass on what they found as a user with a name. */
const speaks = (one: Message) => one.role === 'assistant' || (one.role === 'user' && !!one.name);

/** The words of a message, which can come in parts. Some agents send something else as the result of a call. */
const plain = ({ content }: Message) =>
  Array.isArray(content) ? content.map((part) => part?.text).join('') : typeof content === 'string' ? content : '';

/** The result of a call in this message. Some agents give every call the same id, so it is the first one behind the call. */
const result = (talk: Message[], message: Message, call: Call) =>
  talk.slice(talk.indexOf(message) + 1).find((one) => one.role === 'tool' && one.toolCallId === call.id);

/** How many messages and calls of tools a talk has. One that comes from the storage of the browser can be broken. */
const size = (talk: Message[]) => talk.reduce((sum, one) => sum + 1 + (one?.toolCalls?.length ?? 0), 0);

/**
 * A talk after which every agent can go on: the results directly behind their calls, no call without a result, and
 * nothing empty. What the system said stays out too, because the API does not take it from a page.
 */
const tidy = (talk: Message[]) =>
  talk.flatMap((one) => {
    const { toolCalls = [], ...message } = one;
    const calls = toolCalls.flatMap((call) => {
      const found = result(talk, one, call);
      return found ? [{ call, found }] : [];
    });
    if (calls.length)
      return [{ ...message, toolCalls: calls.map(({ call }) => call) }, ...calls.map(({ found }) => found)];
    return ['user', 'reasoning'].includes(one.role) || (one.role === 'assistant' && plain(one)) ? [message] : [];
  });

/**
 * A talk while the last question in it gets its answer. Every event changes the talk in the way that AG-UI says. All ids
 * stay as the agent gave them, because some agents remember the talk and add only what is new.
 */
export class Answer {
  /** What the visitor sees of the answer so far. */
  text = '';
  /** Whether there is more than anybody reads. */
  tooLong = false;
  /** The talk that the agent has got. */
  #sent: Message[];
  #talk: Message[];
  /** The size of the talk without the answer. */
  #before: number;
  /** Where the answer begins, directly behind the question. */
  #since: number;
  #question: Message;
  /** All that was there before, also questions without an answer. */
  #earlier: Message[];
  /** The ids of texts and calls that are still being written. */
  #open = new Set<string>();
  /** The text or call that each agent writes in chunks. */
  #chunks: Record<string, { kind: string; id: string }> = {};

  /** `asked`: all questions before this one, with the ids that the page gave them. */
  constructor(talk: Message[], question: Message, asked: Message[]) {
    this.#sent = [...talk, question];
    this.#talk = [...this.#sent];
    this.#before = size(this.#talk);
    this.#since = this.#talk.length;
    this.#question = question;
    this.#earlier = [...asked, ...talk];
  }

  follow(step: Step) {
    const { type, messageId, toolCallId, delta = '', subagentRunId: agent = '' } = step;
    // The next event of an agent ends what it writes in chunks. Not listed here are events that do not count, and those
    // that AG-UI does not know.
    if (/^(TEXT|TOOL|REASON|STEP|STATE|CUSTOM|SUBAGENT)(?!.*(CHUNK|ENCRYPTED))/.test(type)) delete this.#chunks[agent];
    if (type === 'REASONING_MESSAGE_CHUNK') this.#id(type, messageId, agent); // a thought can take the place of a text
    if (type.startsWith('TEXT_MESSAGE_')) {
      const id = this.#id(type, messageId, agent);
      if (type.endsWith('_END')) return;
      const message = this.#message(id, step.role, step.name);
      message.content = plain(message) + delta;
    } else if (type === 'TOOL_CALL_RESULT') {
      this.#talk.push({ id: messageId ?? '', role: 'tool', toolCallId, content: step.content });
    } else if (type.startsWith('TOOL_CALL_')) {
      const id = this.#id(type, toolCallId, agent);
      const call = type.endsWith('_END') ? undefined : this.#call(id, step.toolCallName, step.parentMessageId);
      if (!call) return;
      call.function.arguments += delta;
    } else if (type === 'MESSAGES_SNAPSHOT') {
      // The whole talk as the agent has it, in place of the one here. If its model does not stream, the words of the
      // answer are only in it. What is still being written can be missing in it.
      const open = this.#said.filter((one) => [one, ...(one.toolCalls ?? [])].some(({ id }) => this.#open.has(id)));
      this.#chunks = {}; // it ends the chunks of every agent
      this.#talk = step.messages ?? [];
      this.#since = this.#find() + 1;
      this.#talk.push(...open.filter((one) => !this.#said.some(({ id }) => id === one.id)));
    } else return; // An agent can think for a long time, and nobody sees anything of that.

    // What has come stays, even if the talk that the agent has at the end lacks the last words, or all of them.
    const now = this.#words;
    const words = now.length < this.text.length && this.text.startsWith(now) ? this.text : now;
    this.text = words.slice(0, 20_000).split('\n', 500).join('\n');
    this.tooLong = this.text !== words || size(this.#talk) - this.#before > 1000;
  }

  /** The whole talk for the next question. If the answer was too long, or this talk lacks some of it, only its words are in it. */
  finish(): Message[] {
    try {
      if (!this.tooLong && this.#words === this.text) return tidy(this.#talk);
    } catch {
      // An agent can send anything.
    }
    return [...this.#sent, { id: newId(), role: 'assistant', content: this.text }];
  }

  get #said() {
    return this.#talk.slice(this.#since);
  }

  get #words() {
    return this.#said.filter(speaks).map(plain).filter(Boolean).join('\n\n');
  }

  /**
   * The id of the text or call that an event is about. A chunk can come without one. Then it goes on with what the same
   * agent writes in chunks, or else with what another one does.
   */
  #id(type: string, id: string | undefined, agent: string) {
    if (id && type.endsWith('_START')) this.#open.add(id);
    if (id && type.endsWith('_END')) this.#open.delete(id);
    if (!type.endsWith('_CHUNK')) return id;
    const kind = type.slice(0, 4);
    const chunks = Object.values(this.#chunks);
    if (id && !chunks.some((one) => one.kind === kind && one.id === id)) this.#chunks[agent] = { kind, id };
    return id ?? [this.#chunks[agent], ...chunks].find((one) => one?.kind === kind)?.id;
  }

  /** The message with this id, or a new one. */
  #message(id = '', role = 'assistant', name?: string) {
    const found = this.#said.findLast((one) => one.id === id && !['tool', 'reasoning'].includes(one.role));
    if (found) return found;
    const message: Message = { id, role, ...(name && { name }) };
    this.#talk.push(message);
    return message;
  }

  /** The call with this id that has no result yet, or a new one. A message can have a text and several calls. */
  #call(id = '', name?: string, parent?: string) {
    const said = this.#said;
    const open = said
      .flatMap((one) => (one.toolCalls ?? []).filter((call) => call.id === id && !result(said, one, call)))
      .at(-1);
    if (open || !name) return open;
    const call: Call = { id, type: 'function', function: { name, arguments: '' } };
    if (parent) {
      const message = this.#message(parent);
      message.toolCalls = [...(message.toolCalls ?? []), call];
    } else this.#talk.push({ id, role: 'assistant', toolCalls: [call] });
    return call;
  }

  /**
   * Where the question stands in a talk that came from the agent. Many agents have ids of their own, so that only the
   * words can tell, and some write the question in another way: then it is the last one. If that is an earlier one, the
   * agent has not come to this one yet, and it goes to the end. A user with a name is an agent, unless the id is that of
   * a question.
   */
  #find() {
    const { id } = this.#question;
    const words = plain(this.#question);
    const isOld = (one: Message, byWords?: boolean) =>
      this.#earlier.some((old) => old.id === one.id || (byWords && plain(old) === plain(one)));
    const asks = (one: Message) => this.#earlier.some((old) => old.id === one.id && !speaks(old));
    const users = this.#talk.filter((one) => one.role === 'user' && (!one.name || one.id === id || asks(one)));
    const found =
      users.findLast((one) => one.id === id) ??
      users.findLast((one) => plain(one) === words && !isOld(one)) ??
      users.slice(-1).find((one) => !isOld(one, true));
    if (!found) this.#talk.splice(users.length ? this.#talk.length : 0, 0, this.#question);
    return this.#talk.indexOf(found ?? this.#question);
  }
}

/** An id that nobody can guess. crypto.randomUUID works only with https or on localhost. */
export const newId = () => crypto.getRandomValues(new Uint32Array(4)).join('-');

/**
 * What of a talk goes along with a question. The API takes 64 kB. If there is more, only the words are left, without the
 * calls of tools, and of them the newest questions with their answers.
 */
export function fit(talk: Message[]): Message[] {
  const size = (part: Message | Message[]) => new TextEncoder().encode(JSON.stringify(part)).length;
  let room = 60_000;
  if (size(talk) < room) return talk;
  const words = talk
    .filter((one) => plain(one) && !['tool', 'reasoning'].includes(one.role))
    .map(({ toolCalls, ...one }) => one);
  let from = words.length;
  for (const [i, one] of [...words.entries()].reverse()) {
    room -= size(one) + 1;
    if (room < 0) break;
    if (one.role === 'user' && !one.name) from = i;
  }
  return words.slice(from);
}

/** A line of an answer, and what the page shows below it. */
export interface Piece {
  line: number;
  text: string;
  /** The products that it names. */
  products: Product[];
  /** The address of a list that the helper has made. */
  list?: string;
}

const list = /<?https?:\/\/[^\s/]+(\/api\/checkout\/[\w-]+)>?/g;

/** Models write Markdown. The page shows the words without its marks, and no link that leads to somewhere else. */
const words = (line: string) =>
  line
    // Nothing but a link to the list: the button below says it.
    .replace(/^[^\p{L}\p{N}]*\[[^[\]]*\]\([^()\s]*\/api\/checkout\/[\w-]+>?\)[^\p{L}\p{N}]*$/u, '')
    .replace(/!?\[([^[\]]*)\]\([^()\s]*\)/g, '$1')
    .replace(list, '')
    .replace(/^\s*#+\s/, '')
    .replace(/^\s*[*+]\s/, '- ')
    .replace(/(?<!\\)(\*{2,3}|__|`)(\S|\S.{0,300}?\S)\1/g, '$2')
    // A single star between letters or numbers stands for "times": 60*40*30 cm.
    .replace(/(?<![\\\p{L}\p{N}])\*(\S|\S.{0,300}?\S)\*(?![\p{L}\p{N}])/gu, '$1')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .trimEnd();

/** Only letters and numbers, with one blank around every word. */
const simple = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

/** Takes an answer apart. A product gets its place where the answer names it first, by its title or its id. */
export function pieces(answer: string, products: Product[] = []): Piece[] {
  // What is on a list already goes into the cart with it. And a single word or number could mean anything.
  const names = (answer.search(list) < 0 ? products : [])
    .flatMap((product) => [product.id, product.title].map((name) => ({ product, name: simple(name) })))
    .filter(({ name }) => / \S+ \S/.test(name))
    .sort((a, b) => b.name.length - a.name.length);
  const shown = new Set<Product>();
  return answer.split('\n').flatMap((whole, line) => {
    let here = simple(whole);
    const found: [number, Product][] = [];
    for (const { product, name } of names) {
      const place = here.indexOf(name);
      if (place < 0) continue;
      found.push([place, product]);
      here = here.replaceAll(name, ` ${'-'.repeat(name.length - 2)} `); // There is no "Cat Bed" in a "Heated Cat Bed".
    }
    const inOrder = found.sort(([a], [b]) => a - b).map(([, product]) => product);
    const named = [...new Set(inOrder)].filter((product) => !shown.has(product));
    for (const product of named) shown.add(product);

    let text = words(whole);
    // If the line says no more than the product does, only its number stays, for "I take the first one".
    const more = named
      .reduce((rest, { id, title }) => rest.replace(id, '').replace(title, ''), text)
      .replace(/\$[\d.,]+|in stock|sold out/gi, '');
    if (named.length && !/\p{L}/u.test(more)) text = /^\d+\./.exec(text)?.[0] ?? '';
    const [address] = [...whole.matchAll(list)].map((found) => found[1]);
    // What is left can be nothing, or only the line under the head of a table.
    return /[^\s|:*_`#=~-]/.test(text) || named.length || address
      ? [{ line, text, products: named, list: address }]
      : [];
  });
}
