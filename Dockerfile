# build: the pages are made once, on the machine that builds
FROM --platform=$BUILDPLATFORM node:26-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
ARG version
ENV VERSION=${version} NODE_ENV=production
RUN npm run build && chmod -R a+rX build

# run: an unprivileged nginx that only reads these files
FROM nginx/nginx-unprivileged:stable-alpine-slim
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/build /usr/share/nginx/html
EXPOSE 8080 8888
