// Bundles src/ into files that Strudel can load: one per feature in dist/, and prebake.strudel, a prebake with all of them.
//   node scripts/build.mjs           build
//   node scripts/build.mjs --watch   rebuild on every change
//   node scripts/build.mjs --check   fail if a built file is out of date
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'
import { transpiler } from '@strudel/transpiler'

const root = fileURLToPath(new URL('..', import.meta.url))
const { license } = JSON.parse(await readFile(root + 'package.json', 'utf8'))

// built file -> its source. Every file in src/entries/ is a feature people can load on its own.
const FILES = {
  'prebake.strudel': 'src/prebake.ts',
  ...Object.fromEntries(
    (await readdir(root + 'src/entries')).map((f) => [`dist/${basename(f, '.ts')}.js`, 'src/entries/' + f]),
  ),
}

// Strudel rewrites double-quoted and backtick strings into mini-notation, except between these two comments.
// The closing one matters: shared links put the prebake in front of the pattern, whose strings must be rewritten.
// Files that are loaded by URL don't need them, but people can also paste those.
const BANNER = `// https://github.com/charlie-rbchd/strudel-scripts, ${license}
// Generated from src/ by \`pnpm build\`: edit the sources, not this file.
// mini-off`
const FOOTER = '// mini-on'

const options = {
  absWorkingDir: root,
  entryPoints: Object.entries(FILES).map(([out, source]) => ({ in: source, out })),
  outdir: root,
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
function verify(name, code) {
  const strings = (source) => transpiler(source, { addReturn: false }).miniLocations?.length ?? 0
  if (strings(code) > 0) throw new Error(`Strudel would rewrite strings of ${name} as mini-notation`)
  if (strings(code + '\n$: s("bd")') === 0) throw new Error(`a pattern after ${name} would lose its mini-notation`)
}

// the built files, by name. esbuild adds .js to every output.
const outputs = (result) =>
  result.outputFiles.map(({ path, text }) => {
    const name = path.slice(root.length).replace(/\.js$/, '')
    verify(name, text)
    return { name, code: text }
  })

const emit = async (result) => {
  for (const { name, code } of outputs(result)) {
    await mkdir(dirname(root + name), { recursive: true })
    await writeFile(root + name, code)
    console.log(`built ${name}, ${(code.length / 1024).toFixed(1)} kB`)
  }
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
    const stale = []
    for (const { name, code } of outputs(result))
      if ((await readFile(root + name, 'utf8').catch(() => '')) !== code) stale.push(name)
    if (stale.length) {
      console.error(`out of date: ${stale.join(', ')}. Run pnpm build`)
      process.exit(1)
    }
    console.log('the built files are up to date')
  } else await emit(result)
}
