// The pages that are only text.
import type { ReactNode } from 'react';
import { useWho } from '../helper.tsx';
import { Nothing, Page } from '../parts.tsx';

const pagesOnGitHub = 'https://github.com/junior/mushop-storefront';
const apiOnGitHub = 'https://github.com/junior/mushop-api';

export function About() {
  return (
    <Page title="How the shop is built">
      <p className="lead">
        MuShop is a demo of a web shop that is made of small parts. Every part can be replaced, watched and broken on
        its own, and that is what it is for. The "Mu" is the Greek letter for "micro", as in microservices. Say it
        aloud, and it is almost a "meow". That is why the shop is for cats.
      </p>
      <div
        className="drawing"
        role="img"
        aria-label="People use the storefront. The storefront, AI assistants and the helper use the API. The API uses four parts: catalog, cart, customer and order."
      >
        <span className="half round">People</span>
        <span className="half round">AI assistants, helper</span>
        <span className="half down">Storefront</span>
        <span className="half line" />
        <span className="all">API</span>
        <span>Catalog</span>
        <span>Cart</span>
        <span>Customer</span>
        <span>Order</span>
      </div>
      <dl className="parts">
        <dt>Storefront</dt>
        <dd>
          The pages that you see. They are plain files, made with React and TypeScript, and they ask the API for
          everything else. <a href={pagesOnGitHub}>Source of the storefront</a>
        </dd>
        <dt>API</dt>
        <dd>
          It knows the rules of the shop: what a cart may hold, what an order costs, who may see it.{' '}
          <a href={apiOnGitHub}>Source of the API</a>
        </dd>
        <dt>Catalog, cart, customer, order</dt>
        <dd>Each is either a sample inside the API or a service of its own. The pages do not notice the difference.</dd>
        <dt>AI assistants</dt>
        <dd>
          They shop through the same API, without these pages. An assistant can find things and put them together, but
          only a person can order.
        </dd>
        <dt>Helper</dt>
        <dd>
          The shop's own, at the bottom right of every page. A few rules answer there, or an AI agent that the shop is
          connected to. A shop can also do without it.
        </dd>
      </dl>
    </Page>
  );
}

export function Contact() {
  return (
    <Page title="Contact">
      <div className="columns">
        <section className="card">
          <h2>The shop</h2>
          <p>It is as made up as the products, so please do not visit or call.</p>
          <address>
            MuShop
            <br />9 Lives Lane
            <br />
            Purrville
            <br />
            +1 555-0100
          </address>
          <p>Open every day from 10:00 to 22:00, naps not included.</p>
        </section>
        <section className="card">
          <h2>The program</h2>
          <p>This part is real. Did you find a mistake, or do you have an idea?</p>
          <p>
            <a href={`${pagesOnGitHub}/issues`}>Write about the pages</a>
          </p>
          <p>
            <a href={`${apiOnGitHub}/issues`}>Write about the API</a>
          </p>
        </section>
      </div>
    </Page>
  );
}

export function Delivery() {
  return (
    <Page title="Delivery">
      <p className="lead">Nothing leaves this shop. You can still watch an order on its way.</p>
      <dl className="parts">
        <dt>What it costs</dt>
        <dd>Shipping is $4.99 for every order, however many things are in it. From $10,000 it is free.</dd>
        <dt>How long it takes</dt>
        <dd>We pack for about ten seconds. Then your order says that it is on its way, and there it stays.</dd>
        <dt>Where it goes</dt>
        <dd>Nowhere. So please make up an address. Ours is made up as well.</dd>
        <dt>Sending things back</dt>
        <dd>Easy, because nothing came. Only the box would have been hard to get back from your cat.</dd>
      </dl>
    </Page>
  );
}

/** `helper`: who answers in the chat, if there is one. */
const questions = (helper?: string): Record<string, ReactNode> => ({
  'Is this a real shop?':
    'No. It is a demo that shows how a shop can be built from small parts. The products, the prices and the address are made up.',
  'What do I pay with?':
    'With one of two test cards. One is accepted and the other one is refused, so you can see both. There is no place to type a real card.',
  'What happens to my account?':
    'That depends on the services behind the API. With its sample data, an account is forgotten three days after its last use, or when the API restarts. Please use a password that you use nowhere else.',
  'What does the shop keep in my browser?': (
    <>
      One cookie, so that the API finds your cart and your account again, and a note that somebody is signed in. Without
      the cookie there is no cart and no account.{' '}
      {helper &&
        'This tab also keeps your talk with the helper, until you sign out, press "Start over" or leave it alone for an hour. '}
      Nobody follows you around.
    </>
  ),
  ...(helper && {
    'Who reads what I write to the helper?':
      helper === 'rules'
        ? 'Nobody. A few rules answer, and the shop keeps nothing of it.'
        : 'An AI agent, and whoever runs it. With every question they get all that stands in the chat. So do not write a password, a card number, an address or anything else that is private. An AI agent can also be wrong. What counts is the page of the product and your cart.',
  }),
  'Can an AI assistant shop here?': (
    <>
      Yes, over the Model Context Protocol or plain HTTP. It can find things and put them together, and then you order
      them yourself. <a href={apiOnGitHub}>The API says how</a>
    </>
  ),
  'My cat does not like what I ordered.': 'That is normal. Try the box.',
  'Can I use the shop for my own demo?': (
    <>
      Yes, that is what it is for. The source is open under the Apache License 2.0. <a href={pagesOnGitHub}>Get it</a>
    </>
  ),
});

export function Questions() {
  const helper = useWho();
  return (
    <Page title="Questions and answers">
      <div className="questions">
        {Object.entries(questions(helper)).map(([question, answer]) => (
          <details key={question} className="card">
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </Page>
  );
}

export const NotFound = () => (
  <Page title="This page is hiding">
    <Nothing
      text="There is no page at this address. We looked under the sofa and behind the curtain."
      links={{ 'To the front page': '/', 'See the catalog': '/catalog.html' }}
    />
  </Page>
);

export const Trouble = () => (
  <Page title="Something went wrong">
    <Nothing
      picture="oops"
      text="It was the cat. Please try again in a moment."
      links={{ 'To the front page': '/', Contact: '/contacts.html' }}
    />
  </Page>
);
