# MuShop Storefront

The web shop of MuShop, a demo store for cats that is built from small services.
This repository holds the pages. Products, carts and orders come from an API
that the shop calls under `/api`.

## Build and run

Use Node.js 24 or newer.

```shell
npm ci --ignore-scripts
npm run build
```

The finished shop is in `build/`. To work on it, start the development server
and tell it where the API is:

```shell
API_PROXY=http://localhost:3001 npm start
```

## Container image

```shell
docker build -t mushop-storefront .
docker run --rm -p 8080:8080 mushop-storefront
```

The shop answers on port 8080, `/healthz` says whether it is up, and port 8888
has the numbers of the web server. The image serves the pages only: a gateway in
front of it has to send `/api` to the API. With a read-only root file system it
needs a writable `/tmp`.

## Two versions side by side

A version that contains `beta` shows a banner, which makes it easy to see which
version answered in a demo of a rollout or a service mesh:

```shell
docker build --build-arg version=2.5.0-beta.1 -t mushop-storefront:beta .
```

Scripts and styles have the same names in every version since 2.4.0, so two of
them can answer on one address.

## License

Apache License 2.0, see [LICENSE](LICENSE). [NOTICE](NOTICE) names the earlier
works that parts of the shop come from. The build puts it into `licenses.txt`,
together with the licences of the packages in the scripts.
