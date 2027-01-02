import { describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'

describe('installFeature', () => {
  it('undoes the previous run first, in reverse order', () => {
    const log: string[] = []
    const setup = (run: string) =>
      installFeature('test', (rt) => {
        log.push('setup ' + run)
        rt.onCleanup(() => log.push(`first ${run} ${rt.reinstalling}`))
        return () => log.push('last ' + run)
      })
    setup('1')
    setup('2')
    expect(log).toEqual(['setup 1', 'last 1', 'first 1 true', 'setup 2'])
  })

  it('runs every cleanup, even when one fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cleanup = vi.fn()
    installFeature('failing', (rt) => {
      rt.onCleanup(cleanup)
      rt.onCleanup(() => {
        throw new Error('no')
      })
    })
    ;(globalThis as any).__failingCleanup()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalledOnce()
  })

  it('undoes one that fails to start, and lets the others start', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const cleanup = vi.fn()
    installFeature('broken', (rt) => {
      rt.onCleanup(cleanup)
      throw new Error('no')
    })
    expect(cleanup).toHaveBeenCalledOnce()
    expect(error).toHaveBeenCalledWith('broken could not start:', new Error('no'))
  })

  it('ends its timers', () => {
    vi.useFakeTimers()
    const tick = vi.fn()
    installFeature('ticking', (rt) => rt.every(20, tick))
    vi.advanceTimersByTime(45)
    ;(globalThis as any).__tickingCleanup()
    vi.advanceTimersByTime(45)
    expect(tick).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('removes its listeners', () => {
    const onBlur = vi.fn()
    installFeature('listening', (rt) => rt.listen('blur', onBlur))
    window.dispatchEvent(new Event('blur'))
    ;(globalThis as any).__listeningCleanup()
    window.dispatchEvent(new Event('blur'))
    expect(onBlur).toHaveBeenCalledOnce()
  })
})
