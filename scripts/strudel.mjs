// Serves a local Strudel, the version the integration tests run against.
// The first run downloads and builds it into .strudel/, which takes a minute or so.
//   node scripts/strudel.mjs            build if needed, then serve
//   node scripts/strudel.mjs --setup    only build if needed
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'https://codeberg.org/uzu/strudel.git'
// 2026-12-24. To update, change it and run the tests.
const COMMIT = process.env.STRUDEL_COMMIT || '23e2663873b34a554453d562d0e5c685e52e040f'
const PORT = 4329

const dir = fileURLToPath(new URL('../.strudel/', import.meta.url))
const site = dir + 'website/dist'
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

// Only the finished site is needed from here on, which is all that CI keeps between runs.
const TYPES = {
  css: 'text/css',
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
  png: 'image/png',
  svg: 'image/svg+xml',
  wasm: 'application/wasm',
}
// as Strudel's own server has them, for memory that is shared with its audio
const HEADERS = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless' }
if (!process.argv.includes('--setup')) {
  createServer(async (request, response) => {
    try {
      const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)) // no way out of it
      const file = site + (extname(path) ? path : join(path, 'index.html'))
      const content = await readFile(file)
      const type = TYPES[extname(file).slice(1)] ?? 'application/octet-stream'
      response.writeHead(200, { ...HEADERS, 'content-type': type })
      response.end(content)
    } catch {
      response.writeHead(404).end()
    }
  }).listen(PORT, 'localhost', () => console.log(`Strudel is at http://localhost:${PORT}`))
}
