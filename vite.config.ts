import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import {
  SERVER_PACKAGES,
  SERVICE_WORKER_PACKAGES,
  licensesPlugin,
} from "./scripts/licenses-plugin.ts";

/**
 * The build sent with play logs and feedback: package.json's version and the
 * commit, as pujan does (`0.0.0+a44dd3f`).
 */
function appVersion(): string {
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
    version: string;
  };
  try {
    const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
    }).trim();
    return `${version}+${commit}`;
  } catch {
    return version;
  }
}

/**
 * The vars scripts/dev.mjs passes to the Worker under `vite`, as JSON in
 * NYORO_DEV_VARS (kan/game docs/GAME_GUIDE.md「ローカルの開発」): what
 * `wrangler dev --var` used to give.
 */
function devVars(): Record<string, string> {
  return JSON.parse(process.env.NYORO_DEV_VARS ?? "{}");
}

export default defineConfig(({ command }) => ({
  plugins: [
    vue(),
    // The Worker (src/worker/) is built and served together with the screen.
    // `CLOUDFLARE_ENV=dev|production` picks wrangler.jsonc's env at build
    // time; without it the top level (local) is used (docs/DEPLOY.md).
    cloudflare({
      inspectorPort: process.env.NYORO_INSPECTOR_PORT
        ? Number(process.env.NYORO_INSPECTOR_PORT)
        : undefined,
      // Also called by `vite build`: the local values must not reach a
      // deployed Worker.
      config:
        command === "serve"
          ? (config) => ({ vars: { ...config.vars, ...devVars() } })
          : undefined,
    }),
    // licenses.json for the menu's about page (DESIGN.md 21.2).
    licensesPlugin({
      serviceWorker: SERVICE_WORKER_PACKAGES,
      server: SERVER_PACKAGES,
    }),
    // An installable app with a service worker, as TAKO-SEN has (its
    // vite.config.ts): the screens open offline too (DESIGN.md 21.1), and
    // the daily notice is shown (public/push-sw.js, DESIGN.md 25.8). The
    // screen's build only: in the Worker's it would emit its files into the
    // Worker's output (kan/vegtab#135).
    ...VitePWA({
      registerType: "autoUpdate",
      // The manifest's icons are left to the globs below.
      includeManifestIcons: false,
      // Registered from src/main.ts, once the page has loaded.
      injectRegister: false,
      manifest: {
        name: "NYORO-RIN",
        short_name: "NYORO-RIN",
        description: "にょろにょろの輪を描くロジックパズル",
        lang: "ja",
        // The page colour (src/styles.css --color-page).
        theme_color: "#e9efe8",
        background_color: "#e9efe8",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/pwa-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // licenses.json, so the about page lists them offline too. Named
        // alone, so no other JSON joins the precache by accident.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}", "licenses.json"],
        // Not needed offline: the system fetches the manifest's icons when
        // the app is added, and push-sw.js is part of the worker itself.
        globIgnores: [
          "pwa-192.png",
          "pwa-512.png",
          "pwa-maskable-512.png",
          "apple-touch-icon.png",
          "push-sw.js",
        ],
        importScripts: ["/push-sw.js"],
        // Every page is the app; the API is never answered from the cache.
        // Its answers depend on the device's ID cookie, which a cache key
        // does not see.
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        // A new version takes over at once (registerType "autoUpdate" then
        // reloads the page); the old version's files go by the plugin's
        // default. Without these the new worker waits until every tab of the
        // game is closed.
        skipWaiting: true,
        clientsClaim: true,
      },
    }).map((plugin) => ({
      ...plugin,
      applyToEnvironment: (environment: { name: string }) =>
        environment.name === "client",
    })),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  environments: {
    client: {
      build: {
        // The same browsers as TAKO-SEN: iOS Safari before 16.4 is still
        // common. The screen's alone: the Worker keeps the plugin's target.
        target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
      },
    },
  },
  worker: {
    // The puzzle generator runs in a module worker (src/ui/puzzle-worker.ts).
    format: "es",
  },
  server: {
    // Vite admits *.localhost by itself; roji's domain can be another one.
    allowedHosts: process.env.ROJI_HOST ? [process.env.ROJI_HOST] : undefined,
  },
}));
