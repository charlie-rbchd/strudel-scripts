// Serves a local Strudel, the version the integration tests run against.
// The first run downloads and builds it into .strudel/, which takes a minute or so.
//   node scripts/strudel.mjs            build if needed, then serve
//   node scripts/strudel.mjs --setup    only build if needed
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPO = 'https://codeberg.org/uzu/strudel.git'
const COMMIT = '23e2663873b34a554453d562d0e5c685e52e040f' // 2026-12-24. To update, change it and run the tests.
const PORT = 4329

const dir = fileURLToPath(new URL('../.strudel/', import.meta.url))
const stamp = dir + '.built' // holds the commit of a finished build

const run = (cwd, command, ...args) => execFileSync(command, args, { cwd, stdio: 'inherit' })

const built = existsSync(stamp) && readFileSync(stamp, 'utf8') === COMMIT
if (!built) {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir)
  run(dir, 'git', 'init', '--quiet')
  run(dir, 'git', 'fetch', '--depth', '1', REPO, COMMIT)
  run(dir, 'git', 'checkout', '--quiet', '--force', COMMIT)
  run(dir, 'pnpm', 'install', '--frozen-lockfile')
  run(dir, 'pnpm', 'run', 'jsdoc-json') // the website's reference tab reads it
  run(dir + 'website', 'pnpm', 'exec', 'astro', 'build')
  rmSync(dir + '.git', { recursive: true, force: true }) // or editors show it as a second repository
  writeFileSync(stamp, COMMIT)
}

if (!process.argv.includes('--setup')) {
  const args = ['exec', 'astro', 'preview', '--port', String(PORT)]
  const server = spawn('pnpm', args, { cwd: dir + 'website', stdio: 'inherit' })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal))
  server.on('exit', (code) => process.exit(code ?? 0))
}
