import type { Page } from '@playwright/test'
import { expect, test } from './strudel'

// remember the nodes of our synths, and which of them have ended
const watch = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as any
    g.nodes = []
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        if (!/^(dco|resonator)/.test(args[1])) return
        g.nodes.push(this)
        const { postMessage } = this.port
        this.port.postMessage = (...message: any[]) => {
          ;(this as any).ended = true
          postMessage.apply(this.port, message as any)
        }
      }
    }
  })
for (const sound of ['dco'])
  test(`a note of ${sound} slides from the one before it`, async ({ strudel }) => {
    await watch(strudel.page)
    await strudel.evaluate(`a: note("<c3 c4>").s("${sound}").glide(1).cps(1)`)
    await strudel.page.waitForFunction(() => (globalThis as any).nodes.length > 1)
    const seen = await strudel.page.evaluate(async () => {
      const node = (globalThis as any).nodes[1]
      const values: number[] = []
      for (let i = 0; i < 80; i++) {
        values.push(Math.abs(node.parameters.get('glide').value))
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      return values
    })
    expect(Math.max(...seen)).toBeGreaterThan(50)
    expect(seen.at(-1)).toBeLessThan(Math.max(...seen))
  })
