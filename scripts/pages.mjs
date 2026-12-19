// Only replace the static entry point and the generated assets directory.
import { cpSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

cpSync('dist', '.', { recursive: true })
const built = new Set(readdirSync('dist/assets'))
for (const file of readdirSync('assets')) {
  if (!built.has(file) && /-[\w-]{8}\.(js|css|woff2|png|svg)$/.test(file)) {
    unlinkSync(join('assets', file))
  }
}
