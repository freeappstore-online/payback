import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// App-owned artwork and padding/background options. Keep manifest/HTML paths in sync.
// The icon is already a full green tile with the arrows inside the maskable safe
// zone, so maskable and Apple icons use it edge to edge on the same green
// (the --accent token) instead of the default white border.
const ACCENT = '#15803d';

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: { background: ACCENT } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: ACCENT } },
  },
  headLinkOptions: { preset: '2023' },
  images: ['public/icon.svg'],
});
