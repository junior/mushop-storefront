/** Every page of the shop and its title. The build writes an HTML file for each of them. */
export const titles = {
  index: 'MuShop',
  catalog: 'Catalog - MuShop',
  category: 'Products - MuShop',
  subcategory: 'Products - MuShop',
  product: 'Product - MuShop',
  cart: 'Your cart - MuShop',
  checkout: 'Checkout - MuShop',
  auth: 'Sign in - MuShop',
  personal: 'Your account - MuShop',
  orders: 'Your orders - MuShop',
  reviews: 'Write a review - MuShop',
  about: 'How the shop is built - MuShop',
  contacts: 'Contact - MuShop',
  delivery: 'Delivery - MuShop',
  faq: 'Questions and answers - MuShop',
  error: 'Something went wrong - MuShop',
  '50x': 'Something went wrong - MuShop',
  '404': 'This page is hiding - MuShop',
};

export type PageName = keyof typeof titles;

/** The page behind an address, if there is one. */
export function pageAt(path: string) {
  const name = path === '/' ? 'index' : (/^\/(\w+)\.html$/.exec(path)?.[1] ?? '');
  return Object.hasOwn(titles, name) ? (name as PageName) : undefined;
}
