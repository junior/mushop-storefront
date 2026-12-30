# MuShop storefront

The pages of MuShop, a demo shop for cats. They are plain files, made with React and TypeScript.
Products, carts, sign-in and orders come from an API under `/api`. The
[MuShop API](https://github.com/junior/mushop-api) has all of it with sample data, so the two together
are a whole shop to try things with. The "Mu" is the Greek letter for "micro", as in microservices, and
said aloud it is almost a "meow".

![The front page of the shop, with a cat behind the counter](docs/shop.jpg)

It is a demo: nothing is paid and nothing is sent. Do not use a real password, card or address.

## See how it is built

The page "About" follows a request through the shop: from a person or an AI assistant to the API, and from
there to the pages, the four services and the AI agent in the chat.

![A drawing: people and AI assistants come to one door, the API. Behind it are the storefront, the services for catalog, cart, customer and order, and an AI agent](docs/about.jpg)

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

The log of the API has most of the first questions of a page twice. That is React, which starts a page
twice during development to find mistakes. The built pages ask once.

If the API is somewhere else, say so: `API_PROXY=https://shop.example.com npm start`. Use Chrome or
Firefox for that, because Safari does not keep the cookie of an https shop on http://localhost.

## Run the image

Every version from 3.2.1 on is published as an image, for amd64 and arm64:

```sh
docker run --rm -p 8091:8080 ghcr.io/junior/mushop-storefront
```

From 3.2.2 on, the same image is on Docker Hub, as `mushop/mushop-storefront`.

The image has the pages and a small web server, and no API. Something in front of both has to send
`/api` to the API and everything else here. The MuShop API can do that itself: stop it and start it again
with `MUSHOP_STOREFRONT=http://localhost:8091 go run .`, and the shop is at http://localhost:8080. A
gateway can do it too. It should send `/.well-known/ucp` to the API as well, where AI assistants look for
a shop.

- Port 8080 has the pages, and `/healthz` there says whether the server is up.
- Port 8888 has the numbers of the web server, for your monitoring. Keep it to yourself.
- It runs as any user but root, without any rights, and with a read-only file system if `/tmp` can be
  written.
- GitHub signs where it comes from. This checks it:
  `gh attestation verify oci://ghcr.io/junior/mushop-storefront:latest --repo junior/mushop-storefront`

## Make your own image

Change what you like, build it under a name of yours, and push it to your registry:

```sh
docker build -t docker.io/you/mushop-storefront:1.0 .
docker push docker.io/you/mushop-storefront:1.0
```

Such an image fits the processor of the machine that builds it. If it has to run on another one, say so:
`docker build --platform linux/amd64` makes one for most clusters, also on a Mac with Apple silicon.

GitHub can do it for you, for both processors. Fork this repository and switch on its workflows under
"Actions". Then push a tag with the version from `package.json` and a word of yours, like `v3.2.2-mine.1`,
and the image is `ghcr.io/your-name/mushop-storefront:3.2.2-mine.1`. It comes only if all tests pass, and
they know the texts of the pages. If others cannot get it, make it public in its settings on GitHub.

For Docker Hub as well, make a public repository `mushop-storefront` there, and a token that may read and
write. Then open "Secrets and variables" and "Actions" in the settings of your fork. Add the token as the
secret `DOCKERHUB_TOKEN`, and your name on Docker Hub as the variable `DOCKERHUB_USERNAME`. For a version that
is out already, run the workflow "Docker Hub" under "Actions".

## Run it in a cluster

The files for Kubernetes are with the API, because the two belong together. Its
[kubernetes.md](https://github.com/junior/mushop-api/blob/main/docs/kubernetes.md) goes from an empty
cluster to the shop. Once that runs, this puts your image in the place of ours:

```sh
kubectl -n mushop set image deployment/mushop-storefront storefront=docker.io/you/mushop-storefront:1.0
```

## Ask the helper

At the bottom right of every page is a chat with the helper of the shop. It finds products, which go into
the cart with one click, and makes lists of them.

![The helper beside a page of the shop, with two brushes that it has found](docs/helper.jpg)

The API says whether there is a helper and who answers. By itself, a few rules do. To put an AI agent of
yours in their place, start the API with its address in `MUSHOP_HELPER`. `MUSHOP_HELPER=none` switches
the chat off. The API's [helper.md](https://github.com/junior/mushop-api/blob/main/docs/helper.md) says
what an agent has to do.

Everybody who can open the shop can then ask your agent, and that can cost money. Set a spending limit
where you get your model. If the shop is not on `localhost`, the API also needs its address in
`MUSHOP_PUBLIC_URL`, or there is no chat.

## Show two versions at once

The version stands at the bottom of every page and, for scripts, at `/config.json`. It is the one in
`package.json`, or the one in `VERSION` when the container starts, so one image is enough to show a
rollout, a canary or a service mesh. A version with `beta` in it also shows a banner at the top:

```sh
docker run --rm -p 8092:8080 -e VERSION=3.3.0-beta.1 ghcr.io/junior/mushop-storefront
```

From 3.0.0 on, two versions can answer on one address, because the script and the style sheet have the
same names in every version. A page can then get the script of one version and the style sheet of the
other. So what is new can be missing or look wrong until all copies have the same version. Between 3.0 and
3.1 that is the chat, and between 3.1 and 3.2 most of the look.

## Test it

`npm run check` looks for mistakes in types and style.

The tests use the shop like a customer, in Chromium, Firefox and WebKit, and with the window and the
touch of a phone. They need the whole shop, with the API in front, at http://localhost:8080 or at the
address in `SHOP`. If that is not on `localhost`, the API needs it in `MUSHOP_PUBLIC_URL`, too. While you
change something, one browser is enough:

```sh
npx playwright install --with-deps chromium
npm test -- --project chromium
```

`npm test` alone runs all of them, and those that need no browser: for the web server in the image, for
`npm start` and for the answers of the helper.
[ci.yml](.github/workflows/ci.yml) shows how to start the image and the API for that.

## Find your way

| | |
|---|---|
| [src/titles.ts](src/titles.ts) | every page of the shop. The build makes an HTML file for each |
| [src/pages](src/pages) | what is on the pages |
| [src/main.tsx](src/main.tsx) | which part of `src/pages` belongs to which page |
| [src/api.ts](src/api.ts) | every call to the API |
| [src/shop.tsx](src/shop.tsx) | what all parts of a page share: cart, customer, news |
| [src/helper.tsx](src/helper.tsx) | the chat with the helper |
| [src/talk.ts](src/talk.ts) | how its answers are read, in the form of [AG-UI](https://docs.ag-ui.com) |
| [src/drawing.tsx](src/drawing.tsx) | the drawing on the page "About": every part, and the ways between them |
| [src/style.css](src/style.css) | all colors and layouts, for light and dark screens |
| [server](server) | the web server in the image |
| [tests](tests) | the tests |

Every page is loaded from the server, so each has an address of its own and there is no router. The API
describes its calls in
[storefront.openapi.json](https://github.com/junior/mushop-api/blob/main/api/storefront.openapi.json),
and the one of the chat in [helper.md](https://github.com/junior/mushop-api/blob/main/docs/helper.md).

To make another shop of it, change the name wherever you find `MuShop` and in the logo in
[src/frame.tsx](src/frame.tsx), the departments in [src/departments.ts](src/departments.ts), the colors
at the top of `src/style.css`, the texts in `src/pages`, the greeting and the examples in
`src/helper.tsx`, and the drawings in `public`.

## License

Apache License 2.0, see [LICENSE](LICENSE). The file `/licenses.txt` in the image names it, and has the
licenses of the packages that the pages use.
