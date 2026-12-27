import { useState } from 'react';
import * as api from '../api.ts';
import { count, Departments, Field, Form, Main, Missing, Products } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

export function Home() {
  const products = useLoad(api.getProducts);
  return (
    <Main>
      <section className="hello">
        <div>
          <h1 id="title">Things your cat will pretend not to like</h1>
          <p className="lead">
            Food, feeders, brushes and clean corners for cats with opinions. The box it comes in is free.
          </p>
          <p className="buttons">
            <a className="button main" href="/catalog.html">
              See the catalog
            </a>
            <a className="button" href="/about.html">
              How the shop is built
            </a>
          </p>
        </div>
        <img src="/front.svg" alt="" width="640" height="480" />
      </section>
      {products.data ? <Shelves products={products.data} /> : <Missing parts={[products]} />}
      <Newsletter />
    </Main>
  );
}

function Shelves({ products }: { products: api.Product[] }) {
  return (
    <>
      <section>
        <h2>Departments</h2>
        <Departments products={products} heading="h3" />
      </section>
      <section>
        <h2>Good to start with</h2>
        <Products products={products.slice(0, 8)} heading="h3" />
        <p>
          <a className="button" href="/category.html">
            See all {count(products.length, 'product')}
          </a>
        </p>
      </section>
    </>
  );
}

function Newsletter() {
  const [done, setDone] = useState(false);
  return (
    <section className="strip">
      <h2>News before your cat hears it</h2>
      <Form
        button="Subscribe"
        aria-label="News"
        send={async ({ email = '' }, form) => {
          setDone(false);
          await api.subscribe(email);
          form.reset();
          setDone(true);
        }}
      >
        <Field label="Your e-mail address" name="email" type="email" autoComplete="email" />
      </Form>
      <p aria-live="polite">{done && 'Thank you. This is a demo, so no mail will come.'}</p>
    </section>
  );
}
