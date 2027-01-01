import { defineConfig } from 'astro/config';

// The release files at the root share their URLs with the live Astro pages.
export default defineConfig({
  output: 'static',
  build: { format: 'file' },
  compressHTML: false,
  devToolbar: { enabled: false },
  vite: {
    plugins: [{
      name: 'leporo-offline-links',
      enforce: 'post',
      configureServer(server) {
        return () => server.middlewares.stack.unshift({
          route: '',
          handle(req, _, next) {
            req.url = req.url?.replace(/^\/(index|app|community|manifesto|lesson|identity|web)\.html(?=\?|$)/,
              (_, page) => page === 'index' ? '/' : '/' + page);
            next();
          }
        });
      }
    }]
  }
});
