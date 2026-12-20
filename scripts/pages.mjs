// Only replace the static entry point and the generated assets directory.
import { cpSync, readdirSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

const built = new Set(readdirSync('dist/assets'))
for (const file of built) {
  if (file.endsWith('.js') && readFileSync(join('dist/assets', file), 'utf8').includes('developer@localhost')) {
    throw new Error('Публикация остановлена. В сборке остался локальный вход.')
  }
}
cpSync('dist', '.', { recursive: true })
for (const file of readdirSync('assets')) {
  if (!built.has(file) && /-[\w-]{8}\.(js|css|woff2|png|svg)$/.test(file)) {
    unlinkSync(join('assets', file))
  }
}
