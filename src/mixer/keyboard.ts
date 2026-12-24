import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mix, Mixer } from './types'
import type { Mutes } from './mutes'
import type { Session } from './session'
import type { Knobs } from './knobs'
import type { Fills } from './fills'
import type { Quantize } from './quantize'

// one shortcut, or a family of them, as shown in the help panel
interface Binding {
  label: string
  doc: string
  queued?(): string | null // what it has queued, for the mode line
  toast?(): string | null // a message that overrides the hints for a while
}

// an alt+key shortcut
interface KeyBinding extends Binding {
  run(e: KeyboardEvent): unknown
  repeat?: boolean
}

// a key held together with alt, that changes what the other keys do
interface ArmBinding extends Binding {
  code: string
  hint(): string
  digit?(n: number, e: KeyboardEvent): unknown
  keys?: Record<string, () => void>
  down?(): void
  up?(): void
  reset?(): void
  stray?(): void
}

// Keyboard
// Every shortcut is declared in ARMS, KEYS or DIGIT below. The handlers only know about
// modifiers and those tables, and the mode-line hint and the help panel are generated from
// them too. A binding can provide: label, doc, run / digit / keys, and the optional hooks
// down, up, reset, stray, hint, queued and toast.
export function createKeyboard({
  rt,
  M,
  mixer,
  mutes,
  session,
  knobs,
  fills,
  quantize,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  mutes: Mutes
  session: Session
  knobs: Knobs
  fills: Fills
  quantize: Quantize
}) {
  const { resolve, flip } = mutes
  const { prepared, queueing, stage, launch } = session
  const { order: knobOrder, selected: selectedKnob, saved: savedVal } = knobs
  const down = new Set<string>() // arm keys currently held with alt
  let held = 0 // consecutive auto-repeats of a nudge key, used for acceleration
  let shiftNow = false // follows the shift key, so hints can show recall vs store live
  let clearArm = false // alt+q, Delete: the next digit clears that scene

  // a change applies now, or is queued: until alt is released in prepared mode, until a boundary when quantized
  const act = (now: () => void, queued: () => void) => {
    if (!queueing()) return now()
    queued()
    if (!prepared()) launch()
  }
  const edit = (change: (s: Pick<Mix, 'muted' | 'soloed'>) => void) =>
    act(
      () => change(M.live),
      () => change(stage()),
    )
  const chord = (b: Binding) => 'alt+' + b.label.toLowerCase()

  const clearReset = () => {
    clearArm = false
  }
  const clearStep = () => {
    if (clearArm) {
      clearArm = false
      mixer.clearScenes() // second Delete: all scenes
    } else clearArm = true
  }

  // digits with no arm key held: mute / solo, or a momentary hold
  const digitDefault = (n: number, e: KeyboardEvent) => {
    if (M.mode === 'momentary') {
      const k = resolve(n)
      return k && mutes.hold(e.code, [k], e.shiftKey ? 'solo' : undefined)
    }
    const kind = e.shiftKey ? 'soloed' : 'muted'
    if (n === 0) return edit((s) => s[kind].clear())
    const k = resolve(n)
    if (k) edit((s) => flip(s[kind], k))
  }
  const DIGIT = {
    label: '1-9',
    doc: 'mute a track · +Shift solo · 0 clears · momentary mode: hold the key',
    run: digitDefault,
  }

  // Hold-to-arm keys. Order is priority: the first armed key with a `digit` handler gets
  // the digits, and the first armed key supplies the mode-line hint.
  const ARMS: ArmBinding[] = [
    {
      code: 'KeyQ',
      label: 'Q',
      doc: 'scenes: +1-9 recall · +Shift store · +Delete clear (twice = all)',
      hint: () =>
        clearArm
          ? '<b>CLEAR</b> press 1-9 · delete again: ALL scenes'
          : `<b>${shiftNow ? 'STORE' : 'RECALL'}</b> press 1-9`,
      digit(n, e) {
        if (clearArm) {
          clearArm = false
          return mixer.clearScene(n)
        }
        if (n === 0) return
        if (e.shiftKey) mixer.storeScene(n)
        else
          act(
            () => mixer.recallScene(n),
            () => mixer.prepareScene(n),
          )
      },
      keys: { Backspace: clearStep, Delete: clearStep },
      queued: () => (M.staged?.scene ? 'scene ' + M.staged.scene : null),
      up: clearReset,
      reset: clearReset,
      stray: clearReset, // any other key cancels a pending clear
    },
    {
      code: 'KeyT',
      label: 'T',
      doc: 'tracks 10-18: +1-9 mutes · +Shift solo · momentary mode: hold the key',
      hint: () => '<b>TRACKS 10-18</b> press 1-9',
      digit(n, e) {
        if (n > 0) digitDefault(n + 9, e)
      },
    },
    {
      code: 'KeyF',
      label: 'F',
      doc: 'fill: tap = one-shot, hold = continuous',
      hint: () => '<b>FILL</b> tap = one-shot · hold = continuous',
      down: () => fills.press(),
      up: () => fills.release(),
      reset: () => fills.cancel(),
    },
    {
      code: 'KeyK',
      label: 'K',
      doc: 'knobs: +1-9 select',
      hint: () => '<b>KNOB</b> press 1-9',
      digit(n) {
        const name = knobOrder()[n - 1]
        if (name) M.selected = name
      },
    },
    { code: 'Slash', label: '/', doc: 'hold to show this help', hint: () => '<b>HELP</b>' },
  ]

  // Plain alt+key bindings. `repeat: true` lets key auto-repeat re-run the action.
  const MODE_KEYS = { KeyI: 'immediate', KeyP: 'prepared', KeyM: 'momentary' } as const
  const KEYS: Record<string, KeyBinding> = {
    KeyR: {
      label: 'R',
      doc: 'revert to the active scene · +Shift restore',
      run: (e) => (e.shiftKey ? act(mixer.restore, mixer.prepareRestore) : act(mixer.revert, mixer.prepareRevert)),
      queued() {
        const s = M.staged
        return s?.params && !s.scene ? (s.restore ? 'restore' : 'revert') : null
      },
    },
    KeyS: {
      label: 'S',
      doc: 'save into the active scene',
      // with changes waiting, it saves what they lead to
      run: () => (prepared() || M.staged ? mixer.prepareSave() : mixer.save()),
      queued: () => (M.staged?.save ? 'save' : null),
    },
    KeyG: { label: 'G', doc: 'cycle the fill grid', run: () => mixer.cycleFillGrid() },
    KeyZ: {
      label: 'Z',
      doc: 'undo the last scene clear',
      run: () => mixer.undoClear(),
      toast() {
        const u = M.sceneUndo
        return u && u.bank === M.bankId && performance.now() - M.clearedAt < 2000
          ? u.what + ' cleared · ' + chord(KEYS.KeyZ) + ' to undo'
          : null
      },
    },
    Tab: { label: 'Tab', doc: 'cycle mode', run: () => mixer.cycleMode() },
    Escape: { label: 'Esc', doc: 'cancel queued changes', run: () => (M.staged = null) },
    Backspace: {
      label: 'Backspace',
      doc: 'snap the selected knob to its saved value',
      run: () => {
        const k = selectedKnob()
        if (k) mixer.set(k, savedVal(k))
      },
    },
    Period: {
      label: '.',
      doc: 'mute everything',
      run: (e) => {
        if (M.mode === 'momentary') return mutes.hold(e.code, M.tracks, 'mute')
        edit((s) => {
          s.soloed.clear()
          M.tracks.forEach((k) => s.muted.add(k))
        })
      },
    },
    KeyB: {
      label: 'B',
      doc: 'launch quantization: changes land on every 1, 2, 4 or 8 cycles, or at once',
      run: () => mixer.cycleLaunchQuant(),
    },
    KeyL: {
      label: 'L',
      doc: 'toggle live input (the microphone, as s("liveinput"))',
      run: () => mixer.liveInput.toggle(),
    },
    KeyH: { label: 'H', doc: 'hide / show the overlay', run: () => mixer.toggleOverlay() },
  }
  const modeKey: KeyBinding = {
    label: 'I P M',
    doc: 'immediate / prepared / momentary mode',
    run: (e) => mixer.setMode(MODE_KEYS[e.code as keyof typeof MODE_KEYS]),
  }
  Object.keys(MODE_KEYS).forEach((c) => (KEYS[c] = modeKey))
  const bracketKey: KeyBinding = {
    label: '[ ]',
    doc: 'previous / next knob',
    run: (e) => mixer.selectKnob(e.code === 'BracketRight' ? 1 : -1),
  }
  KEYS.BracketLeft = KEYS.BracketRight = bracketKey
  const nudgeKey: KeyBinding = {
    label: '- =',
    doc: 'nudge the selected knob · Ctrl = fine',
    repeat: true,
    run: (e) => {
      const k = selectedKnob()
      if (!k) return
      held = e.repeat ? held + 1 : 0
      const accel = 1 + Math.min(held / 8, 5)
      const step = (e.ctrlKey ? 0.002 : 0.02) * accel
      mixer.nudgePos(k, e.code === 'Equal' ? step : -step)
    },
  }
  KEYS.Minus = KEYS.Equal = nudgeKey

  // every distinct binding, in priority order: what hints and help are generated from
  const BINDINGS: Binding[] = [...ARMS, ...new Set(Object.values(KEYS))]
  const armedKeys = () => ARMS.filter((a) => down.has(a.code))

  // find what a keydown should do: { fn, repeat, owner } or undefined
  const resolveKey = (e: KeyboardEvent): { fn: () => unknown; repeat?: boolean; owner?: ArmBinding } | undefined => {
    const digit = /^Digit(\d)$/.exec(e.code)
    const arms = armedKeys()
    if (digit) {
      const n = +digit[1]
      const owner = arms.find((a) => a.digit)
      return { owner, fn: () => (owner ? owner.digit!(n, e) : DIGIT.run(n, e)) }
    }
    const arm = ARMS.find((a) => a.code === e.code)
    if (arm)
      return {
        owner: arm,
        fn: () => {
          down.add(arm.code)
          arm.down?.()
        },
      }
    for (const a of arms) if (a.keys?.[e.code]) return { owner: a, fn: a.keys[e.code] } // keys an armed key adds
    const k = KEYS[e.code]
    return k && { fn: () => k.run(e), repeat: k.repeat }
  }

  // what the handlers do besides dispatching bindings: three small lifecycle lists
  const ON_KEYUP = [(e: KeyboardEvent) => mutes.release(e.code)]
  const ON_ALT_UP = [mutes.releaseAll, launch]
  const ON_BLUR = [mutes.releaseAll, () => M.staged?.at === null && (M.staged = null)] // what waits for a boundary still lands
  const MODIFIERS = new Set(['Alt', 'Shift', 'Control', 'Meta'])

  const onKeyDown = (e: KeyboardEvent) => {
    shiftNow = e.shiftKey // also runs for the shift key itself
    quantize.land() // a change the scheduler has passed is no longer waiting
    if (!e.altKey) {
      down.clear() // alt is not held, so nothing can be armed
      ARMS.forEach((a) => a.reset?.())
      return
    }
    const hit = resolveKey(e)
    if (!MODIFIERS.has(e.key)) armedKeys().forEach((a) => a !== hit?.owner && a.stray?.())
    if (!hit) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat || hit.repeat) hit.fn()
  }
  const onKeyUp = (e: KeyboardEvent) => {
    shiftNow = e.shiftKey
    const arm = ARMS.find((a) => a.code === e.code)
    if (arm && down.delete(e.code)) arm.up?.() // only if it was armed, so a bare F can't fire a one-shot
    ON_KEYUP.forEach((fn) => fn(e))
    if (e.key === 'Alt') {
      armedKeys().forEach((a) => a.up?.()) // alt came up first: finish whatever was armed
      down.clear()
      ARMS.forEach((a) => a.reset?.())
      ON_ALT_UP.forEach((fn) => fn())
    }
  }
  const onBlur = () => {
    down.clear()
    shiftNow = false
    ARMS.forEach((a) => a.reset?.())
    ON_BLUR.forEach((fn) => fn())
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
  rt.listen('blur', onBlur, false) // non-capturing: only fires when the whole window loses focus

  // the text of the mode line: queued changes, then a toast, then the armed key's hint
  const hint = () => {
    const queued = BINDINGS.map((b) => b.queued?.()).filter(Boolean)
    const armed = armedKeys()[0]?.hint()
    if (M.staged) {
      const wait = quantize.remaining()
      // a change can wait for a while, so an armed key keeps its hint
      if (wait !== null) return [armed, `<b>LANDS in ${wait.toFixed(1)}</b>`, ...queued].filter(Boolean).join(' · ')
      return ['<b>RELEASE to apply</b>', ...queued].join(' · ')
    }
    for (const b of BINDINGS) {
      const t = b.toast?.()
      if (t) return t
    }
    return armed ?? ''
  }

  return { BINDINGS, DIGIT, hint, helpShown: () => down.has('Slash') }
}

export type Keyboard = ReturnType<typeof createKeyboard>
