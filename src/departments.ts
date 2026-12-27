import type { Product } from './api.ts';

/** The departments of the shop with their categories, the most typical one first. The catalog only knows categories. */
const plan: Record<string, string[]> = {
  Food: ['Dry Food', 'Wet Food', 'Food Pouches', 'Limited Diet'],
  Feeders: ['Bowls', 'Auto Feeders', 'Placemats', 'Storage'],
  Grooming: ['Brushes', 'Grooming Tools', 'Shampoos and Conditioners'],
  'Cat Litter': ['Litter Boxes', 'Litter Accessories', 'Cleaning Supplies', 'Deodorizers'],
};

/** The names that are known before the catalog has answered. */
export const planned = [...Object.entries(plan).flat(2), 'More'];

/** The department of a category. */
export const departmentOf = (category: string) =>
  Object.entries(plan).find(([, categories]) => categories.includes(category))?.[0] ?? 'More';

export interface Department {
  name: string;
  products: Product[];
  categories: { name: string; products: Product[] }[];
}

const inCategory = (products: Product[], name: string) => products.filter((p) => p.categories.includes(name));

/** All departments that have products. Categories that are in no department come last, under "More". */
export function toDepartments(products: Product[]): Department[] {
  const more = new Set(products.flatMap((p) => p.categories).filter((name) => departmentOf(name) === 'More'));
  return Object.entries({ ...plan, More: [...more].sort() })
    .map(([name, names]) => ({
      name,
      products: products.filter((p) => p.categories.some((c) => names.includes(c))),
      categories: names
        .map((name) => ({ name, products: inCategory(products, name) }))
        .filter((category) => category.products.length),
    }))
    .filter((department) => department.products.length);
}
