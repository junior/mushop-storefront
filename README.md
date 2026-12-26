# MuShop storefront

The pages of MuShop, a demo shop for cats. They are plain files, made with React and TypeScript.
Products, carts, sign-in and orders come from an API under `/api`. The
[MuShop API](https://github.com/junior/mushop-api) has all of it with sample data, so the two together
are a whole shop to try things with. The "Mu" is the Greek letter for "micro", as in microservices, and
said aloud it is almost a "meow".

![The front page of the shop, with a cat behind the counter](docs/shop.png)

It is a demo: nothing is paid and nothing is sent. Do not use a real password, card or address.

## Start it

You need Node.js 24 or newer for the pages and Go 1.27 or newer for the API. In one terminal, the API:

```sh
git clone https://github.com/junior/mushop-api
cd mushop-api
MUSHOP_STOREFRONT=http://localhost:3000 go run .
```

In another one, the pages:

```sh
git clone https://github.com/junior/mushop-storefront
cd mushop-storefront
npm ci --ignore-scripts
npm start
```

Open http://localhost:3000 and sign in as `coolcat` with the password `coolcat`, or make an account of
your own. What you change in `src` shows up at once. `MUSHOP_STOREFRONT` lets the API show the pages at
its own address too, http://localhost:8080. The links that AI assistants give you lead there.

The log of the API has the first questions of every page twice. That is React, which starts a page twice
during development to find mistakes. The built pages ask once.

If the API is somewhere else, say so: `API_PROXY=https://shop.example.com npm start`. Use Chrome or
Firefox for that, because Safari does not keep the cookie of an https shop on http://localhost.

## Run the image

```sh
docker build -t mushop-storefront .
docker run --rm -p 8090:8080 mushop-storefront
```

The image has the pages and a small web server, and no API. Something in front of both has to send
`/api` to the API and everything else here. The MuShop API can do that itself: stop it and start it again
with `MUSHOP_STOREFRONT=http://localhost:8090 go run .`, and the shop is at http://localhost:8080. A
gateway can do it too. It should send `/.well-known/ucp` to the API as well, where AI assistants look for
a shop.

- Port 8080 has the pages, and `/healthz` there says whether the server is up.
- Port 8888 has the numbers of the web server, for your monitoring. Keep it to yourself.
- It runs as any user but root, without any rights, and with a read-only file system if `/tmp` can be
  written.

## Show two versions at once

The version stands at the bottom of every page and, for scripts, at `/config.json`. It is the one in
`package.json`, or the one in `VERSION` when the container starts, so one image is enough to show a
rollout, a canary or a service mesh. A version with `beta` in it also shows a banner at the top:

```sh
docker run --rm -p 8091:8080 -e VERSION=3.1.0-beta.1 mushop-storefront
```

From 3.0.0 on, two versions can answer on one address, because the script and the style sheet have the
same names in every version. Only a page or a drawing that is new in one of them is missing in the other.

## Test it

`npm run check` looks for mistakes in types and style.

The tests use the shop like a customer, in Chromium, Firefox and WebKit, and with the window and the
touch of a phone. They need the whole shop, with the API in front, at http://localhost:8080 or at the
address in `SHOP`. While you change something, one browser is enough:

```sh
npx playwright install --with-deps chromium
npm test -- --project chromium
```

`npm test` alone runs all of them, and those for the web server in the image.
[ci.yml](.github/workflows/ci.yml) shows how to start the image and the API for that.

## Find your way

| | |
|---|---|
| [src/titles.ts](src/titles.ts) | every page of the shop. The build makes an HTML file for each |
| [src/pages](src/pages) | what is on the pages |
| [src/main.tsx](src/main.tsx) | which part of `src/pages` belongs to which page |
| [src/api.ts](src/api.ts) | every call to the API |
| [src/shop.tsx](src/shop.tsx) | what all parts of a page share: cart, customer, news |
| [src/style.css](src/style.css) | all colors and layouts, for light and dark screens |
| [server](server) | the web server in the image |
| [tests](tests) | the tests |

Every page is loaded from the server, so each has an address of its own and there is no router. The API
describes its calls in
[storefront.openapi.json](https://github.com/junior/mushop-api/blob/main/api/storefront.openapi.json).

To make another shop of it, change the name wherever you find `MuShop` and in the logo in
[src/frame.tsx](src/frame.tsx), the departments in [src/departments.ts](src/departments.ts), the colors
at the top of `src/style.css`, the texts in `src/pages`, and the drawings in `public`.

## License

Apache License 2.0, see [LICENSE](LICENSE). The file `/licenses.txt` in the image has the licenses of the
packages that the pages use.
