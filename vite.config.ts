import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  define: { __DEV_SERVER__: JSON.stringify(command === 'serve') },
  root: 'src',
  base: './',
  publicDir: false,
  build: { outDir: '../dist', emptyOutDir: true },
}))
