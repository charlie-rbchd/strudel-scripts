import type { FeatureContext } from '../feature'
import { extensions, type ArmBinding, type Binding } from '../shared/extensions'
import type { State } from './state'
import type { Mixer } from './types'
import type { Actions } from './actions'
import type { Quantize } from './quantize'
import type { Morphs } from './morph'
import type { Scenes } from './scenes'
import type { Chain } from './chain'
import type { All } from './all'
import type { Recorder } from './recorder'
import { clearHint, DELETE, type Hint, inCycles, SHIFT } from '../shared/hint'

// an alt+key shortcut
interface KeyBinding extends Binding {
  run(e: KeyboardEvent): unknown
  repeat?: boolean
  picks?: boolean // leaves the settings that were picked as they are, instead of applying them first
}

// Keyboard
// Every shortcut is declared in ARMS, KEYS or DIGIT below. The handlers only know about
// modifiers and those tables, and the mode-line hint and the help panel are generated from
// them too. A binding can provide: label, doc, run / digit / keys, and the optional hooks
// down, up, reset, stray, hint, queued and message.
export function createKeyboard({
  rt,
  M,
  mixer,
  actions,
  quantize,
  morph,
  scenes,
  chain,
  all,
  recorder,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  actions: Actions
  quantize: Quantize
  morph: Morphs
  scenes: Scenes
  chain: Chain
  all: All
  recorder: Recorder
}) {
  const down = new Set<string>() // arm keys that are on: held with alt, or tapped
  const TAP_MS = 400 // a longer press only lasts while it is down, as does one with which another key was pressed
  let tap: { code: string; at: number } | null = null // what can still become a tap
  let tapped: string | null = null // stays on until alt is let go, or it or another one is pressed
  let held = 0 // consecutive auto-repeats of a nudge key, used for acceleration
  let isShiftTap = false // shift is down, and nothing else was pressed since
  let pressedAt = -Infinity // the last key
  let shiftNow = false // follows the shift key, so hints can show recall vs store live

  // Delete, while a key is armed: the next digit clears that one, and a second Delete all of them
  const createClearing = (clear: (n: number) => void, clearAll: () => void) => {
    let isArmed = false
    const reset = () => {
      isArmed = false
    }
    const step = () => {
      if (isArmed) clearAll()
      isArmed = !isArmed
    }
    return {
      hint: (all: string) => (isArmed ? clearHint(all) : null),
      // whether the digit was for this
      digit(n: number) {
        if (!isArmed) return false
        reset()
        clear(n)
        return true
      },
      keys: { Backspace: step, Delete: step },
      hooks: { up: reset, reset, stray: reset }, // any other key cancels it
    }
  }
  const clearing = {
    scenes: createClearing(
      (n) => mixer.clearScene(n),
      () => mixer.clearScenes(),
    ),
    knobs: createClearing(
      (n) => mixer.clearKnobKey(n),
      () => mixer.clearKnobKeys(),
    ),
  }

  // On a Mac, alt with N, E or I starts an accent, and preventDefault doesn't keep that out of the editor. So for as long
  // as such a key is down, nothing has the focus.
  let unfocused: { el: HTMLElement; code: string } | null = null
  const unfocus = (code: string) => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || el === document.body) return
    unfocused = { el, code }
    el.blur()
  }
  const refocus = () => {
    if (unfocused && document.activeElement === document.body) unfocused.el.focus({ preventScroll: true })
    unfocused = null
  }

  const disarm = (code: string) => {
    if (down.delete(code))
      arms()
        .find((a) => a.code === code)
        ?.up?.()
    if (tapped === code) tapped = null
  }
  const disarmAll = () => {
    down.clear()
    tap = tapped = null
    arms().forEach((a) => a.reset?.())
  }
  const arm = (a: ArmBinding) => {
    const stays = () => a.stays?.() ?? true
    if (tapped === a.code) {
      tapped = null
      if (stays()) return // it ends when this press does
    }
    down.add(a.code)
    a.down?.()
    if (!stays()) return
    if (tapped && unfocused?.code === tapped) unfocused.code = a.code // its accent is still to come
    if (tapped) disarm(tapped)
    tap = { code: a.code, at: performance.now() }
  }

  const holds = () => M.mode === 'momentary' && !M.preparing // a key only lasts while it is down
  const go = () => (holds() ? 'hold' : 'go')
  const kindOf = (e: KeyboardEvent) => (e.shiftKey ? 'soloed' : 'muted')
  const DIGIT: Binding & { run(n: number, e: KeyboardEvent): unknown } = {
    label: '1-9',
    doc: 'mute a track',
    more: [
      ['+Shift', 'solo'],
      ['0', 'clear'],
    ],
    run: (n: number, e: KeyboardEvent) => (n === 0 ? actions.clear(kindOf(e)) : actions.track(n, kindOf(e), e.code)),
  }

  // Keys that change what the others do, while you hold them or after a tap. Of those that are on, the last one that was pressed supplies the mode-line hint, and the last
  // one with a `digit` handler gets the digits.
  const OWN_ARMS: ArmBinding[] = [
    {
      code: 'KeyQ',
      label: 'Q',
      doc: 'scenes',
      more: [
        ['+1-9', 'recall'],
        ['+Shift+1-9', 'store'],
        ['+Delete', 'clear (twice = all)'],
        ['+E', 'export'],
        ['+I', 'import'],
      ],
      hint: () =>
        clearing.scenes.hint('scenes') ??
        (shiftNow
          ? { title: 'STORE', keys: [['1-9', 'store']] }
          : {
              title: 'RECALL',
              keys: [
                ['1-9', go()],
                [SHIFT, 'store'],
                [DELETE, 'clear'],
                ['E', 'export'],
                ['I', 'import'],
              ],
            }),
      digit(n, e) {
        if (clearing.scenes.digit(n) || n === 0) return
        if (e.shiftKey) mixer.storeScene(n)
        else actions.recallScene(n, e.code)
      },
      keys: {
        ...clearing.scenes.keys,
        KeyE: () => mixer.exportScenes(),
        KeyI: () => mixer.importScenes(),
      },
      queued: () => (M.staged?.scene ? (M.staged.over !== null ? 'morph to ' : '') + 'scene ' + M.staged.scene : null),
      ...clearing.scenes.hooks,
      message: scenes.message,
    },
    {
      code: 'KeyW',
      label: 'W',
      doc: 'morph',
      more: [
        ['+1-9', 'glide to a scene'],
        ['+R', 'back to the active one'],
        ['+Shift+R', 'restore'],
        ['- =', 'how many cycles, or by hand'],
      ],
      hint: () => ({
        title: 'MORPH',
        keys: [
          ['1-9', M.morphLen ? go() : 'go'],
          ['R', shiftNow ? 'restore' : 'back'],
          ['- =', M.morphLen ? inCycles(M.morphLen) : 'by hand'],
        ],
      }),
      digit(n, e) {
        if (n > 0) actions.morphScene(n, e.code)
      },
      keys: {
        KeyR: (e) => (e.shiftKey ? actions.morphRestore() : actions.morphBack()),
        Minus: () => mixer.setMorphLen(M.morphLen > 1 ? M.morphLen / 2 : 0),
        Equal: () => mixer.setMorphLen(M.morphLen * 2 || 1),
      },
      repeats: ['Minus', 'Equal'],
    },
    {
      code: 'KeyN',
      label: 'N',
      doc: 'next: a chain of scenes',
      more: [
        ['+1-9', 'its scenes, in order'],
        ['+Shift+1-9', 'glide into it'],
        ['- =', 'how many cycles the next one lasts, or the selected one'],
        ['+Delete', 'take the last one out (hold = all)'],
        ['+[ ]', 'select one, or 0 the first'],
        ['+Enter', 'play, from the selected one or where it was'],
        ['+.', 'pause'],
        ['+Shift', 'whether to glide into the selected one'],
      ],
      hint: chain.arm.hint,
      digit(n, e) {
        if (n > 0) chain.arm.add(n, e.shiftKey)
        else chain.arm.select(0)
      },
      keys: {
        Minus: () => chain.arm.changeLength(1 / 2),
        Equal: () => chain.arm.changeLength(2),
        Enter: chain.arm.play,
        Period: chain.arm.pause,
        BracketLeft: () => chain.arm.move(-1),
        BracketRight: () => chain.arm.move(1),
        Backspace: chain.arm.takeOut,
        Delete: chain.arm.takeOut,
      },
      repeats: ['Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backspace', 'Delete'],
      down: chain.arm.down,
      up: chain.arm.up,
      reset: chain.arm.reset,
      tapShift: chain.arm.toggleGlide,
    },
    {
      code: 'KeyX',
      label: 'X',
      doc: 'tracks 10-18',
      more: [
        ['+1-9', 'mute'],
        ['+Shift+1-9', 'solo'],
      ],
      hint: () => ({
        title: 'TRACKS 10-18',
        keys: [
          ['1-9', shiftNow ? 'solo' : 'mute'],
          [SHIFT, 'solo'],
        ],
      }),
      digit(n, e) {
        if (n > 0) actions.track(n + 9, kindOf(e), e.code)
      },
    },
    {
      code: 'KeyF',
      label: 'F',
      doc: 'fill: tap = one-shot, hold = continuous',
      stays: () => false,
      hint: () => ({
        title: 'FILL',
        keys: [
          ['tap', 'once'],
          ['hold', 'go on'],
        ],
      }),
      down: actions.fill.press,
      up: actions.fill.release,
      reset: actions.fill.cancel,
    },
    {
      code: 'KeyK',
      label: 'K',
      doc: 'knobs',
      more: [
        ['+1-9', 'select, or press a button'],
        ['+Shift+1-9', 'give the selected one that number'],
        ['+Delete', 'clear a number (twice = all)'],
      ],
      hint: () =>
        clearing.knobs.hint('numbers') ??
        (shiftNow
          ? { title: 'ASSIGN', keys: [['1-9', 'to this knob']] }
          : {
              title: 'KNOB',
              keys: [
                ['1-9', 'select'],
                [SHIFT, 'assign'],
                [DELETE, 'clear'],
              ],
            }),
      digit(n, e) {
        if (clearing.knobs.digit(n)) return
        if (e.shiftKey) mixer.assignKnob(n)
        else actions.pickKnob(n, e.code)
      },
      keys: clearing.knobs.keys,
      ...clearing.knobs.hooks,
    },
    {
      code: 'KeyA',
      label: 'A',
      doc: 'all: turn the same knob of every track',
      more: [
        ['- =', 'or drag one'],
        ['+[ ]', 'another knob'],
        ['+Backspace', 'back to their saved values'],
      ],
      hint: () => ({
        title: 'ALL',
        keys: [
          ['- =', 'or drag'],
          ['[ ]', 'other knob'],
          [DELETE, 'back to saved'],
        ],
      }),
      keys: {
        BracketLeft: () => all.select(-1),
        BracketRight: () => all.select(1),
      },
      repeats: ['BracketLeft', 'BracketRight'],
      down: all.down,
      up: all.up,
      reset: all.up,
    },
    {
      code: 'KeyC',
      label: 'C',
      doc: 'capture: start or stop recording',
      more: [['+Delete', 'stop without saving']],
      stays: recorder.isEnding, // to delete it
      hint: () => (recorder.isEnding() ? { title: 'RELEASE to save', keys: [[DELETE, 'do not save']] } : null),
      down: recorder.press,
      up: recorder.release,
      reset: recorder.release, // it is never lost
      keys: {
        Backspace: () => mixer.deleteRecording(),
        Delete: () => mixer.deleteRecording(),
      },
      message: recorder.message,
    },
    { code: 'Slash', label: '/', doc: 'show this help', hint: () => ({ title: 'HELP' }) },
  ]

  // Plain alt+key bindings. `repeat: true` lets key auto-repeat re-run the action.
  const KEYS: Record<string, KeyBinding> = {
    KeyR: {
      label: 'R',
      doc: 'revert to the active scene',
      more: [['+Shift', 'restore']],
      run: (e) => (e.shiftKey ? actions.restore() : actions.revert()),
      queued() {
        const s = M.staged
        return s?.params && !s.scene
          ? (s.over !== null ? 'morph ' : '') + (s.restore ? 'restore' : s.over !== null ? 'back' : 'revert')
          : null
      },
    },
    KeyS: {
      label: 'S',
      doc: 'save into the active scene',
      run: () => mixer.save(), // never queued: it saves what you hear
    },
    KeyG: { label: 'G', doc: 'cycle the fill grid', picks: true, run: actions.pickFillGrid },
    Tab: { label: 'Tab', doc: 'switch between immediate and momentary mode', run: () => mixer.cycleMode() },
    KeyP: {
      label: 'P',
      doc: 'prepare: what you press next lands together, when you release alt',
      run: actions.prepare,
    },
    KeyZ: {
      label: 'Z',
      doc: 'undo the last change to scenes, the chain, takes or splices, or save a deleted recording',
      run() {
        const all = [scenes.undo(), chain.undo(), recorder.undo(), ...extensions().map((x) => x.undo?.())].filter(
          (u) => !!u,
        )
        const last = all.sort((a, b) => b.at - a.at)[0]
        if (!last?.run || last.at <= M.undoneAt) return // never further back than the last change
        M.undoneAt = performance.now()
        last.run()
      },
    },
    Escape: {
      label: 'Esc',
      doc: 'cancel queued changes, and stop a morph',
      picks: true,
      run: actions.cancel,
    },
    Backspace: {
      label: 'Backspace',
      doc: 'snap the selected knob to its saved value',
      run: (e) => actions.snapKnob(e.code),
    },
    Period: {
      label: '.',
      doc: 'mute everything',
      run: (e) => actions.muteAll(e.code),
    },
    KeyB: {
      label: 'B',
      doc: 'launch quantization: land every 1, 2, 4 or 8 cycles, or at once',
      picks: true,
      run: actions.pickLaunchQuant,
    },
    KeyH: {
      label: 'H',
      doc: 'show only the tracks, hide the dock, or show all of it',
      picks: true,
      run: actions.pickView,
    },
  }
  const bracketKey: KeyBinding = {
    label: '[ ]',
    doc: 'previous / next knob, or the fader',
    repeat: true,
    run: (e) => mixer.selectKnob(e.code === 'BracketRight' ? 1 : -1),
  }
  KEYS.BracketLeft = KEYS.BracketRight = bracketKey
  const nudgeKey: KeyBinding = {
    label: '- =',
    doc: 'nudge the selected knob, or the fader',
    more: [['+Ctrl', 'fine']],
    repeat: true,
    run: (e) => {
      held = e.repeat ? held + 1 : 0
      const accel = 1 + Math.min(held / 8, 5)
      const step = (e.ctrlKey ? 0.002 : 0.02) * accel
      actions.turnKnob(e.code === 'Equal' ? step : -step, e.code)
    },
  }
  KEYS.Minus = KEYS.Equal = nudgeKey

  // every distinct binding, in priority order: what hints and help are generated from
  const OWN: Binding[] = [...OWN_ARMS, ...new Set(Object.values(KEYS))]
  const arms = () => [...OWN_ARMS, ...extensions().flatMap((x) => x.arms ?? [])]
  const bindings = (): Binding[] => [
    ...OWN,
    ...extensions().flatMap((x) => [...(x.arms ?? []), ...Object.values(x.keys ?? {})]),
  ]
  // the last one that was pressed comes first, and takes over from the others until it is let go
  const armedKeys = () => [...down].reverse().flatMap((code) => arms().find((a) => a.code === code) ?? [])
  const isPicking = () => Object.keys(M.picked).length > 0
  // whether the digits are for this key, and no menu is open
  const isActive = (code: string) => !isPicking() && armedKeys().find((a) => a.digit)?.code === code

  // find what a keydown should do: { fn, repeat, owner } or undefined
  const resolveKey = (
    e: KeyboardEvent,
  ): { fn: () => unknown; repeat?: boolean; picks?: boolean; owner?: ArmBinding } | undefined => {
    const digit = /^Digit(\d)$/.exec(e.code)
    const armed = armedKeys()
    if (digit) {
      const n = +digit[1]
      const owner = armed.find((a) => a.digit)
      return { owner, fn: () => (owner ? owner.digit!(n, e) : DIGIT.run(n, e)) }
    }
    const owner = arms().find((a) => a.code === e.code)
    if (owner) return { owner, fn: () => arm(owner) }
    for (const a of armed)
      if (a.keys?.[e.code]) return { owner: a, fn: () => a.keys![e.code](e), repeat: a.repeats?.includes(e.code) } // keys an armed key adds
    const k = KEYS[e.code] ?? extensions().find((x) => x.keys?.[e.code])?.keys?.[e.code]
    return k && { fn: () => k.run(e), repeat: k.repeat, picks: k.picks }
  }

  const MODIFIERS = new Set(['Alt', 'Shift', 'Control', 'Meta'])

  const onKeyDown = (e: KeyboardEvent) => {
    shiftNow = e.shiftKey // also runs for the shift key itself
    isShiftTap = e.key === 'Shift'
    if (!e.altKey) {
      refocus()
      if (M.preparing || isPicking()) actions.finish() // the release of alt got lost
      disarmAll() // alt is not held
      return
    }
    if (e.code !== tap?.code) tap = null
    const hit = resolveKey(e)
    if (!MODIFIERS.has(e.key)) armedKeys().forEach((a) => a !== hit?.owner && a.stray?.())
    if (!hit) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Dead' || e.keyCode === 229) unfocus(e.code)
    if (e.repeat && !hit.repeat) return
    pressedAt = performance.now()
    if (!hit.picks) actions.settle()
    hit.fn()
  }
  const onKeyUp = (e: KeyboardEvent) => {
    shiftNow = e.shiftKey
    if (e.key === 'Shift' && isShiftTap)
      armedKeys()
        .find((a) => a.digit)
        ?.tapShift?.()
    isShiftTap = false
    if (tap?.code === e.code && performance.now() - tap.at < TAP_MS) tapped = e.code
    else disarm(e.code)
    tap = null
    if (e.key === 'Alt' || (e.code === unfocused?.code && !down.has(e.code))) refocus()
    actions.release(e.code)
    if (e.key === 'Alt') {
      ;[...down].forEach(disarm) // finish whatever was armed
      disarmAll()
      actions.finish()
    }
  }
  const onBlur = () => {
    refocus()
    disarmAll()
    shiftNow = false
    actions.abandon()
  }
  const guard = (fn: (e: KeyboardEvent) => void) => (e: KeyboardEvent) => {
    try {
      fn(e)
    } catch (err) {
      console.warn('mixer key handler:', err)
    }
  }
  rt.listen('keydown', guard(onKeyDown), true)
  rt.listen('keyup', guard(onKeyUp), true)
  const onPointerDown = (e: Event) => {
    tap = null // such as a drag with A
    // like another key, a click anywhere else closes the menu
    if (isPicking() && !(e.target instanceof Element && e.target.closest('[data-choice]'))) actions.settle()
  }
  rt.listen('pointerdown', onPointerDown, true)
  rt.listen('blur', onBlur, false) // non-capturing: only fires when the whole window loses focus

  // What is waiting, or on its way
  const state = (): Hint[] => {
    const text = OWN.flatMap((b) => b.queued?.() ?? []).join(', ')
    const wait = quantize.remaining()
    if (M.staged && wait === null) return [{ title: 'RELEASE to apply', text }]
    const left = morph.remaining()
    return [
      ...(wait === null ? [] : [{ title: `LANDS in ${wait.toFixed(1)}`, text }]),
      ...(left ? [{ title: `${left.restore ? 'RESTORED' : 'SCENE ' + left.scene} in ${left.cycles.toFixed(1)}` }] : []),
    ]
  }
  // For the mode line: first what you did last, which is a message or the key that is down
  const hints = (): Hint[] => {
    const messages = bindings().flatMap((b) => b.message?.() ?? [])
    const latest = messages.filter(({ at }) => at >= pressedAt).sort((a, b) => b.at - a.at)[0]
    const armed = isPicking() ? null : armedKeys()[0]?.hint()
    const first = latest ?? armed
    const waiting = state()
    if (!first && !waiting.length && M.preparing) return [{ title: 'PREPARE', text: 'press what lands together' }]
    const lasting = extensions().flatMap((x) => Object.values(x.keys ?? {}).flatMap((k) => k.hint?.() ?? []))
    return [...(first ? [first] : lasting), ...waiting]
  }

  return { bindings, DIGIT, hints, isShiftDown: () => shiftNow, isActive, helpShown: () => down.has('Slash') }
}

export type Keyboard = ReturnType<typeof createKeyboard>
