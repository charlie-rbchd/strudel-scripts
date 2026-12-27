import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (file: string) => readFileSync(file, 'utf8')

it('the README loads every feature, in the version of package.json and the changelog', () => {
  const { version } = JSON.parse(read('package.json'))
  const urls = [...read('README.md').matchAll(/strudel-scripts@([^/]+)\/dist\/([\w-]+\.js)/g)]
  expect([...new Set(urls.map(([, v]) => v))]).toEqual([version])
  expect(read('CHANGELOG.md').match(/^## (\S+)/m)?.[1]).toBe(version)
  expect(urls.map(([, , file]) => file).sort()).toEqual(readdirSync('dist').sort())
})
