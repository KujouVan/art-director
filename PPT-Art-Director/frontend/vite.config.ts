import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

// Python serves the checked-in bundle. Keep the entry names stable for offline installs.
export default defineConfig({
  base: '/workbench/',
  esbuild: { jsx: 'automatic' },
  plugins: [{
    name: 'include-inter-license',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'Inter-LICENSE.txt',
        source: readFileSync('node_modules/@fontsource-variable/inter/LICENSE', 'utf-8') })
    },
  }],
  build: {
    target: 'es2022',
    outDir: '../web/workbench',
    emptyOutDir: false,
    assetsInlineLimit: 0,
    license: { fileName: 'THIRD-PARTY-NOTICES.md' },
    rollupOptions: {
      input: 'src/main.tsx',
      onwarn(warning, warn) {
        // Vite emits a browser-only bundle. Dependency RSC annotations do not apply.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return
        warn(warning)
      },
      output: { entryFileNames: 'home.js', assetFileNames: ({ names }) =>
        names[0]?.endsWith('.css') ? 'home.css' : '[name][extname]' },
    },
  },
})
