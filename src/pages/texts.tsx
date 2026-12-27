// The pages that are only text.
import type { ReactNode } from 'react';
import { useWho } from '../helper.tsx';
import { Facts, Next, Nothing, Page } from '../parts.tsx';
import { apiOnGitHub, pagesOnGitHub } from './about.tsx';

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
            <Next href={`${pagesOnGitHub}/issues`}>Write about the pages</Next>
          </p>
          <p>
            <Next href={`${apiOnGitHub}/issues`}>Write about the API</Next>
          </p>
        </section>
      </div>
    </Page>
  );
}

const delivery = {
  'What it costs': 'Shipping is $4.99 for every order, however many things are in it. From $10,000 it is free.',
  'How long it takes': 'We pack for about ten seconds. Then your order says that it is on its way, and there it stays.',
  'Where it goes': 'Nowhere. So please make up an address. Ours is made up as well.',
  'Sending things back': 'Easy, because nothing came. Only the box would have been hard to get back from your cat.',
};

export const Delivery = () => (
  <Page title="Delivery">
    <p className="lead">Nothing leaves this shop. You can still watch an order on its way.</p>
    <Facts facts={delivery} />
  </Page>
);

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
