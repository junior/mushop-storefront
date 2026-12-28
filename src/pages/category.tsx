import { useState } from 'react';
import * as api from '../api.ts';
import { planned, toDepartments } from '../departments.ts';
import { count, Field, Missing, Nothing, Page, Products, parameter } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The products of a department, of a category, or with some words in them. Without any of these, all products. */
function choose(products: api.Product[]) {
  const words = parameter('search').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length)
    return products.filter(({ title, brand, description, categories }) => {
      const text = [title, brand, description, ...categories].join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
  const wanted = parameter('category');
  if (!wanted) return products;
  const departments = toDepartments(products);
  const places = [...departments, ...departments.flatMap((department) => department.categories)];
  return places.find((place) => same(place.name, wanted))?.products ?? [];
}

/** The name of a department or category as the shop writes it. No other, because anybody can write one into a link. */
function title(products: api.Product[] = []) {
  if (parameter('search')) return `Results for "${parameter('search')}"`;
  const wanted = parameter('category');
  const names = [...planned, ...products.flatMap((product) => product.categories)];
  return names.find((name) => same(name, wanted)) ?? (wanted ? 'Products' : 'All products');
}

export function Category() {
  const all = useLoad(api.getProducts);
  const products = all.data && choose(all.data);
  return (
    <Page title={title(all.data)}>
      {!products && <Missing parts={[all]} />}
      {products && products.length > 0 && <Filtered products={products} />}
      {products?.length === 0 && (
        <Nothing text={parameter('search') ? 'Nothing here has these words.' : 'There is nothing here.'} />
      )}
    </Page>
  );
}

type Compare = (a: api.Product, b: api.Product) => number;

const sorts = new Map<string, { text: string; compare: Compare }>([
  ['', { text: 'Our choice', compare: () => 0 }],
  ['price', { text: 'Price, low to high', compare: (a, b) => a.price - b.price }],
  ['price-down', { text: 'Price, high to low', compare: (a, b) => b.price - a.price }],
  ['name', { text: 'Name', compare: (a, b) => a.title.localeCompare(b.title) }],
]);

/** The filter is kept in the address of the page, so it survives a reload, "back", and being sent to a friend. */
function Filtered({ products }: { products: api.Product[] }) {
  const [filter, setFilter] = useState(new URLSearchParams(location.search));
  const [open, setOpen] = useState(false);
  const [cleared, setCleared] = useState(0);
  const [categories, brands] = [api.clean(filter.getAll('only')), api.clean(filter.getAll('brand'))];
  const read = (name: string) => filter.get(name)?.trim() ?? '';
  const [from, to, sort] = [read('from'), read('to'), read('sort')];

  function change(changes: Record<string, string[]>) {
    const next = new URLSearchParams(filter);
    for (const [name, values] of Object.entries(changes)) {
      next.delete(name);
      for (const value of values) if (value) next.append(name, value);
    }
    setFilter(next);
    const query = next.toString();
    try {
      history.replaceState(null, '', query ? `?${query}` : location.pathname);
    } catch {
      // Safari takes only 100 of these in a short time, like while somebody holds an arrow key.
    }
  }

  const shown = products
    .filter((product) => !categories.length || product.categories.some((name) => categories.includes(name)))
    .filter((product) => !brands.length || brands.includes(product.brand))
    .filter((product) => product.price >= (api.cents(Number(from)) || 0))
    .filter((product) => !to || !(product.price > api.cents(Number(to)))) // what is no number limits nothing
    .sort(sorts.get(sort)?.compare);

  return (
    <div className="filtered">
      <div>
        <button type="button" aria-expanded={open} aria-controls="filter" onClick={() => setOpen(!open)}>
          Filter
        </button>
        <form
          id="filter"
          aria-label="Filter"
          className={open ? 'open' : undefined}
          onSubmit={(event) => event.preventDefault()}
        >
          <label className="field">
            Sort by
            <select value={sort} onChange={(event) => change({ sort: [event.target.value] })}>
              {[...sorts].map(([value, { text }]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <Choice
            title="Category"
            values={products.flatMap((product) => product.categories)}
            chosen={categories}
            choose={(only) => change({ only })}
          />
          <Choice
            title="Brand"
            values={products.map((product) => product.brand)}
            chosen={brands}
            choose={(brand) => change({ brand })}
          />
          {/* Firefox takes any words in these fields, and tells nobody of them. Only new fields are surely empty. */}
          <div className="pair" key={cleared}>
            <Field
              label="Price from"
              type="number"
              min="0"
              step="any"
              required={false}
              value={from}
              onChange={(event) => change({ from: [event.target.value] })}
            />
            <Field
              label="Price to"
              type="number"
              min="0"
              step="any"
              required={false}
              value={to}
              onChange={(event) => change({ to: [event.target.value] })}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              change({ only: [], brand: [], from: [], to: [], sort: [] });
              setCleared(cleared + 1);
            }}
          >
            Clear the filter
          </button>
        </form>
      </div>
      <div>
        <p aria-live="polite" className="soft">
          {(shown.length < products.length ? `${shown.length} of ` : '') + count(products.length, 'product')}
        </p>
        {/* A new list whenever it changes, because a screen reader can lose entries that only move. */}
        {shown.length > 0 && <Products key={shown.map(({ id }) => id).join()} products={shown} heading="h2" />}
        {!shown.length && <p>Nothing fits. Clear the filter.</p>}
      </div>
    </div>
  );
}

interface ChoiceProps {
  title: string;
  /** One for each product, so that they can be counted. It is empty for a product that has none. */
  values: string[];
  chosen: string[];
  choose: (chosen: string[]) => void;
}

function Choice({ title, values, chosen, choose }: ChoiceProps) {
  const names = [...new Set(values)].sort();
  if (names.length < 2) return null; // The empty name counts: the only brand is a choice if some products have none.
  return (
    <fieldset>
      <legend>{title}</legend>
      {names.filter(Boolean).map((name) => (
        <label key={name} className="check">
          <input
            type="checkbox"
            checked={chosen.includes(name)}
            onChange={(event) =>
              choose(event.target.checked ? [...chosen, name] : chosen.filter((other) => other !== name))
            }
          />
          {name} <span>{values.filter((value) => value === name).length}</span>
        </label>
      ))}
    </fieldset>
  );
}
