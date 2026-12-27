import { useEffect } from 'react';
import * as api from '../api.ts';
import { count, Departments, Missing, Page } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

export function Catalog() {
  const products = useLoad(api.getProducts);
  return (
    <Page title="Catalog">
      {products.data ? <Everything products={products.data} /> : <Missing parts={[products]} />}
    </Page>
  );
}

function Everything({ products }: { products: api.Product[] }) {
  // For links like /catalog.html#litter. The browser cannot go there by itself, because the departments come later.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <>
      <Departments products={products} heading="h2" />
      <p>
        <a className="button" href="/category.html">
          See all {count(products.length, 'product')}
        </a>
      </p>
    </>
  );
}
