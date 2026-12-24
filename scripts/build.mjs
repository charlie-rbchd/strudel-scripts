// Bundles src/ into prebake.strudel, the single file Strudel can import.
//   node scripts/build.mjs           build
//   node scripts/build.mjs --watch   rebuild on every change
//   node scripts/build.mjs --check   fail if prebake.strudel is out of date
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'
import { transpiler } from '@strudel/transpiler'

const root = fileURLToPath(new URL('..', import.meta.url))
const OUT = root + 'prebake.strudel'

// Strudel rewrites double-quoted and backtick strings into mini-notation, except between these two comments.
// The closing one matters: shared links put the prebake in front of the pattern, whose strings must be rewritten.
const BANNER = '// Generated from src/ by `pnpm build`: edit the sources, not this file.\n// mini-off'
const FOOTER = '// mini-on'

const options = {
  absWorkingDir: root,
  entryPoints: ['src/main.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022', // what Strudel's parser accepts
  charset: 'utf8',
  banner: { js: BANNER },
  footer: { js: FOOTER },
  logLevel: 'warning',
}

// run the output through Strudel's own transpiler, the way the repl does
function verify(code) {
  const strings = (source) => transpiler(source, { addReturn: false }).miniLocations?.length ?? 0
  if (strings(code) > 0) throw new Error('Strudel would rewrite strings of the prebake as mini-notation')
  if (strings(code + '\n$: s("bd")') === 0) throw new Error('a pattern after the prebake would lose its mini-notation')
}

const emit = async (result) => {
  const code = result.outputFiles[0].text
  verify(code)
  await writeFile(OUT, code)
  console.log('built prebake.strudel, ' + (code.length / 1024).toFixed(1) + ' kB')
}

if (process.argv.includes('--watch')) {
  const onRebuild = {
    name: 'emit',
    setup: (build) =>
      build.onEnd((result) =>
        result.errors.length ? undefined : emit(result).catch((err) => console.error('build failed:', err.message)),
      ),
  }
  const context = await esbuild.context({ ...options, plugins: [onRebuild] })
  await context.watch()
} else {
  const result = await esbuild.build(options)
  if (process.argv.includes('--check')) {
    const code = result.outputFiles[0].text
    verify(code)
    if ((await readFile(OUT, 'utf8')) !== code) {
      console.error('prebake.strudel is out of date: run pnpm build')
      process.exit(1)
    }
    console.log('prebake.strudel is up to date')
  } else await emit(result)
}
