import { useState } from 'react';
import * as api from '../api.ts';
import { departmentOf, toDepartments } from '../departments.ts';
import { AddButton, address, Missing, money, Nothing, Page, Products, parameter, stock } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

export function ProductPage() {
  const id = parameter('id');
  const product = useLoad(async () => (id ? api.getProduct(id) : null));
  const title = product.data === null ? 'There is no such product' : product.data?.title;
  return (
    <Page title={title ?? 'Product'}>
      {product.data === undefined && <Missing parts={[product]} />}
      {product.data === null && <Nothing text="Perhaps it was here once. Our cat says that it knows nothing." />}
      {product.data && <Details product={product.data} />}
    </Page>
  );
}

function Details({ product }: { product: api.Product }) {
  const [picture, setPicture] = useState(product.pictures[0]);
  const [category = ''] = product.categories;
  const department = departmentOf(category);
  const facts = Object.entries({ Weight: product.weight, Size: product.size, Colors: product.colors });
  return (
    <>
      <nav aria-label="You are here" className="path">
        <ol>
          <li>
            <a href="/catalog.html">Catalog</a>
          </li>
          <li>
            <a href={address('category', 'category', department)}>{department}</a>
          </li>
          <li>
            <a href={address('subcategory', 'category', category)}>{category}</a>
          </li>
        </ol>
      </nav>
      <div className="details">
        <div>
          <img src={picture} alt={product.title} width="480" height="480" />
          {product.pictures.length > 1 && (
            <ul>
              {product.pictures.map((address, i) => (
                <li key={address}>
                  <button
                    type="button"
                    aria-label={`Picture ${i + 1}`}
                    aria-pressed={address === picture}
                    onClick={() => setPicture(address)}
                  >
                    <img src={address} alt="" width="64" height="64" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="soft">{product.brand}</p>
          <p className="price">{money(product.price)}</p>
          <p className={product.stock ? 'good' : 'bad'}>{stock(product)}</p>
          <p>{product.description}</p>
          <dl>
            {facts.map(
              ([name, value]) =>
                value && (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
          <AddButton product={product} large />
        </div>
      </div>
      <More product={product} />
    </>
  );
}

/** Others of the same category, then of the same department. If they cannot be loaded, the page is good without them. */
function More({ product }: { product: api.Product }) {
  const { data: all, problem } = useLoad(api.getProducts);
  // The footer waits for this, or its links would move away from under the pointer.
  if (!all) return problem ? null : <div className="waiting" />;
  const close = all.filter((other) => other.categories.some((name) => product.categories.includes(name)));
  const near = toDepartments(all).filter((department) => department.products.some((other) => other.id === product.id));
  const others = new Set([...close, ...near.flatMap((department) => department.products)]);
  const more = [...others].filter((other) => other.id !== product.id).slice(0, 4);
  if (!more.length) return null;
  return (
    <section>
      <h2>More like this</h2>
      <Products products={more} heading="h3" />
    </section>
  );
}
