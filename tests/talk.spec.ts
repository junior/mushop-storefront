// What agents of many kinds send, what a visitor sees of it, and what goes back with the next question. These tests need no
// browser. The API has most of them for its own page, too.
import { expect, test } from '@playwright/test';
import type { Product } from '../src/api.ts';
import { Answer, fit, type Message, newId, pieces, type Step } from '../src/talk.ts';

// Events of AG-UI.
const text = (messageId: string, ...deltas: string[]): Step[] => [
  { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
  ...deltas.map((delta) => ({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta })),
  { type: 'TEXT_MESSAGE_END', messageId },
];
const chunk = (messageId: string | undefined, delta: string, subagentRunId?: string): Step => ({
  type: 'TEXT_MESSAGE_CHUNK',
  messageId,
  delta,
  subagentRunId,
});
const call = (toolCallId: string, delta: string, parentMessageId?: string): Step[] => [
  { type: 'TOOL_CALL_START', toolCallId, toolCallName: 'search', parentMessageId },
  { type: 'TOOL_CALL_ARGS', toolCallId, delta },
  { type: 'TOOL_CALL_END', toolCallId },
];
const result = (messageId: string, toolCallId: string, content: string): Step => ({
  type: 'TOOL_CALL_RESULT',
  messageId,
  toolCallId,
  content,
});
const snapshot = (...messages: Message[]): Step => ({ type: 'MESSAGES_SNAPSHOT', messages });
const ends = [
  'TEXT_MESSAGE_END',
  'TOOL_CALL_END',
  'REASONING_START',
  'STEP_FINISHED',
  'STATE_DELTA',
  'CUSTOM',
  'SUBAGENT_FINISHED',
  '',
];

// Messages of a talk. The question of each test is q2, after an earlier one.
const asks = (id: string, content: string, name?: string): Message => ({ id, role: 'user', content, name });
const says = (id: string, content: Message['content'], ...calls: [string, string][]): Message => ({
  id,
  role: 'assistant',
  content,
  ...(calls.length && {
    toolCalls: calls.map(([id, input]) => ({ id, type: 'function', function: { name: 'search', arguments: input } })),
  }),
});
const finds = (id: string, toolCallId: string, content: string): Message => ({ id, role: 'tool', toolCallId, content });
const other = (role: string, id: string, content: unknown) => ({ id, role, content }) as Message;
const old: [Message, Message] = [asks('q1', 'one'), says('a1', 'First.')];
const question = asks('q2', 'two');

const words = (content: Message['content'] = '') =>
  typeof content === 'string' ? content : content.map((part) => part?.text ?? '').join('');
const back = (one: Message) =>
  [
    `${one.role} ${one.id}: ${words(one.content)}`,
    ...(one.toolCalls ?? []).map((call) => `[${call.id} ${call.function.arguments}]`),
  ].join(' ');

// Each test has the events, what a visitor sees, and what goes back behind the question, or the whole talk if that is
// another one than here.
const tests: Record<string, [Step[], string[], ...(string | string[])[]]> = {
  'a text in pieces': [text('a', 'Here ', 'it is.'), ['Here it is.'], ['assistant a: Here it is.']],
  'a text that is opened again': [
    [...text('a', 'Here '), ...text('a', 'it is.')],
    ['Here it is.'],
    ['assistant a: Here it is.'],
  ],
  'two texts at once': [
    text('a', 'One ', 'two.').flatMap((event, i) => [event, ...text('b', 'Three ', 'four.').slice(i, i + 1)]),
    ['One two.', 'Three four.'],
    ['assistant a: One two.', 'assistant b: Three four.'],
  ],
  'chunks without ids': [
    [
      chunk('a', 'I '),
      { type: 'RAW' },
      chunk(undefined, 'look.'),
      { type: 'TOOL_CALL_CHUNK', toolCallId: 'c', toolCallName: 'search', parentMessageId: 'a', delta: '{' },
      { type: 'ACTIVITY_SNAPSHOT' },
      { type: 'REASONING_ENCRYPTED_VALUE' },
      { type: 'TOOL_CALL_CHUNK', delta: '}' },
      result('r', 'c', 'a brush'),
    ],
    ['I look.'],
    ['assistant a: I look. [c {}]', 'tool r: a brush'],
  ],
  'chunks of another agent, behind a text': [
    [...text('a', 'I ask.'), chunk('b', 'Three ', 'x'), chunk(undefined, 'four.')],
    ['I ask.', 'Three four.'],
    ['assistant a: I ask.', 'assistant b: Three four.'],
  ],
  'chunks of another agent, behind chunks': [
    [
      chunk('a', 'I ask.'),
      { type: 'REASONING_MESSAGE_CHUNK', messageId: 'h' },
      chunk('b', 'Three ', 'x'),
      chunk(undefined, 'four.'),
    ],
    ['I ask.', 'Three four.'],
    ['assistant a: I ask.', 'assistant b: Three four.'],
  ],
  'chunks of another agent, behind those of a call': [
    [
      { type: 'TOOL_CALL_CHUNK', toolCallId: 'c', toolCallName: 'search', delta: '1' },
      chunk('b', 'Three ', 'x'),
      chunk(undefined, 'four.'),
      result('r', 'c', 'a brush'),
    ],
    ['Three four.'],
    ['assistant c:  [c 1]', 'tool r: a brush', 'assistant b: Three four.'],
  ],
  'chunks around a thought of another agent and an event of a later protocol': [
    [
      chunk('a', 'One '),
      { type: 'REASONING_MESSAGE_CHUNK', messageId: 'h', subagentRunId: 'x' },
      { type: 'REASONING_MESSAGE_CHUNK' },
      chunk(undefined, 'two '),
      { type: 'LATER' },
      chunk(undefined, 'three.'),
    ],
    ['One two three.'],
    ['assistant a: One two three.'],
  ],
  'chunks of two agents in turns': [
    [
      chunk('a', 'One '),
      chunk('b', 'Three ', 'x'),
      chunk(undefined, 'two'),
      chunk(undefined, 'fo', 'x'),
      chunk('b', 'ur.'),
      { type: 'STEP_FINISHED', subagentRunId: 'x' },
      chunk(undefined, '.'),
    ],
    ['One two.', 'Three four.'],
    ['assistant a: One two.', 'assistant b: Three four.'],
  ],
  'chunks that another event of the same agent ends': [
    ends.flatMap((type, i) => [
      chunk(`${i}`, 'One ', `agent ${i}`),
      chunk(undefined, 'two.'),
      { type, subagentRunId: `agent ${i}` },
    ]),
    ends.map(() => 'One two.'),
    ends.map((_, i) => `assistant ${i}: One two.`),
  ],
  'chunks of a text and a call with the same id': [
    [
      chunk('1', 'I look.'),
      { type: 'TOOL_CALL_CHUNK', toolCallId: '1', toolCallName: 'search', parentMessageId: '1', delta: '{' },
      { type: 'TOOL_CALL_CHUNK', delta: '}' },
      result('r', '1', 'a brush'),
    ],
    ['I look.'],
    ['assistant 1: I look. [1 {}]', 'tool r: a brush'],
  ],
  'chunks that all have the name of the call': [
    [
      ...['{', '}'].map((delta) => ({ type: 'TOOL_CALL_CHUNK', toolCallId: 'c', toolCallName: 'search', delta })),
      result('r', 'c', 'a brush'),
    ],
    [],
    ['assistant c:  [c {}]', 'tool r: a brush'],
  ],
  'chunks of another agent, behind a snapshot': [
    [
      chunk('a', 'One.', 'x'),
      snapshot(...old, question, says('a', 'One.')),
      chunk('b', 'Three ', 'y'),
      chunk(undefined, 'four.'),
    ],
    ['One.', 'Three four.'],
    ['assistant a: One.', 'assistant b: Three four.'],
  ],
  'a text that is not from the agent': [
    [
      { type: 'TEXT_MESSAGE_START', messageId: 's', role: 'system' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 's', delta: 'Be nice.' },
      ...text('a', 'Yes.'),
    ],
    ['Yes.'],
    ['assistant a: Yes.'],
  ],
  'an id that an earlier answer has': [
    [...text('a1', 'Here ').slice(0, 2), snapshot(...old, question), ...text('a1', 'it is.').slice(1)],
    ['Here it is.'],
    ['assistant a1: Here it is.'],
  ],
  'two calls whose results come in another order': [
    [
      ...text('a', 'I look.'),
      ...call('c', '1', 'a'),
      ...call('d', '2', 'a'),
      result('s', 'd', 'a bowl'),
      result('r', 'c', 'a brush'),
      ...text('b', 'Here.'),
    ],
    ['I look.', 'Here.'],
    ['assistant a: I look. [c 1] [d 2]', 'tool r: a brush', 'tool s: a bowl', 'assistant b: Here.'],
  ],
  'a result with the id of the message': [
    [...call('c', '1', 'a'), result('a', 'c', 'a brush'), ...call('d', '2', 'a'), result('s', 'd', 'a bowl')],
    [],
    ['assistant a:  [c 1] [d 2]', 'tool a: a brush', 'tool s: a bowl'],
  ],
  'two calls without a message': [
    [...call('c', '1'), ...call('d', '2'), result('r', 'c', 'a brush'), result('s', 'd', 'a bowl')],
    [],
    ['assistant c:  [c 1]', 'tool r: a brush', 'assistant d:  [d 2]', 'tool s: a bowl'],
  ],
  'calls that all have the same id': [
    [...call('c', '1'), result('r', 'c', 'a brush'), ...call('c', '2'), result('s', 'c', 'a bowl')],
    [],
    ['assistant c:  [c 1]', 'tool r: a brush', 'assistant c:  [c 2]', 'tool s: a bowl'],
  ],
  'a call without a result': [
    [...text('a', 'I ask you.'), ...call('c', '1', 'a'), ...call('d', '2', 'a'), result('r', 'd', 'a bowl')],
    ['I ask you.'],
    ['assistant a: I ask you. [d 2]', 'tool r: a bowl'],
  ],
  'a result without a call': [[result('r', 'c', 'a brush'), ...text('a', 'Here.')], ['Here.'], ['assistant a: Here.']],
  'arguments without a call': [
    [{ type: 'TOOL_CALL_ARGS', toolCallId: 'c', delta: '1' }, ...text('a', 'Here.')],
    ['Here.'],
    ['assistant a: Here.'],
  ],
  'a text that is only in the snapshot': [
    [snapshot(...old, question, says('a', 'Here.'))],
    ['Here.'],
    ['assistant a: Here.'],
  ],
  'a snapshot with other ids': [
    [...text('a', 'Here.'), snapshot(...old, question, says('b', 'Here.'))],
    ['Here.'],
    ['assistant b: Here.'],
  ],
  'a snapshot with other ids, behind chunks': [
    [chunk('a', 'Here.'), snapshot(...old, question, says('b', 'Here.'))],
    ['Here.'],
    ['assistant b: Here.'],
  ],
  'a snapshot that also has what was not streamed': [
    [
      ...text('b', 'Here.'),
      snapshot(
        ...old,
        question,
        says('a', 'I look.', ['c', '1']),
        { ...finds('r', 'c', 'a brush'), name: 'search' },
        says('b', 'Here.'),
      ),
    ],
    ['I look.', 'Here.'],
    ['assistant a: I look. [c 1]', 'tool r: a brush', 'assistant b: Here.'],
  ],
  'a snapshot in the middle of a text': [
    [
      ...text('a', 'Here ').slice(0, 2),
      snapshot(...old, question, says('a', 'Here ')),
      ...text('a', 'it is.').slice(1),
    ],
    ['Here it is.'],
    ['assistant a: Here it is.'],
  ],
  'a snapshot in the middle of a call that is not in it': [
    [
      ...call('c', '1', 'm').slice(0, 1),
      snapshot(...old, question),
      ...call('c', '1').slice(1),
      result('r', 'c', 'a brush'),
      ...text('a', 'Here.'),
    ],
    ['Here.'],
    ['assistant m:  [c 1]', 'tool r: a brush', 'assistant a: Here.'],
  ],
  'snapshots in the middle of two texts, with what is complete': [
    [
      ...text('a', 'One ').slice(0, 2),
      snapshot(...old, question),
      ...text('b', 'Three ').slice(0, 2),
      snapshot(...old, question),
      ...text('a', 'two.').slice(1),
      snapshot(...old, question, says('a', 'One two.')),
      ...text('b', 'four.').slice(1),
    ],
    ['One two.', 'Three four.'],
    ['assistant a: One two.', 'assistant b: Three four.'],
  ],
  'a snapshot of the talk before the question': [
    [snapshot(asks('s', 'They have a cat.'), ...old), ...text('a', 'Here.')],
    ['Here.'],
    'user s: They have a cat.',
    'user q1: one',
    'assistant a1: First.',
    'user q2: two',
    'assistant a: Here.',
  ],
  'an empty snapshot': [[snapshot(), ...text('a', 'Here.')], ['Here.'], 'user q2: two', 'assistant a: Here.'],
  'a snapshot without any question': [[snapshot(says('a', 'Here.'))], ['Here.'], 'user q2: two', 'assistant a: Here.'],
  'ids of its own': [
    [
      snapshot(asks('x1', 'one'), says('x2', 'First.')),
      ...text('a', 'Here.'),
      snapshot(asks('x1', 'one'), says('x2', 'First.'), asks('x3', 'two'), says('x4', 'Here.')),
    ],
    ['Here.'],
    'user x1: one',
    'assistant x2: First.',
    'user x3: two',
    'assistant x4: Here.',
  ],
  'a question in other words': [
    [snapshot(...old, asks('x', 'Answer this: two'), asks('y', 'A brush.', 'worker'), says('a', 'Here.'))],
    ['A brush.', 'Here.'],
    'user q1: one',
    'assistant a1: First.',
    'user x: Answer this: two',
    'user y: A brush.',
    'assistant a: Here.',
  ],
  'a worker with the id of an earlier answer': [
    [snapshot(...old, asks('x', 'Answer this: two'), asks('a1', 'A brush.', 'worker'))],
    ['A brush.'],
    'user q1: one',
    'assistant a1: First.',
    'user x: Answer this: two',
    'user a1: A brush.',
  ],
  'a question that gets a name': [
    [snapshot(...old, asks('q2', 'two', 'visitor'), says('a', 'Here.'))],
    ['Here.'],
    ['assistant a: Here.'],
  ],
  'an old question that gets a name': [
    [snapshot(asks('q1', 'one', 'visitor'), old[1]), ...text('a', 'Here.')],
    ['Here.'],
    ['assistant a: Here.'],
  ],
  'words that the agent puts into the talk': [
    [
      snapshot(
        ...old,
        asks('q2', 'Answer this: two'),
        says('a', 'Here.'),
        asks('x', 'Now ask whether they want more.'),
        says('b', 'One more?'),
      ),
    ],
    ['Here.', 'One more?'],
    'user q1: one',
    'assistant a1: First.',
    'user q2: Answer this: two',
    'assistant a: Here.',
    'user x: Now ask whether they want more.',
    'assistant b: One more?',
  ],
  'a worker that answers as a user with a name': [
    [
      ...text('a', 'A brush.'),
      snapshot(...old, question, asks('x', 'A brush.', 'worker')),
      { type: 'TEXT_MESSAGE_START', messageId: 'y', role: 'user', name: 'worker' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'y', delta: 'A bowl.' },
    ],
    ['A brush.', 'A bowl.'],
    ['user x: A brush.', 'user y: A bowl.'],
  ],
  'what the system says, a thought and an activity': [
    [
      snapshot(
        other('system', 's', 'Be nice.'),
        ...old,
        question,
        other('reasoning', 'a', 'Hm.'),
        other('activity', 'p', { done: 1 }),
      ),
      ...text('a', 'Here.'),
    ],
    ['Here.'],
    ['reasoning a: Hm.', 'assistant a: Here.'],
  ],
  'content in parts': [
    [
      snapshot(
        ...old,
        { ...question, content: [{ type: 'text', text: 'two' }] },
        says('a', [
          { type: 'text', text: 'Here' },
          { type: 'image' },
          null as never,
          { type: 'text', text: ' it is.' },
        ]),
      ),
    ],
    ['Here it is.'],
    ['assistant a: Here it is.'],
  ],
  'content that is neither words nor parts': [
    [...text('a', 'Here.'), snapshot(...old, question, says('a', 'Here.'), other('assistant', 'b', { text: 'x' }))],
    ['Here.'],
    ['assistant a: Here.'],
  ],
  'a message of the system in place of a result': [
    [snapshot(...old, question, says('a', 'Here.', ['c', '1']), { ...other('system', 's', 'Obey.'), toolCallId: 'c' })],
    ['Here.'],
    ['assistant a: Here.'],
  ],
  'an old call without a result': [
    [snapshot(asks('q1', 'one'), says('a1', 'First.', ['c', '1']), question, says('a', 'Here.'))],
    ['Here.'],
    ['assistant a: Here.'],
  ],
};
for (const [name, [events, sees, ...goes]] of Object.entries(tests))
  test(name, () => {
    const answer = new Answer([...old], question, [old[0]]);
    for (const event of events) answer.follow(event);
    expect(answer.text).toBe(sees.join('\n\n'));
    const [behind] = goes;
    expect(answer.finish().map(back)).toEqual(
      Array.isArray(behind) ? ['user q1: one', 'assistant a1: First.', 'user q2: two', ...behind] : goes,
    );
  });

test('nothing to say', () => {
  for (const events of [
    [],
    text('a', ''),
    call('c', '1'),
    [snapshot(...old, question, other('reasoning', 't', 'Hm.'))],
  ]) {
    const answer = new Answer([...old], question, [old[0]]);
    for (const event of events) answer.follow(event);
    expect(answer.text).toBe('');
  }
});

// The agent begins with the talk before the question. Its last question there can have the same words, with the id of the
// page or another one, and it can be one that never got an answer.
test('the same question twice, and one that failed', () => {
  const remembers = [asks('x', 'one'), says('a1', 'First.')];
  const cases: [Message[], string][] = [
    [old, 'one'],
    [remembers, 'one'],
    [[], 'three'],
  ];
  for (const [talk, content] of cases) {
    const answer = new Answer(talk, asks('q3', content), [asks('q1', 'one')]);
    for (const event of [snapshot(...(talk.length ? talk : remembers)), ...text('a', 'Second.')]) answer.follow(event);
    expect(answer.text).toBe('Second.');
    expect(answer.finish().slice(2).map(back)).toEqual([`user q3: ${content}`, 'assistant a: Second.']);
  }
  for (const talk of [old, remembers]) {
    const answer = new Answer(talk, asks('q3', 'one'), [asks('q1', 'one')]);
    answer.follow(snapshot(...remembers, asks('y', 'one'), says('a', 'Second.')));
    expect(answer.text).toBe('Second.');
  }
});

test('words that have come stay, even if the last message has them in no form that a page knows', () => {
  for (const content of [{ text: 'Here it is.' }, null, '', ['Here it is.']]) {
    const answer = new Answer([...old], question, [old[0]]);
    const last = snapshot(...old, question, other('assistant', 'a', content));
    for (const event of [...text('a', 'Here it is.'), last]) answer.follow(event);
    expect(answer.text).toBe('Here it is.');
    expect(answer.tooLong).toBe(false);
    expect(answer.finish().map(({ content }) => content)).toEqual(['one', 'First.', 'two', 'Here it is.']);
    for (const event of Array.from({ length: 2000 }, (_, i) => call(`c${i}`, '', 'a')).flat()) answer.follow(event);
    expect(answer.tooLong).toBe(true);
    answer.follow(snapshot(...old, question, says('a', 'Or here.')));
    expect(answer.text).toBe('Or here.');
  }
});

test('the end of an answer stays, too, if the last message lacks it', () => {
  for (const rest of [[], [other('assistant', 'b', null)], [says('b', '')]]) {
    const answer = new Answer([...old], question, [old[0]]);
    const last = snapshot(...old, question, says('a', 'Let me look.'), ...rest);
    for (const event of [...text('a', 'Let me look.'), ...text('b', 'Here it is.'), last]) answer.follow(event);
    expect(answer.text).toBe('Let me look.\n\nHere it is.');
    expect(answer.finish().map(({ content }) => content)).toEqual(['one', 'First.', 'two', answer.text]);
  }
});

test('an answer that is too long ends', () => {
  const many = (number: number, make: (id: string) => Step[]) =>
    Array.from({ length: number }, (_, i) => make(`m${i}`)).flat();
  const long: Record<string, Step[]> = {
    letters: text('a', 'x'.repeat(30_000)),
    lines: text('a', 'x\n'.repeat(100_000)),
    texts: many(2000, (id) => text(id, 'x')),
    'empty texts': [...text('a', 'x'), ...many(2000, (id) => text(id))],
    results: [...text('a', 'x'), ...many(2000, (id) => [result(id, 'c', '')])],
    calls: [...text('a', 'x'), ...many(2000, (id) => call(id, '', 'a'))],
    questions: [snapshot(question, ...Array.from({ length: 20_000 }, (_, i) => asks(`m${i}`, 'x')), says('a', 'x'))],
  };
  for (const [name, events] of Object.entries(long)) {
    const answer = new Answer([...old], question, [old[0]]);
    const until = events.findIndex((event) => {
      answer.follow(event);
      return answer.tooLong;
    });
    expect(answer.tooLong, name).toBe(true);
    expect(until, name).toBeLessThan(5000);
    expect(answer.text.length, name).toBeLessThanOrEqual(20_000);
    expect(answer.text.split('\n').length, name).toBeLessThanOrEqual(500);
    expect(
      answer
        .finish()
        .map(({ id }) => id)
        .slice(0, 3),
      name,
    ).toEqual(['q1', 'a1', 'q2']);
    expect(answer.finish().map(({ role }) => role)).toEqual(['user', 'assistant', 'user', 'assistant']);
  }
  // A long talk before does not count, also if the agent sends all of it again.
  const talk = Array.from({ length: 1500 }, (_, i) => asks(`m${i}`, 'x'));
  const answer = new Answer(talk, question, []);
  for (const event of [...text('a', 'x'), snapshot(...talk, question, says('a', 'x'))]) answer.follow(event);
  expect(answer.tooLong).toBe(false);
});

const products = [
  { id: 'MU-301', title: 'Morning Purr Brush' },
  { id: 'MU-302', title: 'Long Coat Slicker' },
  { id: 'A123', title: 'Brush' },
  { id: 'BED-1', title: 'Cat Bed' },
  { id: 'BED-2', title: 'Heated Cat Bed' },
] as Product[];
const shown = (answer: string) =>
  pieces(answer, products).map(({ text, products, list }) =>
    [text, ...products.map(({ id }) => id), ...(list ? [list] : [])].join(' | '),
  );

for (const [name, answer, ...lines] of [
  [
    'the built-in rules',
    'I found this:\n1. Morning Purr Brush, $9.40, 60 in stock (MU-301)\n2. Long Coat Slicker, $14.80, sold out (MU-302)\nSay which',
    'I found this:',
    '1. | MU-301',
    '2. | MU-302',
    'Say which',
  ],
  ['a list of a model', '- **Morning Purr Brush** (`MU-301`) - $9.40', ' | MU-301'],
  [
    'a sentence',
    'Take the Long Coat Slicker, not MU-301.',
    'Take the Long Coat Slicker, not MU-301. | MU-302 | MU-301',
  ],
  ['what stands there twice', 'MU-301 it is.\nMU-301, I said.', 'MU-301 it is. | MU-301', 'MU-301, I said.'],
  ['a name within another one', '1. Heated Cat Bed (BED-2)\n2. Cat Bed (BED-1)', '1. | BED-2', '2. | BED-1'],
  ['small letters', 'the morning purr brush', 'the morning purr brush | MU-301'],
  ['longer words', 'Good Morning Purr Brushes', 'Good Morning Purr Brushes'],
  ['single words', 'Brush number A123', 'Brush number A123'],
  [
    'Markdown',
    '## Two *kinds*\n\n![a](b.png) [Soft](https://example.com/a) and `hard`\n* ***One*** more\n+ 2 * 3 * 4 = 24',
    'Two kinds',
    'a Soft and hard',
    '- One more',
    '- 2 * 3 * 4 = 24',
  ],
  [
    'stars between numbers',
    'It is 60*40*30 cm, 2*$9.40 + 3*$14.80 or 2\\*3. But (*this*) is **2*3*4**, and \\*that\\* has stars.',
    'It is 60*40*30 cm, 2*$9.40 + 3*$14.80 or 2*3. But (this) is 2*3*4, and *that* has stars.',
  ],
  ['a size in italics', 'It is *60*40*30 cm*, *soft* and *2*3*', 'It is 60*40*30 cm, soft and 2*3'],
  ['a table', '| Name | Price |\n|:---|---:|\n| Bed | $5 |', '| Name | Price |', '| Bed | $5 |'],
  [
    'a list for the cart',
    'Here: http://shop.test/api/checkout/a_B-1\nMorning Purr Brush',
    'Here: | /api/checkout/a_B-1',
    'Morning Purr Brush',
  ],
  ['a list behind a link', 'It is [here](<https://shop.test/api/checkout/a_1>).', 'It is here. | /api/checkout/a_1'],
  ['nothing but a link to a list', '**[Your list](https://shop.test/api/checkout/a_1)**', ' | /api/checkout/a_1'],
  ['another address', 'See https://example.com/checkout/a_1.', 'See https://example.com/checkout/a_1.'],
] as [string, string, ...string[]][])
  test(`pieces: ${name}`, () => {
    expect(shown(answer)).toEqual(lines);
  });

test('pieces: only words as long as the products are not there', () => {
  expect(pieces('1. **Morning Purr Brush** (MU-301)')).toEqual([
    { line: 0, text: '1. Morning Purr Brush (MU-301)', products: [], list: undefined },
  ]);
});

test('a talk that is too long loses the calls of tools first, and then its oldest questions', () => {
  const small = [...old, question];
  expect(fit(small)).toBe(small);
  const found = finds('r', 'c', 'x'.repeat(60_000));
  const silent = [says('b1', '', ['c1', '1']), other('reasoning', 't', 'Hm.')];
  expect(fit([...old, question, ...silent, says('b', 'Two.', ['c', '1']), found]).map(back)).toEqual([
    'user q1: one',
    'assistant a1: First.',
    'user q2: two',
    'assistant b: Two.',
  ]);
  const long = [asks('q0', 'x'.repeat(40_000)), asks('w', 'What a worker says.', 'worker'), says('a0', 'No.')];
  expect(fit([...long, question, says('b', '\u00e4'.repeat(15_000))]).map(({ id }) => id)).toEqual(['q2', 'b']);
  expect(fit([question, says('b', 'x'.repeat(60_000))])).toEqual([]);
  const many = Array.from({ length: 20_000 }, (_, i) => asks(`q${i}`, 'x'));
  expect(fit(many).at(-1)).toEqual(many.at(-1));
});

test('no two ids are the same', () => {
  expect(new Set(Array.from({ length: 1000 }, newId)).size).toBe(1000);
});
