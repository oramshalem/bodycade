import { defineConfig, type Plugin } from 'vite';

// MediaPipe imports its wasm loader at run time. Vite's dev server marks that
// request with ?import and then refuses to serve it from public/.
const serveWasmLoader: Plugin = {
  name: 'serve-wasm-loader',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith('/wasm/')) req.url = req.url.split('?')[0];
      next();
    });
  },
};

export default defineConfig({
  plugins: [serveWasmLoader],
  base: './', // Works in any folder, like the ones on GitHub Pages.
  worker: { format: 'es' },
  // Recordings must be real files: the policy in index.html has no data: for media.
  build: { assetsInlineLimit: 0 },
});
