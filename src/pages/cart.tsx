import { useState } from 'react';
import * as api from '../api.ts';
import { address, focusOn, Missing, money, Nothing, Page, stock, Totals } from '../parts.tsx';
import { useLoad, useShop } from '../shop.tsx';

export function Cart() {
  const { cart } = useShop();
  const products = useLoad(api.getProducts);
  return <Page title="Your cart">{content()}</Page>;

  function content() {
    if (cart.data?.length === 0) return <Nothing picture="bag" text="Your cart is empty." />;
    if (!cart.data || !products.data) return <Missing parts={[cart, products]} />;
    const known = new Map(products.data.map((product) => [product.id, product]));
    return (
      <div className="cart-page">
        <ul className="lines">
          {cart.data.map((line) => (
            <Row key={line.id} line={line} product={known.get(line.id)} />
          ))}
        </ul>
        <section className="card">
          <h2>Total</h2>
          <Totals lines={cart.data} />
          <p>
            <a className="button main" href="/checkout.html">
              Go to checkout
            </a>
          </p>
        </section>
      </div>
    );
  }
}

function Row({ line, product }: { line: api.Line; product?: api.Product }) {
  const { remove } = useShop();
  const title = product?.title ?? 'This product is gone';
  return (
    <li className="card">
      <img src={product?.pictures[0] ?? '/cat.svg'} alt="" width="96" height="96" />
      <div aria-live="polite">
        <h2>{product ? <a href={address('product', 'id', product.id)}>{title}</a> : title}</h2>
        {product && <p className="soft">{money(line.price)} each</p>}
        {product && product.stock < line.quantity && <p className="bad">{stock(product, line.quantity)}</p>}
      </div>
      {product && <Quantity line={line} title={title} />}
      <p className="price">{money(line.price * line.quantity)}</p>
      <button
        type="button"
        aria-label={`Remove ${title}`}
        onClick={() => {
          remove(line, product?.title);
          focusOn('title'); // In the same moment, or a screen reader would go on to the buttons that were in this line.
        }}
      >
        Remove
      </button>
    </li>
  );
}

const most = 99;

function Quantity({ line, title }: { line: api.Line; title: string }) {
  const { setQuantity } = useShop();
  // What somebody has typed so far, as long as it is not a quantity.
  const [typed, setTyped] = useState<string>();

  function change(text: string) {
    const quantity = Math.min(Math.trunc(Number(text)), most);
    setTyped(quantity > 0 ? undefined : text);
    if (quantity > 0) setQuantity(line, quantity);
  }

  // At the ends a button does nothing. It is not "disabled", because it would lose the focus then.
  function step(by: 1 | -1) {
    const quantity = line.quantity + by;
    if (quantity >= 1 && quantity <= most) setQuantity(line, quantity);
  }

  return (
    <div className="quantity">
      <button
        type="button"
        aria-label={`One less: ${title}`}
        aria-disabled={line.quantity <= 1}
        onClick={() => step(-1)}
      >
        &minus;
      </button>
      <input
        type="number"
        min="1"
        max={most}
        aria-label={`Quantity: ${title}`}
        value={typed ?? line.quantity}
        onChange={(event) => change(event.target.value)}
        onBlur={() => setTyped(undefined)}
      />
      <button
        type="button"
        aria-label={`One more: ${title}`}
        aria-disabled={line.quantity >= most}
        onClick={() => step(1)}
      >
        +
      </button>
    </div>
  );
}
