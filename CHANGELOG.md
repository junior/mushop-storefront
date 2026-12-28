# Changelog

## 3.2.2

Fixed:

- Products without a brand no longer make an empty line in the filter, under "Brand".

## 3.2.1

New:

- From now on, every version is published as an image for amd64 and arm64,
  `ghcr.io/junior/mushop-storefront`. It has a copy of the license.
- The README says how to make an image of your own, by hand or with GitHub, and how to get it into a
  cluster.

Changed:

- "Licenses" at the bottom of every page names the license of the shop itself first, and then those of the
  packages in its pages.

## 3.2.0

New:

- A drawing on the page "About" has all parts of the shop, the ways between them and the languages spoken
  there, with UCP, MCP and AG-UI among them. It follows a request in four stories: a person shops, an AI
  assistant shops, the helper answers, and a service is away.

Changed:

- A new look, light and dark. Orange is for what most people do next.
- The departments have large pictures, and their categories are small buttons now.
- The button in the lists says "Add". Screen readers still say "Add to cart" and the name of the product.

Fixed:

- "Licenses" at the bottom of every page leads to the licenses with `npm start`, too.
- The links at the bottom of a product come together with "More like this" now. Before, that list pushed
  them away from the mouse.
- In WebKit the chat stays at its line when the window changes, even if something moves on the page.

## 3.1.1

Fixed:

- "Try again" brings back the chat and the sample customer, too, if they were missing.
- On a phone the field of the chat stays in sight for somebody who writes while an answer comes.
- A held Enter key puts a product into the cart once.
- The filter takes 0 as the highest price. In Firefox, "Clear the filter" also empties a price field that
  holds no number.
- The pages of an account say that signing out also empties the cart.
- Beside the open chat the four departments stand two and two, or all in one row, and never three and one.
- In WebKit, the engine of Safari, the page gets its new width when the window changes beside the open chat.
  A review that somebody has just written always comes into sight, and so does the heading of the cart
  after "Remove" from the keyboard.

## 3.1.0

New:

- A chat with the helper of the shop, at the bottom right of every page. What it finds goes into the cart
  with one click. In a large window it stays open beside the pages. The tab keeps the talk until the
  customer signs out or presses "Start over", or until nobody has used the chat for an hour.

Changed:

- The chat takes the place of the link to the helper on the front page. The API says in `/api/config`
  who answers in it: `"chat": "rules"` or `"chat": "agent"`. Without that there is no chat. The address of
  a page in `helper` means nothing anymore.

## 3.0.0

The storefront is new from the ground up: code, texts and drawings. It is made with React, TypeScript
and Vite now. Every page that stays keeps its address, and the calls to the API stay the same.

New:

- Made for the keyboard alone, for screen readers and for dark screens, too, with a new layout for phones.
- The lists can be sorted. Sorting and filters are in the address now, so they survive a reload and "back".
- Orders show their products, and change to "It is on its way" while you look.
- A part of the API that is away gets a sentence and "Try again", and the rest of the shop goes on.
- If the API names a helper or a sample customer, the pages lead to them.
- `VERSION` changes the version of the pages when the container starts. Scripts read it at `/config.json`.
  It is no longer in the HTML.
- Tests in Chromium, Firefox and WebKit, and with the window and the touch of a phone.

Changed:

- Signing in is a page of its own that leads back, not a window.
- Nobody types a card number anymore. There are two test cards, one that is accepted and one that is
  refused.
- A review shows up only for the person who wrote it, because no service keeps reviews yet.
- `/error.html` has the same words for every error.
- The files have other names. So replace 2.4.0 in one step (in Kubernetes: strategy `Recreate`), because
  the two versions cannot answer on one address at the same time.
- The build writes to `dist`, not to `build`.

Gone, because nothing was behind it: the pages for settings and for a list of customers, favorites, the
promo code, the contact form, the phone, e-mail and comment fields of the checkout, delivery to a pickup
point, and links to social networks.

Gone, because the new pages do not need it: page numbers, the switch between grid and list, the panel with
the cart, the menus in the header, the changing pictures on the front page, and the note about cookies.
