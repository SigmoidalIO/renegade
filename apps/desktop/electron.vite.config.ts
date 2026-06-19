import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Internal `@renegade/*` packages export TS source (the just-in-time pattern),
// so they must be BUNDLED/transpiled rather than externalized at runtime.
const internal = ['@renegade/types', '@renegade/core', '@renegade/ui']

export default defineConfig({
  main: {
    // electron-updater is BUNDLED into the main chunk (not externalized): the
    // packaged app ships nothing from node_modules, so any runtime require()
    // would fail — everything the main process needs must live in out/.
    plugins: [externalizeDepsPlugin({ exclude: [...internal, 'electron-updater'] })],
    build: {
      sourcemap: true,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: internal })],
    build: {
      sourcemap: 'inline',
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    build: {
      sourcemap: true,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') },
      },
    },
  },
})
