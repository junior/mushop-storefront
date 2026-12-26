import { useState } from 'react';
import * as api from '../api.ts';
import { toDepartments } from '../departments.ts';
import { address, count, Field, Form, Main, Missing, Products } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

export function Home() {
  const products = useLoad(api.getProducts);
  const settings = useLoad(api.getSettings);
  return (
    <Main>
      <section className="hello">
        <div>
          <h1 id="title">Things your cat will pretend not to like</h1>
          <p className="lead">
            Food, feeders, brushes and clean corners for cats with opinions. The box it comes in is free.
          </p>
          <p>
            <a className="button" href="/catalog.html">
              See the catalog
            </a>
          </p>
        </div>
        <img src="/front.svg" alt="" width="640" height="480" />
      </section>
      {products.data ? <Shelves products={products.data} /> : <Missing parts={[products]} />}
      {settings.data?.helper && (
        <section className="strip">
          <h2>Not sure what it needs?</h2>
          <p>The helper of the shop finds things and puts them together for you.</p>
          <p>
            <a className="button" href={settings.data.helper}>
              Ask the helper
            </a>
          </p>
        </section>
      )}
      <Newsletter />
    </Main>
  );
}

function Shelves({ products }: { products: api.Product[] }) {
  return (
    <>
      <section>
        <h2>Departments</h2>
        <ul className="departments">
          {toDepartments(products).map(({ name, products, categories }) => (
            <li key={name} className="card">
              <img src={products[0]?.pictures[0]} alt="" width="240" height="240" />
              <h3>
                <a href={address('category', 'category', name)}>{name}</a>
              </h3>
              <ul>
                {categories.map(({ name }) => (
                  <li key={name}>
                    <a href={address('subcategory', 'category', name)}>{name}</a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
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
