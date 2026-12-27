import { type ComponentType, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Frame } from './frame.tsx';
import { About } from './pages/about.tsx';
import { Account } from './pages/account.tsx';
import { Cart } from './pages/cart.tsx';
import { Catalog } from './pages/catalog.tsx';
import { Category } from './pages/category.tsx';
import { Checkout } from './pages/checkout.tsx';
import { Home } from './pages/home.tsx';
import { Orders } from './pages/orders.tsx';
import { ProductPage } from './pages/product.tsx';
import { Reviews } from './pages/reviews.tsx';
import { SignIn } from './pages/sign-in.tsx';
import { Contact, Delivery, NotFound, Questions, Trouble } from './pages/texts.tsx';
import { Shop } from './shop.tsx';
import type { PageName } from './titles.ts';

const pages: Record<PageName, ComponentType> = {
  index: Home,
  catalog: Catalog,
  category: Category,
  subcategory: Category,
  product: ProductPage,
  cart: Cart,
  checkout: Checkout,
  auth: SignIn,
  personal: Account,
  orders: Orders,
  reviews: Reviews,
  about: About,
  contacts: Contact,
  delivery: Delivery,
  faq: Questions,
  error: Trouble,
  '50x': Trouble,
  '404': NotFound,
};

// Every address is a file of its own, and says here which page it is.
const name = document.documentElement.dataset.page as PageName;
const Content = pages[name];

const shop = document.getElementById('shop') as HTMLElement;
createRoot(shop, {
  onUncaughtError(error) {
    reportError(error);
    if (name !== 'error') location.replace('/error.html');
  },
}).render(
  <StrictMode>
    <Shop always={['auth', 'checkout', 'orders', 'personal'].includes(name)}>
      <Frame>
        <Content />
      </Frame>
    </Shop>
  </StrictMode>,
);
