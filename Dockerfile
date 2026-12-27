# The pages are the same for every kind of machine, so they are built only once.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /shop
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build \
  && find dist -type f ! -name '*.png' ! -name '*.ico' -exec gzip -9k {} + \
  && chmod -R a+rX dist

# The digest names one build of the web server. Dependabot proposes the next one.
FROM nginx/nginx-unprivileged:stable-alpine-slim@sha256:68069c02fe0c6c463c156022a2f082488504adef547c2423e94e01e1d92646fd
COPY --chmod=644 server/nginx.conf /etc/nginx/nginx.conf
COPY --chmod=755 server/settings.sh /docker-entrypoint.d/40-settings.sh
COPY --from=build /shop/dist /usr/share/nginx/html
COPY LICENSE /licenses/mushop-storefront
ARG version
ENV VERSION=$version
LABEL org.opencontainers.image.title="mushop-storefront" \
      org.opencontainers.image.description="The pages of MuShop, a demo shop for cats" \
      org.opencontainers.image.source="https://github.com/junior/mushop-storefront" \
      org.opencontainers.image.url="https://github.com/junior/mushop-storefront" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.version="$version"
# The web server has these for itself. Here they would not be true.
LABEL maintainer="" org.opencontainers.image.created="" org.opencontainers.image.revision=""
EXPOSE 8080 8888
