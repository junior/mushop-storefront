// What is around every page: the banner of a preview, the header, the news and the footer.
import { type ReactNode, useEffect, useRef } from 'react';
import { getVersion } from './api.ts';
import { count, Links, parameter, toSignIn } from './parts.tsx';
import { useLoad, useShop } from './shop.tsx';

export function Frame({ children }: { children: ReactNode }) {
  const { data: version = '' } = useLoad(() => getVersion().catch(() => ''));
  return (
    <>
      <a className="skip" href="#content">
        Skip to the content
      </a>
      {/beta/i.test(version) && (
        <aside className="preview" aria-label="Preview">
          This is MuShop {version}, a preview. New in it: reviews. <a href="/reviews.html">Write one</a>
        </aside>
      )}
      <Header />
      {children}
      <News />
      <Footer version={version} />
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
            <input type="search" name="search" aria-label="Search the shop" defaultValue={parameter('search')} />
            <button type="submit">Search</button>
          </form>
        </search>
        <div className="mine">
          {customer.data && (
            <a href="/personal.html" aria-label={`${customer.data.firstName}, your account`}>
              {customer.data.firstName}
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
              Sign in
            </a>
          )}
          <a href="/cart.html" className="cart" aria-label={`Cart${inCart}`}>
            Cart {!!items && <span>{items}</span>}
          </a>
        </div>
      </div>
    </header>
  );
}

function News() {
  const { news, say } = useShop();
  const place = useRef<HTMLDivElement>(null);
  // Good news goes away by itself, but not while somebody is on it with the pointer or the keyboard.
  useEffect(() => {
    if (news?.cart === undefined) return;
    const timer = setInterval(() => place.current?.matches(':hover, :focus-within') || say(undefined), 6000);
    return () => clearInterval(timer);
  }, [news, say]);
  return (
    <div className="news" role="status" ref={place}>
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
