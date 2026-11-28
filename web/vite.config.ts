import { defineConfig, build, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from '@freeappstore/sdk/pwa-config';

/**
 * Builds src/push-sw.ts into one classic script, /push-sw.js, for the service
 * worker to load with importScripts. The SDK's generated worker (generateSW)
 * stays the one PWA controller; this only adds fas.push's push and
 * notification-click listeners to it.
 */
function pushHandler(): Plugin {
  return {
    name: 'payback-push-handler',
    apply: 'build',
    async generateBundle() {
      const result = await build({
        configFile: false,
        logLevel: 'warn',
        build: {
          write: false,
          minify: true,
          lib: { entry: new URL('./src/push-sw.ts', import.meta.url).pathname, formats: ['iife'], name: 'PayBackPush', fileName: () => 'push-sw.js' },
        },
      });
      const output = (Array.isArray(result) ? result[0] : result) as { output: { code?: string }[] };
      const code = output.output[0]?.code;
      if (!code) throw new Error('push-sw.js: build produced no code');
      this.emitFile({ type: 'asset', fileName: 'push-sw.js', source: code });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pushHandler(), VitePWA(pwaOptions({ workbox: { importScripts: ['/push-sw.js'] } }))],
});
