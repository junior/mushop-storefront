import { readFile } from 'node:fs/promises';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import shop from './package.json' with { type: 'json' };
import { type PageName, pageAt, titles } from './src/titles.ts';

const settings = JSON.stringify({ version: shop.version });

/** Every address gets the same small file, with the name and the title of its page. */
const page = (html: string, name: PageName) =>
  html
    .replace('data-page="index"', `data-page="${name}"`)
    .replace(/<title>.*<\/title>/, `<title>${titles[name]}</title>`);

const everyPage: Plugin = {
  name: 'every-page',

  // npm run build
  generateBundle: {
    order: 'post',
    handler(_, files) {
      const index = files['index.html'];
      if (index?.type !== 'asset') return;
      const html = String(index.source);
      index.source = page(html, 'index');
      for (const name of Object.keys(titles) as PageName[])
        if (name !== 'index') this.emitFile({ type: 'asset', fileName: `${name}.html`, source: page(html, name) });
      this.emitFile({ type: 'asset', fileName: 'config.json', source: settings });
    },
  },

  // npm start
  configureServer(server) {
    return () => {
      server.middlewares.use((request, response, next) => {
        async function answer() {
          const [path = '/'] = (request.originalUrl ?? '/').split('?');
          if (path === '/config.json') return response.setHeader('Content-Type', 'application/json').end(settings);
          const name = pageAt(path);
          const html = page(await readFile('index.html', 'utf8'), name ?? '404');
          response.statusCode = name ? 200 : 404;
          response.setHeader('Content-Type', 'text/html').end(await server.transformIndexHtml('/', html));
        }
        answer().catch(next);
      });
    };
  },
};

export default defineConfig({
  appType: 'custom',
  plugins: [react(), everyPage],
  build: {
    // The names stay the same in every version. During a rollout two versions answer on one address,
    // and a page of one must not ask for a file that only the other one has.
    rolldownOptions: { output: { entryFileNames: 'app.js', assetFileNames: 'app[extname]' } },
    modulePreload: false,
    license: { fileName: 'licenses.txt' },
  },
  server: {
    port: 3000,
    strictPort: true,
    // So that changes also arrive on a page that came through the API.
    hmr: { clientPort: 3000 },
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8080' },
  },
});
