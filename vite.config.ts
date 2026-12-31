import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },

  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    // Offline app shell. vite-react-ssg regenerates sw.js after pre-rendering index.html.
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: null, // src/lib/registerServiceWorker.ts is the only registrar
      manifest: false, // public/site.webmanifest is the manifest
      filename: "sw.js",
      devOptions: { enabled: false },
      workbox: {
        globPatterns: ["index.html", "assets/*.{js,css}", "assets/*-transparent-*.png"],
        // Pages come from the network first; the cached index.html is only the offline fallback.
        directoryIndex: null,
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // Keeps the Google Play badge from showing as a broken image offline.
            urlPattern: /^https:\/\/play\.google\.com\/intl\/en_us\/badges\//,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "store-badges", cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/~oauth"),
            handler: "NetworkFirst",
            options: {
              cacheName: "pages",
              networkTimeoutSeconds: 5,
              precacheFallback: { fallbackURL: "index.html" },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: { cacheName: "assets", expiration: { maxEntries: 80 } },
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
