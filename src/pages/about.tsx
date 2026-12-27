// How the shop is built.
import { useState } from 'react';
import { type Color, Drawing, type Story } from '../drawing.tsx';
import { Icon, type IconName } from '../icons.tsx';
import { Facts, Next, Page } from '../parts.tsx';

export const pagesOnGitHub = 'https://github.com/junior/mushop-storefront';
export const apiOnGitHub = 'https://github.com/junior/mushop-api';
const docs = `${apiOnGitHub}/blob/main/docs`;

const stories: [Story, ...Story[]] = [
  {
    name: 'A person shops',
    steps: [
      { text: 'The browser knows one address for everything: the API.', ways: ['you-api'] },
      { text: 'The pages come from the storefront. They are plain files.', ways: ['api-pages'] },
      {
        text: 'For products, the cart and the sign-in, the API asks the service that knows.',
        ways: ['api-catalog', 'api-cart', 'api-customer'],
      },
      {
        text: 'The API checks the rules of the shop. Then the order service takes the card, or refuses it.',
        ways: ['api-order'],
      },
    ],
  },
  {
    name: 'An AI assistant shops',
    steps: [
      {
        text: 'It speaks the Universal Commerce Protocol (UCP), over MCP or plain HTTP.',
        ways: ['assistant-api'],
      },
      { text: 'It looks for products, in the same catalog that people see.', ways: ['api-catalog'] },
      { text: 'It puts a list together. The shop keeps the list and answers with a link.', ways: ['api-cart'] },
      {
        text: 'A person opens the link and orders. The shop gives assistants no tool for that.',
        ways: ['you-api', 'api-order'],
      },
    ],
  },
  {
    name: 'The helper answers',
    steps: [
      { text: 'Somebody asks for something in the chat.', ways: ['you-api'] },
      {
        text: 'The API passes it on to an AI agent, over AG-UI. Without an agent, a few rules answer.',
        ways: ['api-agent'],
      },
      {
        text: 'The agent shops like every assistant: over MCP, through the same door.',
        ways: ['agent-api', 'api-catalog'],
      },
      {
        text: 'The answer comes while it is written. One click puts things into the cart.',
        ways: ['you-api'],
        back: true,
      },
    ],
  },
  {
    name: 'A service is away',
    away: 'cart',
    steps: [
      { text: 'The cart service stops. The API waits two seconds for it, not longer.', ways: ['api-cart'] },
      {
        text: 'The page says it: "The cart does not answer. Try again in a moment."',
        ways: ['you-api'],
        back: true,
      },
      {
        text: 'The rest of the shop goes on: products, the sign-in, earlier orders.',
        ways: ['api-catalog', 'api-customer', 'api-order'],
      },
      { text: 'When the service is back, the cart works again. No other part has to restart.' },
    ],
  },
];

function Architecture() {
  const [chosen, choose] = useState(stories[0]);
  const [moves, setMoves] = useState(true);
  return (
    <section className="map">
      <h2 id="map">Follow a request</h2>
      <fieldset aria-labelledby="map">
        {stories.map((story) => (
          <label key={story.name}>
            <input type="radio" name="story" checked={story === chosen} onChange={() => choose(story)} />
            {story.name}
          </label>
        ))}
      </fieldset>
      {/* All of them take their room, so that nothing moves when somebody chooses another one. */}
      <div className="follow">
        <div className="steps">
          {stories.map((story) => (
            <ol key={story.name} className={story === chosen ? undefined : 'other'}>
              {story.steps.map(({ text }) => (
                <li key={text}>{text}</li>
              ))}
            </ol>
          ))}
        </div>
        <div className="panel">
          <Drawing story={chosen} moves={moves} />
          <button type="button" onClick={() => setMoves(!moves)}>
            {moves ? 'Stop the movement' : 'Let it move'}
          </button>
        </div>
      </div>
    </section>
  );
}

interface Feature {
  title: string;
  icon: IconName;
  color: Color;
  text: string;
  more: string;
  href: string;
}

const features: Feature[] = [
  {
    title: 'Microservices',
    icon: 'parts',
    color: 'pink',
    text: 'Catalog, cart, customer and order. Each one is a sample inside the API until a service of yours takes its place. It needs only HTTP and JSON, so any language will do.',
    more: 'What a service answers',
    href: `${docs}/services.md`,
  },
  {
    title: 'Open for AI assistants',
    icon: 'spark',
    color: 'violet',
    text: 'The shop follows the Universal Commerce Protocol, over MCP or plain HTTP. Assistants find things and put them together. The order is left to a person.',
    more: 'Connect an assistant',
    href: `${docs}/assistants.md`,
  },
  {
    title: 'A chat for your agent',
    icon: 'chat',
    color: 'orange',
    text: 'A few rules answer there, or an AI agent of yours, written with any framework that speaks AG-UI.',
    more: 'Connect an agent',
    href: `${docs}/helper.md`,
  },
  {
    title: 'At home in Kubernetes',
    icon: 'wheel',
    color: 'blue',
    text: 'With the Gateway API, network policies, and pods without special rights. A gateway can decide which tools an assistant may use.',
    more: 'Run it in a cluster',
    href: `${docs}/kubernetes.md`,
  },
  {
    title: 'Easy to watch',
    icon: 'pulse',
    color: 'green',
    text: 'The API has health checks and metrics, and the ids of a request go with it from one part to the next.',
    more: 'All settings',
    href: `${apiOnGitHub}#settings`,
  },
  {
    title: 'One command to start',
    icon: 'command',
    color: 'yellow',
    text: 'Docker Compose builds and starts all of it, with sample data. It needs no database, no account and no key.',
    more: 'Start it',
    href: `${apiOnGitHub}#start-it`,
  },
];

const jobs = {
  Storefront: 'The pages, as plain files from nginx. Made with React, TypeScript and Vite.',
  'MuShop API':
    'The door to everything: the pages at /, the shop at /api, AI assistants at /api/ucp and the chat at /api/helper. It knows the rules: what a cart may hold, what an order costs, who may see it. One small Go program that needs no other package.',
  Catalog: 'Names, prices and pictures of the products, and how many are left.',
  Cart: 'What somebody wants to buy, and the lists of the helper and of assistants.',
  Customer: 'Accounts and the sign-in, addresses and cards.',
  Order:
    'Takes the payment for a cart, and never twice. It also knows the earlier orders, and which of them are on their way.',
  'AI agent': 'Answers in the chat, if you connect one.',
};

export const About = () => (
  <Page title="How the shop is built">
    <p className="lead">
      MuShop is a demo of a shop that is made of microservices, with one door for people and for AI assistants. Every
      part can be replaced, watched and broken on its own, and that is what it is for.
    </p>
    <Architecture />
    <section>
      <h2>What it shows</h2>
      <ul className="features">
        {features.map(({ title, icon, color, text, more, href }) => (
          <li key={title} className="card">
            <span className={`sign ${color}`}>
              <Icon name={icon} />
            </span>
            <h3>{title}</h3>
            <p>{text}</p>
            <p>
              <Next href={href}>{more}</Next>
            </p>
          </li>
        ))}
      </ul>
    </section>
    <section>
      <h2>What each part does</h2>
      <Facts facts={jobs} />
    </section>
    <section className="strip">
      <h2>Why "Mu"?</h2>
      <p>
        It is the Greek letter for "micro", as in microservices. Say it aloud, and it is almost a "meow". That is why
        the shop is for cats.
      </p>
      <p className="buttons">
        <a className="button" href={pagesOnGitHub}>
          The pages on GitHub
        </a>
        <a className="button" href={apiOnGitHub}>
          The API on GitHub
        </a>
      </p>
    </section>
  </Page>
);
