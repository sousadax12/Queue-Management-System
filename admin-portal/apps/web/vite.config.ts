import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  // Lets `vite` and `vite preview` reach a locally running server at the portal's own /api,
  // as the image's nginx does in production.
  const apiTarget = loadEnv(mode, process.cwd(), 'QMS_').QMS_API_PROXY;
  const proxy = apiTarget
    ? { '/api': { target: apiTarget, changeOrigin: false, xfwd: true } }
    : undefined;

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        // The app shell only: the build's own files. There is no runtime caching rule, so
        // Firestore, the Auth endpoints and /api are always read from the network and the
        // worker never stores a customer's data.
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,webmanifest}'],
          // env.js is the container's runtime config, rewritten at every start.
          globIgnores: ['env.js'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: '/index.html',
          // /tv and /operator are nginx redirects to the APKs, not client routes.
          navigateFallbackDenylist: [
            /^\/__\//,
            /^\/api\//,
            /^\/healthz$/,
            /^\/env\.js$/,
            /^\/tv$/,
            /^\/operator$/,
          ],
          cleanupOutdatedCaches: true,
          runtimeCaching: [],
        },
        manifest: {
          name: 'Queue Management',
          short_name: 'Queues',
          description: 'Add your TVs to your account and see which are online.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#ffffff',
          theme_color: '#4c6ef5',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
      }),
    ],
    server: { port: 5173, strictPort: true, ...(proxy && { proxy }) },
    preview: { ...(proxy && { proxy }) },
    build: {
      sourcemap: true,
      // One bundle is fine until the CRUD screens add route-level splitting; the decoder's .wasm is
      // a separate asset.
      chunkSizeWarningLimit: 1300,
    },
  };
});
