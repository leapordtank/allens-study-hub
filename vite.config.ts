/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };

const ACCEPT = {
  'application/json': ['.json'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'text/tab-separated-values': ['.tsv'],
};

const manifest: Partial<ManifestOptions> & Record<string, unknown> = {
  name: "Allen's Study Hub",
  short_name: 'Study Hub',
  description: 'my self-specified study launcher',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#3a6ea5',
  theme_color: '#0a246a',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: 'apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  ],
  // "Open with → Study Hub" for reviewers and flashcards (Chromium, when installed)
  file_handlers: [{ action: './', accept: ACCEPT }],
  launch_handler: { client_mode: 'focus-existing' },
  // Android share sheet → Study Hub (the service worker handles the POST, see public/share-target.js)
  share_target: {
    action: './share-target',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: { files: [{ name: 'files', accept: ['.json', '.docx', '.tsv', '.txt', '.csv', 'application/json', 'text/*', 'application/octet-stream'] }] },
  },
};

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  plugins: [
    react(),
    VitePWA({
      strategies: 'generateSW',
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'share-target.js'],
      manifest: manifest as Partial<ManifestOptions>,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,json,webmanifest}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // a new version replaces the old one as soon as it is downloaded (otherwise it waits until the app is fully closed)
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ['share-target.js'],
      },
    }),
  ],
  build: { target: 'es2020', chunkSizeWarningLimit: 1400 },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    setupFiles: ['tests/unit/setup.ts'],
  },
});
