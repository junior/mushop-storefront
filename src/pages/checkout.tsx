import * as api from '../api.ts';
import {
  address as addressOf,
  ForCustomers,
  Form,
  focusOn,
  leave,
  Missing,
  money,
  Nothing,
  Page,
  Totals,
} from '../parts.tsx';
import { useLoad, useShop } from '../shop.tsx';
import { AddressPart, CardPart } from './account.tsx';

export function Checkout() {
  const { cart } = useShop();
  return (
    <Page title="Checkout">
      <ForCustomers>
        {() => {
          if (!cart.data) return <Missing parts={[cart]} />;
          // Perhaps because of an order whose answer got lost.
          const links = { 'Your orders': '/orders.html', 'See the catalog': '/catalog.html' };
          if (!cart.data.length) return <Nothing picture="bag" text="Your cart is empty." links={links} />;
          return <Purchase lines={cart.data} />;
        }}
      </ForCustomers>
    </Page>
  );
}

/** To compare two carts. Their products can come in any order. */
const contents = (lines: api.Line[]) =>
  lines
    .map(({ id, quantity, price }) => `${id} ${quantity} ${price}`)
    .sort()
    .join();

function Purchase({ lines }: { lines: api.Line[] }) {
  const { cart } = useShop();
  const address = useLoad(api.getAddress);
  const card = useLoad(api.getCard);
  const products = useLoad(api.getProducts);
  const ready = address.data && card.data;
  const missing = address.data === null || card.data === null;

  /** Orders only what this page shows. Another window may have changed the cart since. */
  async function order() {
    let now = lines;
    try {
      const id = await api.placeOrder((found, lost) => {
        now = found;
        if (contents(now) === contents(lines) || (lost && !now.length)) return;
        throw new api.Problem('Your cart has just changed. Please look at it once more.', 409);
      });
      await leave(addressOf('orders', 'id', id));
    } catch (e) {
      if ((e as api.Problem).status === 409) {
        if (!now.length) await focusOn('title'); // With an empty cart the button goes away.
        cart.set(now);
      }
      throw e;
    }
  }

  return (
    <div className="columns">
      <AddressPart address={address} />
      <CardPart card={card} />
      <section className="card">
        <h2>Your order</h2>
        {products.data ? <LinesText lines={lines} products={products.data} /> : <Missing parts={[products]} />}
        <Totals lines={lines} />
        {missing && <p className="soft">First save an address and choose a card.</p>}
        {/* With another card or address, what was wrong with the last one is no longer true. */}
        <Form key={ready ? 1 : 0} button="Place the order" disabled={!ready} send={order} />
      </section>
    </div>
  );
}

export function LinesText({ lines, products }: { lines: api.Line[]; products: api.Product[] }) {
  const titles = new Map(products.map((product) => [product.id, product.title]));
  return (
    <ul className="lines-text">
      {lines.map((line) => (
        <li key={line.id}>
          <span>{`${line.quantity} x ${titles.get(line.id) ?? line.id}`}</span>
          <span>{money(line.price * line.quantity)}</span>
        </li>
      ))}
    </ul>
  );
}
