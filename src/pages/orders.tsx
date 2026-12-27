import { useEffect, useEffectEvent, useState } from 'react';
import * as api from '../api.ts';
import { address, count, ForCustomers, Missing, money, Next, Nothing, Page, parameter, Totals } from '../parts.tsx';
import { useLoad } from '../shop.tsx';
import { AccountLinks, AddressText } from './account.tsx';
import { LinesText } from './checkout.tsx';

/** What can be the number of an order. For anything else there is the list. */
const id = /^\w[\w.-]*$/.exec(parameter('id'))?.[0] ?? '';
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short' });

export function Orders() {
  // The number comes from the API. The page repeats nothing from its address, because anybody can write a link.
  const [number, setNumber] = useState('');
  return (
    <Page title={number ? `Order ${number}` : id ? 'Your order' : 'Your orders'}>
      <ForCustomers>
        {() => (
          <>
            <AccountLinks />
            {id ? <One onNumber={setNumber} /> : <All />}
          </>
        )}
      </ForCustomers>
    </Page>
  );
}

function All() {
  const orders = useLoad(api.getOrders);
  if (!orders.data) return <Missing parts={[orders]} />;
  if (!orders.data.length) return <Nothing picture="bag" text="You have not ordered anything yet." />;
  return (
    <ul className="lines orders">
      {orders.data.map((order) => (
        <li key={order.id} className="card">
          <h2>
            <a href={address('orders', 'id', order.id)}>Order {order.id}</a>
          </h2>
          <p className="price">{money(order.total)}</p>
          <p className="soft">{date.format(order.date)}</p>
          <p>
            {order.sent ? 'On its way' : 'Being packed'},{' '}
            {count(
              order.lines.reduce((sum, line) => sum + line.quantity, 0),
              'item',
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

function One({ onNumber }: { onNumber: (number: string) => void }) {
  const order = useLoad(async () => {
    const order = await api.getOrder(id);
    if (order) onNumber(order.id);
    return order;
  });
  // Without the catalog the order shows the numbers of the products.
  const products = useLoad(() => api.getProducts().catch(() => []));
  const packing = order.data?.sent === false;

  // Look again while it is being packed, but not forever.
  const look = useEffectEvent(() => api.getOrder(id).then(order.set, () => {}));
  useEffect(() => {
    if (!packing) return;
    let looks = 0;
    const timer = setInterval(() => (looks++ < 6 ? look() : clearInterval(timer)), 5000);
    return () => clearInterval(timer);
  }, [packing]);

  if (order.data === undefined) return <Missing parts={[order]} />;
  if (!order.data) return <Nothing text="There is no such order." links={{ 'All your orders': '/orders.html' }} />;
  const { sent, lines, total, card } = order.data;
  return (
    <>
      <p aria-live="polite" className="good">
        {sent ? 'It is on its way.' : 'We are packing it.'}
      </p>
      <p className="soft">{date.format(order.data.date)}</p>
      <div className="columns">
        <section className="card">
          <h2>Products</h2>
          {products.data ? <LinesText lines={lines} products={products.data} /> : <Missing parts={[products]} />}
          <Totals lines={lines} total={total} />
        </section>
        <section className="card">
          <h2>Address</h2>
          <AddressText address={order.data.address} />
          <h2>Card</h2>
          <p>Card ending in {card.lastDigits}</p>
        </section>
      </div>
      <p>
        <Next href="/orders.html">All your orders</Next>
      </p>
    </>
  );
}
