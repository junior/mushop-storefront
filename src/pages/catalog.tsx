import { useEffect } from 'react';
import * as api from '../api.ts';
import { toDepartments } from '../departments.ts';
import { address, count, Missing, Page } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

export function Catalog() {
  const products = useLoad(api.getProducts);
  return (
    <Page title="Catalog">
      {products.data ? <Departments products={products.data} /> : <Missing parts={[products]} />}
    </Page>
  );
}

function Departments({ products }: { products: api.Product[] }) {
  // For links like /catalog.html#litter. The browser cannot go there by itself, because the departments come later.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <>
      <div className="catalog">
        {toDepartments(products).map(({ name, products, categories }) => (
          <section key={name} id={name.toLowerCase().split(' ').at(-1)} className="card">
            <img src={products[0]?.pictures[0]} alt="" width="240" height="240" />
            <h2>
              <a href={address('category', 'category', name)}>{name}</a>
            </h2>
            <p className="soft">{count(products.length, 'product')}</p>
            <ul>
              {categories.map(({ name, products }) => (
                <li key={name}>
                  <a href={address('subcategory', 'category', name)}>{name}</a> <span>{products.length}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p>
        <a className="button" href="/category.html">
          See all {count(products.length, 'product')}
        </a>
      </p>
    </>
  );
}
