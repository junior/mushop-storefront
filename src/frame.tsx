// What is around every page: the banner of a preview, the header, the news, the footer and the helper.
import type { ReactNode } from 'react';
import { getVersion } from './api.ts';
import { Helper, useWho } from './helper.tsx';
import { Icon } from './icons.tsx';
import { count, Links, News, parameter, toSignIn } from './parts.tsx';
import { useLoad, useShop } from './shop.tsx';

export function Frame({ children }: { children: ReactNode }) {
  const { data: version = '' } = useLoad(() => getVersion().catch(() => ''));
  const helper = useWho();
  return (
    <>
      <a className="skip" href="#content">
        Skip to the content
      </a>
      {helper && (
        <a className="skip" href="#ask">
          Skip to the helper
        </a>
      )}
      {/beta/i.test(version) && (
        <aside className="preview" aria-label="Preview">
          This is MuShop {version}, a preview. New in it: reviews. <a href="/reviews.html">Write one</a>
        </aside>
      )}
      <Header />
      {children}
      <News />
      <Footer version={version} />
      {helper && <Helper by={helper} />}
    </>
  );
}

const shop = { Catalog: '/catalog.html', About: '/about.html', Contact: '/contacts.html' };
const more = {
  Catalog: '/catalog.html',
  Delivery: '/delivery.html',
  Questions: '/faq.html',
  About: '/about.html',
  Contact: '/contacts.html',
  Cart: '/cart.html',
};

function Header() {
  const { cart, customer } = useShop();
  const items = cart.data?.reduce((sum, line) => sum + line.quantity, 0);
  const inCart = items === undefined ? '' : `, ${items ? count(items, 'item') : 'empty'}`;

  return (
    <header>
      <div className="wide">
        <a className="logo" href="/">
          <img src="/cat.svg" alt="" width="40" height="40" />
          <span>
            <b>Mu</b>Shop
          </span>
        </a>
        <Links name="Shop" links={shop} />
        <search>
          <form action="/category.html">
            <input
              type="search"
              name="search"
              aria-label="Search the shop"
              placeholder="Search the shop"
              defaultValue={parameter('search')}
            />
            <button type="submit" aria-label="Search">
              <Icon name="search" />
            </button>
          </form>
        </search>
        <div className="mine">
          {customer.data && (
            <a href="/personal.html" className="who" aria-label={`${customer.data.firstName}, your account`}>
              <Icon name="person" />
              <span>{customer.data.firstName}</span>
            </a>
          )}
          {/* Neither of them as long as nobody knows. */}
          {customer.data === null && (
            <a
              href={toSignIn()}
              onClick={(event) => {
                event.currentTarget.href = toSignIn(); // The filter has changed the address since.
              }}
            >
              <Icon name="person" />
              Sign in
            </a>
          )}
          <a href="/cart.html" className="cart" aria-label={`Cart${inCart}`}>
            <Icon name="cart" />
            Cart {!!items && <span>{items}</span>}
          </a>
        </div>
      </div>
    </header>
  );
}

function Footer({ version }: { version: string }) {
  return (
    <footer>
      <div className="wide">
        <Links name="More" links={more} />
        <p>
          This is a demo shop. Nothing is paid and nothing is sent. Please do not use a real password, card or address.
        </p>
        <p className="soft">
          {version && `Version ${version} - `}
          <a href="/licenses.txt">Licenses</a>
        </p>
      </div>
    </footer>
  );
}
