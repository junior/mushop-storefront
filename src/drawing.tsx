// The drawing on the About page: the parts of the shop, the ways between them, and one request on its way.
import { Fragment } from 'react';
import { type IconName, shapes } from './icons.tsx';

export type Color = 'orange' | 'violet' | 'blue' | 'pink' | 'yellow' | 'lavender' | 'green';

const parts = {
  you: { name: 'You', note: 'in a browser', icon: 'person', color: 'orange' },
  assistant: { name: 'AI assistants', note: 'over MCP or plain HTTP', icon: 'spark', color: 'violet' },
  pages: { name: 'Storefront', note: 'the pages you see', icon: 'window', color: 'blue' },
  catalog: { name: 'Catalog', note: 'products and pictures', icon: 'book', color: 'pink' },
  cart: { name: 'Cart', note: 'what somebody wants', icon: 'cart', color: 'yellow' },
  customer: { name: 'Customer', note: 'sign-in, address, card', icon: 'badge', color: 'lavender' },
  order: { name: 'Order', note: 'payment and shipping', icon: 'box', color: 'green' },
  agent: { name: 'AI agent', note: 'answers in the chat', icon: 'spark', color: 'violet' },
} satisfies Record<string, { name: string; note: string; icon: IconName; color: Color }>;

type Part = keyof typeof parts;

/** Where the API answers, and what. */
const doors = {
  '/': 'the pages',
  '/api': 'the rules of the shop',
  '/api/ucp': 'AI assistants',
  '/api/helper': 'the chat',
};

/** The language of each way. The services all speak the same one, and their frame says which. */
const ways = {
  'you-api': 'HTTP',
  'assistant-api': 'UCP',
  'api-pages': 'HTTP',
  'api-catalog': '',
  'api-cart': '',
  'api-customer': '',
  'api-order': '',
  'agent-api': 'MCP',
  'api-agent': 'AG-UI',
};

export type Way = keyof typeof ways;
const allWays = Object.keys(ways) as Way[];

interface Step {
  text: string;
  ways?: Way[];
  /** It goes from the end of its way to the start. */
  back?: boolean;
}

export interface Story {
  name: string;
  /** Always four, because the styles know how long all of them take. */
  steps: [Step, Step, Step, Step];
  /** A part that does not answer. */
  away?: Part;
}

/* Where all of it stands. There are two plans, because in a narrow place the wide one would be too small to read. */

type Point = readonly [x: number, y: number];
type Box = readonly [x: number, y: number, width: number, height: number];
type Direction = 'right' | 'left' | 'down' | 'up';

interface Line {
  /** For the `d` of a path. */
  path: string;
  from: Point;
  to: Point;
  /** Where it goes at its end. */
  end: Direction;
  label: Point;
}

interface Plan {
  size: Point;
  parts: Record<Part, Box>;
  api: Box;
  doors: { top: number; height: number; step: number };
  services: Box;
  lines: Record<Way, Line>;
}

const across = (from: Point, to: Point): Line => {
  const middle = (from[0] + to[0]) / 2;
  return {
    path: `M${from}C${middle} ${from[1]} ${middle} ${to[1]} ${to}`,
    from,
    to,
    end: to[0] > from[0] ? 'right' : 'left',
    label: [middle, (from[1] + to[1]) / 2],
  };
};

const wide: Plan = {
  size: [1112, 562],
  parts: {
    you: [2, 206, 262, 68],
    assistant: [2, 322, 262, 68],
    pages: [848, 14, 262, 68],
    catalog: [848, 134, 250, 68],
    cart: [848, 210, 250, 68],
    customer: [848, 286, 250, 68],
    order: [848, 362, 250, 68],
    agent: [848, 478, 262, 68],
  },
  api: [410, 84, 250, 372],
  doors: { top: 176, height: 60, step: 68 },
  services: [836, 98, 274, 344],
  lines: {
    'you-api': across([264, 240], [410, 240]),
    'assistant-api': across([264, 356], [410, 342]),
    'api-pages': across([660, 206], [848, 48]),
    'api-catalog': across([660, 274], [848, 168]),
    'api-cart': across([660, 274], [848, 244]),
    'api-customer': across([660, 274], [848, 320]),
    'api-order': across([660, 274], [848, 396]),
    'agent-api': across([848, 500], [660, 342]),
    'api-agent': across([660, 410], [848, 524]),
  },
};

const down = (x: number, from: number, to: number): Line => ({
  path: `M${x} ${from}V${to}`,
  from: [x, from],
  to: [x, to],
  end: 'down',
  label: [x, from + 17],
});

/** Down the left side, and then to a part. */
const branch = (y: number, label = y): Line => ({
  path: `M20 404V${y - 12}q0 12 12 12H52`,
  from: [20, 404],
  to: [52, y],
  end: 'right',
  label: [286, label],
});

const narrow: Plan = {
  size: [360, 894],
  parts: {
    you: [1, 2, 170, 60],
    assistant: [189, 2, 170, 60],
    pages: [52, 436, 270, 58],
    catalog: [52, 552, 270, 56],
    cart: [52, 616, 270, 56],
    customer: [52, 680, 270, 56],
    order: [52, 744, 270, 56],
    agent: [52, 832, 270, 60],
  },
  api: [1, 126, 358, 278],
  doors: { top: 206, height: 42, step: 48 },
  services: [42, 514, 290, 296],
  lines: {
    'you-api': down(86, 62, 126),
    'assistant-api': down(274, 62, 126),
    'api-pages': branch(465),
    'api-catalog': branch(580),
    'api-cart': branch(644),
    'api-customer': branch(708),
    'api-order': branch(772),
    'api-agent': branch(862, 848),
    'agent-api': {
      path: 'M322 862h12q12 0 12-12V404',
      from: [322, 862],
      to: [346, 404],
      end: 'up',
      label: [286, 876],
    },
  },
};

const heads: Record<Direction, string> = {
  right: 'm-8-5 8 5-8 5',
  left: 'm8-5-8 5 8 5',
  down: 'm-5-8 5 8 5-8',
  up: 'm-5 8 5-8 5 8',
};

const opposite: Record<Direction, Direction> = { right: 'left', left: 'right', down: 'up', up: 'down' };

/** The number of a step stands before the end of its way. If it goes back, at the start, or beside the other number. */
function placeOf({ from, to, end }: Line, back = false): Point {
  if (end === 'down') return [to[0] + (back ? 27 : 0), to[1] - 21];
  if (end === 'up') return [to[0], to[1] + 21];
  const side = end === 'right' ? 22 : -22;
  return back ? [from[0] + side, from[1]] : [to[0] - side, to[1]];
}

const seconds = 1.6; // for each step

interface DrawingProps {
  story: Story;
  /** With a point that goes along the ways. */
  moves: boolean;
}

export const Drawing = (props: DrawingProps) => (
  <div className="drawing">
    <Picture {...props} plan={wide} name="wide-plan" />
    <Picture {...props} plan={narrow} name="narrow-plan" />
  </div>
);

function Picture({ story, moves, plan, name }: DrawingProps & { plan: Plan; name: string }) {
  const { size, api, services, lines } = plan;
  const steps = story.steps.flatMap(({ ways = [], back }, i) => ways.map((way) => ({ way, back, i })));
  const isAway = (way: Way) => !!story.away && way.endsWith(story.away);
  const state = (way: Way) => (isAway(way) ? 'away' : steps.some((step) => step.way === way) ? 'on' : '');

  return (
    // A new one for every story, so that its point begins with the first step.
    <svg
      key={story.name}
      className={name}
      viewBox={`0 0 ${size}`}
      role="img"
      aria-label="The parts of the shop, and the ways between them. The text around this drawing says the same."
    >
      <rect className="services" {...at(services)} rx="22" />
      <text className="small" x={services[0] + 14} y={services[1] + 24}>
        Microservices
      </text>
      <text className="small" x={services[0] + services[2] - 14} y={services[1] + 24} textAnchor="end">
        HTTP and JSON
      </text>

      {allWays.map((way) => {
        const { path, from, to, end } = lines[way];
        const isBack = steps.some((step) => step.way === way && step.back);
        return (
          <g key={way} className={`way ${state(way)}`}>
            <path d={path} />
            <path d={`M${to}${heads[end]}${isBack ? `M${from}${heads[opposite[end]]}` : ''}`} />
          </g>
        );
      })}
      {moves &&
        steps.map(({ way, back, i }) => (
          <circle
            key={way + i}
            className={back ? 'traveler back' : 'traveler'}
            r="5.5"
            style={{ offsetPath: `path("${lines[way].path}")`, animationDelay: `${i * seconds}s` }}
          />
        ))}

      <Api box={api} doors={plan.doors} />
      {(Object.keys(parts) as Part[]).map((part) => (
        <PartBox key={part} part={part} box={plan.parts[part]} isAway={story.away === part} />
      ))}

      {allWays.map((way) => {
        const text = ways[way];
        const [x, y] = lines[way].label;
        const half = text.length * 4.3 + 9;
        return (
          text && (
            <g key={way} className={/assistant|agent/.test(way) ? 'label ai' : 'label'}>
              <rect x={x - half} y={y - 11.5} width={half * 2} height="23" rx="11.5" />
              <text x={x} y={y + 4.5} textAnchor="middle">
                {text}
              </text>
            </g>
          )
        );
      })}
      {steps.map(({ way, back, i }) => {
        const [x, y] = placeOf(lines[way], back);
        return (
          <g key={way + i} className={`number ${state(way)}`}>
            <circle cx={x} cy={y} r="12" />
            <text x={x} y={y + 4.5} textAnchor="middle">
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const at = ([x, y, width, height]: Box) => ({ x, y, width, height });

function Api({ box, doors: { top, height, step } }: { box: Box; doors: Plan['doors'] }) {
  const [x, y, width] = box;
  const isHigh = height > 50; // enough for two lines
  return (
    <g className="api">
      <rect {...at(box)} rx="24" />
      <image href="/cat.svg" x={x + 16} y={y + 16} width="56" height="56" />
      <text className="name" x={x + 84} y={y + 42}>
        MuShop API
      </text>
      <text className="small" x={x + 84} y={y + 62}>
        one door for everybody
      </text>
      {Object.entries(doors).map(([address, text], i) => {
        const middle = top + i * step + height / 2;
        return (
          <Fragment key={address}>
            <rect className="door" x={x + 10} y={middle - height / 2} width={width - 20} height={height} rx="12" />
            <text className="address" x={x + 24} y={middle + (isHigh ? -5 : 5)}>
              {address}
            </text>
            <text
              className="small"
              x={isHigh ? x + 24 : x + width - 24}
              y={middle + (isHigh ? 15 : 5)}
              textAnchor={isHigh ? 'start' : 'end'}
            >
              {text}
            </text>
          </Fragment>
        );
      })}
    </g>
  );
}

function PartBox({ part, box, isAway }: { part: Part; box: Box; isAway: boolean }) {
  const { name, note, icon, color } = parts[part];
  const [x, y, width, height] = box;
  const middle = y + height / 2;
  const isSmall = width < 200; // no room for the note
  const [size, text] = isSmall ? [32, x + 48] : [40, x + 62];
  return (
    <g className={`part ${isAway ? 'away' : color}`}>
      <rect {...at(box)} rx="16" />
      <rect className="sign" x={x + (isSmall ? 8 : 11)} y={middle - size / 2} width={size} height={size} rx="11" />
      <path d={shapes[icon]} transform={`translate(${x + (isSmall ? 12 : 19)} ${middle - 12})`} />
      <text className="name" x={text} y={middle + (isSmall ? 5.5 : -3)}>
        {name}
      </text>
      {!isSmall && (
        <text className="small" x={text} y={middle + 16}>
          {isAway ? 'does not answer' : note}
        </text>
      )}
    </g>
  );
}
