/* eslint-disable */
// @ts-nocheck: moved as is, to be split into typed files
// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// sane defaults
setGainCurve((x) => Math.pow(x, 2))

// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// pattern extensions
// todo(cha): realtime auto-tune effect

// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// feature helper
// Run a prebake feature once per evaluation: re-running it first undoes the previous run.
// setup(ctx) gets { onCleanup, listen, reinstalling } and may also return its own cleanup function.
function installFeature(name, setup) {
  const key = '__' + name + 'Cleanup'
  const cleanups = []
  const ctx = {
    reinstalling: false, // true while a re-evaluation is replacing this run, so features can keep what should survive it
    onCleanup: (fn) => cleanups.push(fn),
    listen: (type, fn, capture) => {
      window.addEventListener(type, fn, capture)
      cleanups.push(() => window.removeEventListener(type, fn, capture))
    },
  }
  globalThis[key]?.(true) // undo the previous run, telling it this is a re-install
  globalThis[key] = (reinstall) => {
    ctx.reinstalling = !!reinstall
    // one failing cleanup must not stop the others
    cleanups
      .splice(0)
      .reverse()
      .forEach((fn) => {
        try {
          fn()
        } catch (err) {
          console.warn(name + ' cleanup:', err)
        }
      })
  }
  const own = setup(ctx) // registered before setup runs, so a setup that throws can still be undone
  if (typeof own === 'function') cleanups.push(own)
}

// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// vim system clipboard
installFeature('vimSystemClipboard', ({ listen }) => {
  const vim = window.Vim
  if (!vim || typeof vim.getRegisterController !== 'function') {
    console.warn('vim clipboard: window.Vim not found, nothing installed')
    return
  }

  const unnamed = vim.getRegisterController().unnamedRegister
  const previousSetText = unnamed.setText
  const origSetText = previousSetText.bind(unnamed)

  unnamed.setText = function (text, linewise, blockwise) {
    origSetText(text, linewise, blockwise)
    if (!text) return
    // write to the system clipboard (linewise yanks get their trailing newline)
    const clipText = linewise && !text.endsWith('\n') ? text + '\n' : text
    navigator.clipboard?.writeText?.(clipText)?.catch(() => {})
  }

  // sync the system clipboard back into Vim only when it changed outside
  const onFocus = async () => {
    try {
      if (!navigator.clipboard?.readText) return
      const clipText = await navigator.clipboard.readText()
      // don't overwrite the register if it already matches what we just yanked
      const current = unnamed.toString()
      const normalizedCurrent = unnamed.linewise && !current.endsWith('\n') ? current + '\n' : current
      if (clipText && clipText !== normalizedCurrent) {
        origSetText(clipText, clipText.endsWith('\n'), false)
      }
    } catch (_) {}
  }
  listen('focus', onFocus)
  return () => {
    unnamed.setText = previousSetText
  }
})

// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// theme overrides
installFeature('themeOverrides', () => {
  const style = document.createElement('style')
  style.id = 'strudel-theme-overrides'
  style.textContent =
    ':root { --cursor: rgba(250, 0, 0, 0.8); }' +
    '.cm-editor:not(.cm-focused) .cm-fat-cursor { outline: solid 1px var(--cursor) !important; }' +
    '.cm-editor .cm-fat-cursor { background: var(--cursor) !important; }' +
    '.code-container .cm-cursor { border-left: 2px solid var(--cursor) !important; }' +
    '.cm-activeLine { background-color: var(--selection, transparent) !important; }'
  document.head.appendChild(style)
  return () => style.remove()
})

// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// elektron-style performance mixer
// todo(cha): live knobs change in superdough
function installPerformanceMixer(rt) {
  // ---------- mixes: the data type behind live / saved / prev / scenes ----------
  // A mix is { muted: Set, soloed: Set, params: {} }. A snapshot is the same with arrays,
  // so it can go into localStorage.
  function createMixes() {
    const empty = () => ({ muted: new Set(), soloed: new Set(), params: {} })
    const clone = (s) => ({ muted: new Set(s.muted), soloed: new Set(s.soloed), params: { ...s.params } })
    const toSnap = (s) => ({ muted: [...s.muted], soloed: [...s.soloed], params: { ...s.params } })
    const fromSnap = (sn) => ({ muted: new Set(sn.muted), soloed: new Set(sn.soloed), params: { ...sn.params } })
    return { empty, clone, toSnap, fromSnap }
  }

  // ---------- state: survives re-evaluation ----------
  // The one place that lists every field. Updated in place: patterns evaluated earlier keep a
  // reference to this object, so it must never be replaced.
  function createState({ mixes }) {
    const defaults = () => ({
      tracks: [], // track keys in order of appearance (alt+1 = first)
      knobs: {}, // name -> { def, min, max, curve }
      links: [], // { leader, label, min, max, curve } declared by the last evaluation
      marks: {}, // track key -> 'mute' | 'solo' | null, the marker the code declared last evaluation
      hold: {}, // track key -> 'mute' | 'solo' | 'open', momentary override while a key is held
      orbitOf: {}, // track key -> orbit number
      nextOrbit: 20, // first auto-assigned orbit
      freeOrbits: [], // auto orbits released by deleted tracks, reused before allocating new ones
      live: mixes.empty(), // what you're editing
      saved: mixes.empty(), // mirror of the active scene
      prev: null, // snapshot taken just before the last revert or restore
      staged: null, // changes prepared while alt is held
      selected: null, // name of the knob the keyboard controls
      scenes: {}, // slot -> snapshot, the current bank (mirrored in localStorage)
      scene: 1, // active slot
      bankId: null, // pattern id the loaded bank belongs to
      sceneUndo: null, // { bank, scenes, what }: one level of undo for scene clears
      clearedAt: 0, // when the last clear happened, for the toast
      mode: 'immediate', // 'immediate' | 'prepared' | 'momentary'
      fillQuant: 'cycle', // 'cycle' | 'step'
      fillSteps: 16, // slots per cycle in step mode
      shotLen: 1, // slots a one-shot fill lasts
      hidden: false, // overlay hidden
      prefsLoaded: false, // prefs are read from localStorage once per page load
    })

    const M = (globalThis.__mixerState ??= {})
    const d = defaults()
    for (const k in d) M[k] ??= d[k] // fill in whatever is missing
    for (const k in M) if (!(k in d)) delete M[k] // drop fields that no longer exist
    M.live = { ...mixes.empty(), ...M.live } // the nested mixes get the same treatment
    M.saved = { ...mixes.empty(), ...M.saved }
    if (M.prev) M.prev = { ...mixes.empty(), ...M.prev }
    M.hold = {} // holds belong to key handlers of the previous install
    return M
  }

  // ---------- prefs: settings that survive a page reload ----------
  function createPrefs(M) {
    const PREFS_KEY = 'mixer-prefs'
    const save = () => {
      try {
        localStorage.setItem(
          PREFS_KEY,
          JSON.stringify({
            mode: M.mode,
            fillQuant: M.fillQuant,
            fillSteps: M.fillSteps,
            shotLen: M.shotLen,
            hidden: M.hidden,
          }),
        )
      } catch (e) {}
    }
    if (!M.prefsLoaded) {
      M.prefsLoaded = true
      try {
        const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
        if (p.mode) M.mode = p.mode
        else if (typeof p.prepared === 'boolean') M.mode = p.prepared ? 'prepared' : 'immediate'
        if (p.fillQuant) M.fillQuant = p.fillQuant
        if (p.fillSteps) M.fillSteps = p.fillSteps
        if (p.shotLen) M.shotLen = p.shotLen
        if (typeof p.hidden === 'boolean') M.hidden = p.hidden
      } catch (e) {}
    }
    return { save }
  }

  // ---------- evaluation: the repl's Pattern.p, and the lifecycle of one evaluation ----------
  // Features subscribe instead of being called: onStart runs before the user's code does,
  // onSettled runs shortly after it has finished (what it declared is known by then).
  function createEvaluation({ rt }) {
    const SETTLE_MS = 100 // how long after an evaluation starts its code is assumed to have run
    const startFns = []
    const settleFns = []
    let timer
    const run = (fns) =>
      fns.forEach((fn) => {
        try {
          fn()
        } catch (err) {
          console.warn('mixer evaluation hook:', err)
        } // never break the repl's evaluation
      })
    const begin = () => {
      run(startFns)
      clearTimeout(timer)
      timer = setTimeout(() => run(settleFns), SETTLE_MS)
    }
    rt.onCleanup(() => clearTimeout(timer))

    return {
      onStart: (fn) => startFns.push(fn),
      onSettled: (fn) => settleFns.push(fn),
      // the repl assigns Pattern.prototype.p at the start of each evaluation: wrap whatever it assigns
      hookP(wrap) {
        let raw = Object.getOwnPropertyDescriptor(Pattern.prototype, 'p')?.value
        let wrapped = raw && wrap(raw)
        Object.defineProperty(Pattern.prototype, 'p', {
          configurable: true,
          get: () => wrapped || undefined,
          set: (fn) => {
            raw = fn
            wrapped = wrap(fn)
            begin()
          },
        })
        rt.onCleanup(() =>
          Object.defineProperty(Pattern.prototype, 'p', { configurable: true, writable: true, value: raw }),
        )
      },
    }
  }

  // ---------- mutes: mute / solo state, momentary holds, and the mute API ----------
  function createMutes({ M, mixer, evaluation }) {
    const resolve = (x) => (typeof x === 'number' ? M.tracks[x - 1] : x)
    const flip = (set, k, on = !set.has(k)) => {
      if (on) set.add(k)
      else set.delete(k)
    }
    // A solo only counts while its track exists, so deleting a soloed track doesn't silence the rest.
    // M.tracks is rebuilt during an evaluation, so the tracks of the last finished one count too.
    let settled = M.tracks.length ? new Set(M.tracks) : null
    evaluation.onSettled(() => {
      if (M.tracks.length) settled = new Set(M.tracks) // empty: evaluation threw or declared nothing
    })
    const exists = (k) => !settled || settled.has(k) || M.tracks.includes(k)

    // holds override the lasting state: 'mute' / 'open' per track, and 'solo' replaces the solo set
    const isMuted = (name, s) => {
      const h = M.hold[name]
      if (h === 'mute') return true
      if (h === 'open') return false
      let solos = new Set([...s.soloed].filter(exists))
      for (const k in M.hold) {
        if (M.hold[k] === 'solo') {
          solos = new Set(Object.keys(M.hold).filter((x) => M.hold[x] === 'solo'))
          break
        }
      }
      return solos.size > 0 ? !solos.has(name) : s.muted.has(name)
    }
    // what a track is doing under a given mix: 'on' | 'mute' | 'solo' | 'off' (silenced by someone else's solo)
    const status = (k, s) =>
      M.hold[k] === 'mute'
        ? 'mute'
        : M.hold[k] === 'open'
          ? 'on'
          : M.hold[k] === 'solo'
            ? 'solo'
            : isMuted(k, s)
              ? s.muted.has(k)
                ? 'mute'
                : 'off'
              : s.soloed.has(k)
                ? 'solo'
                : 'on'

    // momentary holds: a track is forced muted / open / soloed while its key is down
    const holds = new Map() // key code -> track keys it holds
    let chordForce = null // direction of the current chord, set by its first press
    const listeners = []
    const notify = () => listeners.forEach((fn) => fn())

    const hold = (code, keys, force) => {
      const s = M.live
      const mine = []
      keys.forEach((k) => {
        if (M.hold[k]) return // already held by another key
        const dir = force ?? chordForce ?? (isMuted(k, s) ? 'open' : 'mute')
        if (!force && chordForce === null) chordForce = dir
        M.hold[k] = dir
        mine.push(k)
      })
      if (mine.length) holds.set(code, mine)
      notify() // apply now, don't wait for any timer
    }
    const release = (code) => {
      holds.get(code)?.forEach((k) => delete M.hold[k])
      holds.delete(code)
      if (!holds.size) chordForce = null // chord is over, the next press picks a new direction
      notify()
    }
    const releaseAll = () => [...holds.keys()].forEach(release)

    const edit = (kind, x, on) => {
      const k = resolve(x)
      if (k) flip(M.live[kind], k, on)
    }
    Object.assign(mixer, {
      mute: (x) => edit('muted', x, true),
      unmute: (x) => edit('muted', x, false),
      toggleMute: (x) => edit('muted', x),
      muteAll() {
        M.live.soloed.clear()
        M.tracks.forEach((k) => M.live.muted.add(k))
      },
      unmuteAll: () => M.live.muted.clear(),
      solo: (x) => edit('soloed', x, true),
      unsolo: (x) => edit('soloed', x, false),
      toggleSolo: (x) => edit('soloed', x),
      unsoloAll: () => M.live.soloed.clear(),
    })

    return {
      resolve,
      flip,
      isMuted,
      status,
      hold,
      release,
      releaseAll,
      onChange: (fn) => listeners.push(fn), // called whenever a hold starts or ends
    }
  }

  // ---------- session: modes, staged changes, save / revert / restore ----------
  function createSession({ M, mixer, mixes, mutes, prefs }) {
    const { clone, fromSnap } = mixes
    const prepared = () => M.mode === 'prepared'
    const stage = () =>
      (M.staged ??= {
        muted: new Set(M.live.muted),
        soloed: new Set(M.live.soloed),
        params: null, // set when a revert, restore or scene recall is queued
        save: false, // set when a save is queued
        restore: false, // set when a restore is queued
        scene: null, // set when a scene recall is queued
      })

    Object.assign(mixer, {
      // applies whatever was queued while alt was held
      commit() {
        const s = M.staged
        if (!s) return
        M.staged = null
        const before = clone(M.live)
        M.live.muted = s.muted
        M.live.soloed = s.soloed
        if (s.params) M.live.params = s.params
        if (s.params || s.restore) M.prev = before // a revert, restore or recall can be undone
        if (s.scene) {
          // the scene itself is the baseline, not the live state with extra toggles on top
          M.scene = s.scene
          M.saved = M.scenes[s.scene] ? fromSnap(M.scenes[s.scene]) : clone(M.live)
        }
        if (s.save) mixer.save() // saves into the (possibly just recalled) active scene
      },
      revert() {
        M.staged = null
        M.prev = clone(M.live)
        M.live = clone(M.saved)
      },
      restore() {
        if (!M.prev) return
        M.staged = null
        const before = clone(M.live)
        M.live = clone(M.prev)
        M.prev = before
      },
      // prepared-mode variants: queue the change until alt is released
      prepareSave() {
        stage().save = true
      },
      prepareRevert() {
        const s = stage()
        s.muted = new Set(M.saved.muted)
        s.soloed = new Set(M.saved.soloed)
        s.params = { ...M.saved.params }
        s.save = false // reverting cancels a queued save
        s.restore = false
        s.scene = null
      },
      prepareRestore() {
        if (!M.prev) return
        const s = stage()
        s.muted = new Set(M.prev.muted)
        s.soloed = new Set(M.prev.soloed)
        s.params = { ...M.prev.params }
        s.restore = true
        s.save = false
        s.scene = null
      },
      setMode(mode) {
        if (mode === M.mode) return
        if (M.mode === 'prepared') mixer.commit() // leaving prepared applies anything queued
        if (M.mode === 'momentary') mutes.releaseAll() // and leaving momentary lets go of every hold
        M.mode = mode
        prefs.save()
      },
      cycleMode() {
        const modes = ['immediate', 'prepared', 'momentary']
        mixer.setMode(modes[(modes.indexOf(M.mode) + 1) % modes.length])
      },
    })

    return { prepared, stage }
  }

  // ---------- scenes: one bank per pattern, keyed by the repl's active pattern id ----------
  function createScenes({ M, mixer, mixes, session, evaluation }) {
    const { empty, clone, toSnap, fromSnap } = mixes
    const SCENES_KEY = 'mixer-scenes'

    const readBanks = () => {
      try {
        return JSON.parse(localStorage.getItem(SCENES_KEY) || '{}') || {}
      } catch (e) {
        return {}
      }
    }
    const writeBanks = (banks) => {
      try {
        localStorage.setItem(SCENES_KEY, JSON.stringify(banks))
      } catch (e) {
        console.warn('mixer: could not save scenes', e)
      }
    }
    const currentBankId = () => sessionStorage.getItem('activePattern') || 'default'

    const persist = () => {
      const banks = readBanks()
      banks[M.bankId ?? 'default'] = M.scenes
      writeBanks(banks)
    }
    // one level of undo for scene clears, kept per bank
    const remember = (what) => {
      M.sceneUndo = { bank: M.bankId, scenes: JSON.parse(JSON.stringify(M.scenes)), what }
      M.clearedAt = performance.now()
    }

    // load the bank of the pattern that is active now (no-op if it is already loaded)
    const sync = () => {
      const id = currentBankId()
      if (id === M.bankId) return
      const first = M.bankId === null
      M.bankId = id
      M.scenes = readBanks()[id] ?? {}
      M.scene = 1
      if (!first) M.prev = null // the previous snapshot belonged to the other pattern
      if (M.scenes[1]) M.saved = fromSnap(M.scenes[1])
      else if (!first) M.saved = empty()
    }

    // banks of patterns that were deleted in the repl are removed
    const prune = () => {
      let up
      try {
        up = JSON.parse(localStorage.getItem('strudel-settingsuserPatterns') || 'null')
      } catch (e) {
        return
      }
      if (!up || typeof up !== 'object' || !Object.keys(up).length) return
      const banks = readBanks()
      let changed = false
      Object.keys(banks).forEach((id) => {
        if (id !== 'default' && id !== M.bankId && !(id in up)) {
          delete banks[id]
          changed = true
        }
      })
      if (changed) writeBanks(banks)
    }

    sync()
    prune()
    // activePattern is only updated once the evaluation has run, so read it afterwards
    evaluation.onSettled(sync)

    Object.assign(mixer, {
      save() {
        M.saved = clone(M.live)
        M.scenes[M.scene] = toSnap(M.saved)
        M.sceneUndo = null
        persist()
      },
      recallScene(n) {
        const sn = M.scenes[n]
        if (!sn) return // empty slot: nothing happens
        M.staged = null
        M.prev = clone(M.live)
        M.live = fromSnap(sn)
        M.saved = fromSnap(sn)
        M.scene = n
      },
      storeScene(n) {
        M.scene = n
        mixer.save()
      },
      clearScene(n) {
        if (!M.scenes[n]) return // empty slot: nothing to clear
        remember('scene ' + n)
        delete M.scenes[n]
        persist()
      },
      clearScenes() {
        if (!Object.keys(M.scenes).length) return
        remember('all scenes')
        M.scenes = {}
        persist()
      },
      undoClear() {
        const u = M.sceneUndo
        if (!u || u.bank !== M.bankId) return
        M.scenes = u.scenes
        M.sceneUndo = null
        persist()
      },
      prepareScene(n) {
        const sn = M.scenes[n]
        if (!sn) return
        const s = session.stage()
        s.muted = new Set(sn.muted)
        s.soloed = new Set(sn.soloed)
        s.params = { ...sn.params }
        s.scene = n
        s.save = false
        s.restore = false
      },
    })
  }

  // ---------- knobs: knob(), knobLink(), dial math, grouping, selection ----------
  function createKnobs({ M, mixer, evaluation }) {
    // dial position (0..1) <-> value, per curve
    const clamp01 = (x) => Math.min(1, Math.max(0, x))
    const posIn = ({ min, max, curve }, v) => {
      if (max === min) return 0
      if (curve === 'log') return clamp01(Math.log(v / min) / Math.log(max / min))
      return clamp01((v - min) / (max - min))
    }
    const valIn = ({ min, max, curve }, p) => (curve === 'log' ? min * Math.pow(max / min, p) : min + p * (max - min))
    const toPos = (n, v) => posIn(M.knobs[n], v)
    const fromPos = (n, p) => valIn(M.knobs[n], p)

    const def = (n) => M.knobs[n]?.def
    const live = (n) => M.live.params[n] ?? def(n)
    const saved = (n) => M.saved.params[n] ?? def(n)

    // groups are the part of the name before the first dot, matched to track keys exactly
    const trackOf = (g) => (g !== null && M.tracks.includes(g) ? g : null)
    const groupOf = (n) => {
      const i = n.indexOf('.')
      return i > 0 ? n.slice(0, i) : null
    }
    const short = (n) => {
      const i = n.indexOf('.')
      return i > 0 ? n.slice(i + 1) : n
    }
    // groups in track order, then other prefixes in order of appearance, then global
    const groups = () => {
      const by = new Map()
      Object.keys(M.knobs).forEach((n) => {
        const g = groupOf(n)
        if (!by.has(g)) by.set(g, [])
        by.get(g).push(n)
      })
      const first = [...by.keys()]
      const rank = (g) => {
        const t = trackOf(g)
        return g === null ? 1e6 : t ? M.tracks.indexOf(t) : 1000 + first.indexOf(g)
      }
      return [...first].sort((a, b) => rank(a) - rank(b)).map((g) => ({ group: g, names: by.get(g) }))
    }
    const order = () => groups().flatMap((g) => g.names)
    const selected = () => (M.knobs[M.selected] ? M.selected : (order()[0] ?? null))

    // knobs the code no longer declares are dropped once an evaluation has finished
    let seen = new Set()
    const drop = (n) => {
      delete M.knobs[n]
      for (const s of [M.live, M.saved]) delete s.params[n]
    }
    evaluation.onStart(() => {
      seen = new Set()
      M.links.length = 0
    })
    evaluation.onSettled(() =>
      Object.keys(M.knobs)
        .filter((n) => !seen.has(n))
        .forEach(drop),
    )

    globalThis.knob = (name, defaultValue, min = 0, max = defaultValue * 2 || 1, curve = 'lin') => {
      if (curve !== 'lin' && curve !== 'log') {
        console.warn('knob ' + name + ': unknown curve "' + curve + '", using linear')
        curve = 'lin'
      }
      if (curve === 'log' && (min <= 0 || max <= 0)) {
        console.warn('knob ' + name + ': log curve needs min > 0, using linear')
        curve = 'lin'
      }
      seen.add(name)
      M.knobs[name] = { def: defaultValue, min, max, curve }
      return signal(() => M.live.params[name] ?? defaultValue)
    }

    globalThis.knobLink = (leader, min, max, curve = 'lin', label) => {
      if (curve !== 'lin' && curve !== 'log') curve = 'lin'
      if (curve === 'log' && (min <= 0 || max <= 0)) {
        console.warn('knobLink ' + leader + ': log curve needs min > 0 and max > 0, using linear')
        curve = 'lin'
      }
      const spec = { min, max, curve }
      const n = M.links.filter((l) => l.leader === leader).length + 1
      M.links.push({ leader, label: label ?? leader + '.' + n, ...spec })
      return signal(() => {
        const lead = M.knobs[leader]
        if (!lead) return min
        return valIn(spec, posIn(lead, M.live.params[leader] ?? lead.def))
      })
    }

    Object.assign(mixer, {
      set(name, v) {
        M.live.params[name] = v
        if (M.staged?.params) M.staged.params[name] = v // a drag during a queued revert wins
      },
      nudge(name, d) {
        if (!M.knobs[name]) return
        const { min, max } = M.knobs[name]
        mixer.set(name, Math.min(max, Math.max(min, live(name) + d)))
      },
      nudgePos(name, dp) {
        if (!M.knobs[name]) return
        mixer.set(name, fromPos(name, clamp01(toPos(name, live(name)) + dp)))
      },
      selectKnob(dir) {
        const names = order()
        if (!names.length) return
        const i = Math.max(0, names.indexOf(selected()))
        M.selected = names[(i + dir + names.length) % names.length]
      },
    })

    return { clamp01, valIn, toPos, fromPos, def, live, saved, trackOf, short, groups, order, selected }
  }

  // ---------- fills: .fill() / .fillAdd() / .fillSet(), grid, one-shots ----------
  function createFills({ rt, M, mixer, prefs, evaluation }) {
    // shared with patterns evaluated earlier, so their fill filters keep seeing the live key state
    const KS = (globalThis.__mixerFillKeys ??= { held: false, at: 0, shots: new Map() })
    KS.held = false // a re-install cancels a fill that was being held
    const TAP_MS = 200 // shorter than this = a tap (one-shot), longer = a hold
    const SHOT_TTL_MS = 8000 // an unused one-shot expires, e.g. when playback is stopped
    const FILL_HISTORY = 64

    const fillSeen = (globalThis.__mixerFillSeen ??= new Set()) // tracks that declare a fill
    const fillState = (globalThis.__mixerFillState ??= new Map()) // track -> slot decisions
    let pending = false // .fill() was called since the last .p()

    const wantsFill = () => KS.held && performance.now() - KS.at >= TAP_MS
    const fireShot = () => {
      const t = performance.now()
      M.tracks.forEach((k) => fillSeen.has(k) && KS.shots.set(k, { n: M.shotLen, t }))
    }
    // the keyboard reports the fill key: a tap fires a one-shot, a hold fills until release
    const press = () => {
      KS.held = true
      KS.at = performance.now()
    }
    const release = () => {
      if (KS.held && performance.now() - KS.at < TAP_MS) fireShot()
      KS.held = false
    }
    const cancel = () => {
      KS.held = false
    }

    // The fill state is decided once per slot, the first time the scheduler queries it,
    // so a fill always starts and ends on a slot boundary.
    const fillOn = (key, time) => {
      const steps = M.fillQuant === 'step' ? M.fillSteps : 1
      const slot = Math.floor(time.valueOf() * steps + 1e-9)
      const now = performance.now()
      let st = fillState.get(key)
      if (!st || now - st.t > 1000) fillState.set(key, (st = { last: null, hist: new Map(), t: now })) // stopped: start over
      st.t = now
      const known = st.hist.get(slot)
      if (known !== undefined) return known
      let want = wantsFill()
      if (st.last !== null && slot < st.last) return want // older than the history we keep
      const shot = KS.shots.get(key) // a one-shot starts at the first slot not yet decided
      if (shot) {
        if (now - shot.t < SHOT_TTL_MS) {
          want = true
          if (--shot.n <= 0) KS.shots.delete(key)
        } else KS.shots.delete(key)
      }
      if (st.last !== null) {
        // slots skipped since the last query keep the old state, so an out-of-order hap can't jump the gun
        const prev = st.hist.get(st.last)
        for (let s = st.last + 1; s < slot && s < st.last + FILL_HISTORY; s++) st.hist.set(s, prev)
      }
      st.hist.set(slot, want)
      st.last = slot
      st.hist.forEach((_, s) => {
        if (s < slot - FILL_HISTORY) st.hist.delete(s)
      })
      return want
    }

    // events carry a hidden marker so the track's gate can keep or drop them
    const asPattern = (x) => (x && typeof x.queryArc === 'function' ? x : typeof reify === 'function' ? reify(x) : x)
    const mark = (pat, m) => asPattern(pat).withValue((v) => (v && typeof v === 'object' ? { ...v, _fill: m } : v))
    const strip = (v) => {
      if (v && typeof v === 'object' && ('_fill' in v || '_fillSet' in v)) {
        const { _fill, _fillSet, ...rest } = v
        return rest
      }
      return v
    }
    const pass = (key, h) => {
      const m = h.value?._fill
      if (!m) return true
      fillSeen.add(key)
      const on = fillOn(key, h.whole?.begin ?? h.part.begin)
      return m === 'alt' ? on : !on
    }
    // while the fill is on for this slot, the locked values replace the event's own
    const locks = (key, h) => {
      const l = h.value?._fillSet
      if (!l || typeof l !== 'object') return h
      if (!fillOn(key, h.whole?.begin ?? h.part.begin)) return h
      return h.withValue((v) => ({ ...v, ...l }))
    }

    const defineMethod = (name, fn) => {
      const prev = Object.getOwnPropertyDescriptor(Pattern.prototype, name)
      Pattern.prototype[name] = fn
      rt.onCleanup(() => (prev ? Object.defineProperty(Pattern.prototype, name, prev) : delete Pattern.prototype[name]))
    }
    defineMethod('fill', function (alt) {
      pending = true
      return stack(mark(this, 'main'), mark(alt, 'alt'))
    })
    defineMethod('fillAdd', function (extra) {
      pending = true
      return stack(this, mark(extra, 'alt'))
    })
    defineMethod('fillSet', function (l) {
      pending = true // the track declares a fill, so the badge and one-shots work
      return this.set(asPattern(l).withValue((v) => ({ _fillSet: v })))
    })

    const label = (k) => {
      if (!fillSeen.has(k)) return '&nbsp;'
      const st = fillState.get(k)
      const on = !!st && st.last !== null && performance.now() - st.t < 1000 && !!st.hist.get(st.last)
      const want = wantsFill() || KS.shots.has(k)
      if (want && on) return '<b style="outline:1px solid var(--mx-fg);padding:0 3px;border-radius:2px">FILL</b>'
      if (want) return '<span style="color:#e0b030">… fill</span>'
      if (on) return '<span style="color:#e0b030">FILL …</span>'
      return '<span style="opacity:.6">fill</span>'
    }

    evaluation.onStart(() => {
      fillSeen.clear() // rebuilt by the declare() calls of this evaluation
      pending = false
    })
    evaluation.onSettled(() => {
      if (!M.tracks.length) return // evaluation threw or declared nothing: don't forget everything
      fillState.forEach((_, k) => !M.tracks.includes(k) && fillState.delete(k))
    })

    Object.assign(mixer, {
      setFillQuant(mode, steps) {
        M.fillQuant = mode === 'step' ? 'step' : 'cycle'
        if (steps > 0) M.fillSteps = steps
        prefs.save()
      },
      setShotLen(n) {
        if (n > 0) M.shotLen = n
        prefs.save()
      },
      cycleFillGrid() {
        const grids = [
          ['cycle', 1],
          ['step', 4],
          ['step', 16],
        ]
        const i = grids.findIndex(([q, n]) => q === M.fillQuant && (q === 'cycle' || n === M.fillSteps))
        const [q, n] = grids[(i + 1) % grids.length] // an unlisted grid such as 1/8 starts again at cycle
        M.fillQuant = q
        if (q === 'step') M.fillSteps = n
        prefs.save()
      },
    })

    return {
      press,
      release,
      cancel,
      label,
      pass,
      locks,
      strip,
      fillSeen,
      // called by the track hook as each track registers
      declare(key) {
        fillSeen.delete(key)
        if (pending) {
          fillSeen.add(key) // the badge shows from evaluation on, no query needed
          pending = false
        }
      },
    }
  }

  // ---------- audio: per-track orbits, and gates on each orbit's dry and send inputs ----------
  function createAudio({ rt, M, mutes, evaluation }) {
    const { isMuted } = mutes
    const RAMP = 0.005 // seconds, time constant for mute fades
    const SOLO_RAMP = 0.03 // softer fade while a solo is active
    const orbitsOf = (globalThis.__mixerOrbitsOf ??= new Map()) // track key -> orbits its events use
    const users = (globalThis.__mixerUsers ??= new Map()) // orbit -> track keys seen on it
    // destination node -> { orbit, dry, gate, g }. 'dry' = summingNode, sends = reverb/delay inputs.
    const gates = (globalThis.__mixerGates ??= new Map()) // survives re-evaluation, so gates never pile up
    const nativeConnect = (globalThis.__nativeConnect ??= AudioNode.prototype.connect)

    // lowest free number first, so the pool stays compact
    const orbitFor = (key) => (M.orbitOf[key] ??= M.freeOrbits.length ? M.freeOrbits.shift() : M.nextOrbit++)

    const forget = (key) => {
      orbitsOf.get(key)?.forEach((o) => users.get(o)?.delete(key))
      orbitsOf.delete(key)
    }
    const releaseOrbit = (key) => {
      const o = M.orbitOf[key]
      if (o === undefined) return
      forget(key) // drop it from orbitsOf/users first
      if (users.get(o)?.size) return // something else still uses it, so keep the mapping
      delete M.orbitOf[key]
      M.freeOrbits.push(o)
      M.freeOrbits.sort((a, b) => a - b)
    }
    const note = (key, o) => {
      if (!orbitsOf.has(key)) orbitsOf.set(key, new Set())
      orbitsOf.get(key).add(o)
      if (!users.has(o)) users.set(o, new Set())
      users.get(o).add(key)
    }

    // auto-assign an orbit unless the pattern set one; record which orbits each track uses
    const tag = (pat, key) =>
      pat.withValue((v) => {
        if (!v || typeof v !== 'object') return v
        const o = v.orbit ?? orbitFor(key)
        note(key, o)
        return v.orbit === undefined ? { ...v, orbit: o } : v
      })

    const refreshGates = () => {
      const ctrl = globalThis.getSuperdoughAudioController?.()
      if (!ctrl) return
      for (const [o, n] of Object.entries(ctrl.nodes)) {
        for (const [node, dry] of [
          [n.summingNode, true],
          [n.reverbNode, false],
          [n.delayNode, false],
        ]) {
          if (node && !gates.has(node)) {
            const g = node.context.createGain()
            nativeConnect.call(g, node)
            gates.set(node, { orbit: +o, dry, gate: g, g: 1 })
          }
        }
      }
    }

    // true once an orbit's dry gate exists, so its gain alone can silence the track
    const dryReady = (o) => [...gates.values()].some((e) => e.orbit === o && e.dry && e.gate)
    // true once every orbit this track uses has its gates in place
    const covered = (key) => {
      const os = orbitsOf.get(key)
      return !!os && os.size > 0 && [...os].every(dryReady)
    }

    // reroute note -> orbit node connections through our own gain
    AudioNode.prototype.connect = function (dest, ...rest) {
      const e = gates.get(dest)
      if (!e) return nativeConnect.call(this, dest, ...rest)
      nativeConnect.call(this, e.gate, ...rest)
      return dest
    }

    const syncOrbits = () => {
      refreshGates()
      const ctrl = globalThis.getSuperdoughAudioController?.()
      const s = M.live
      const tc = s.soloed.size > 0 ? SOLO_RAMP : RAMP
      gates.forEach((e, node) => {
        const live = ctrl?.nodes?.[e.orbit]
        if (!live || (live.summingNode !== node && live.reverbNode !== node && live.delayNode !== node)) {
          return gates.delete(node) // orbit was rebuilt
        }
        if (!e.gate) return
        // an orbit is silent only when every track on it is muted
        const keys = users.get(e.orbit)
        // no known track (deleted, or re-evaluated and not queried yet): notes may still be ringing,
        // so the gate stays as it is until a track uses the orbit again
        if (!keys?.size) return
        const silent = [...keys].every((k) => isMuted(k, s))
        const g = silent ? 0 : 1
        if (e.g !== g) {
          e.gate.gain.setTargetAtTime(g, ctrl.audioContext.currentTime, tc)
          e.g = g
        }
      })
    }
    const timer = setInterval(syncOrbits, 15)
    mutes.onChange(syncOrbits) // a momentary hold applies at once, not on the next tick
    rt.onCleanup(() => {
      clearInterval(timer)
      AudioNode.prototype.connect = nativeConnect
      if (!rt.reinstalling) {
        // a real teardown: leave nothing muted, and forget the gate nodes
        gates.forEach((e) => e.gate?.gain.setValueAtTime(1, e.gate.context.currentTime))
        gates.clear()
      }
    })

    // drop orbit bookkeeping for tracks that no longer exist
    evaluation.onSettled(() => {
      if (!M.tracks.length) return // evaluation threw or declared nothing: don't free everything
      ;[...orbitsOf.keys()].filter((k) => !M.tracks.includes(k)).forEach(forget)
      Object.keys(M.orbitOf)
        .filter((k) => !M.tracks.includes(k))
        .forEach(releaseOrbit)
    })

    return { gates, nativeConnect, tag, covered, forget }
  }

  // ---------- live input: s("liveinput") plays the microphone / line input as a sound ----------
  function createLiveInput({ rt, mixer, audio }) {
    const FADE = 0.005 // seconds: attack, release, and the cut when a new note takes over
    // the stream outlives a prebake re-evaluation, so re-running it doesn't re-open the microphone
    const L = (globalThis.__mixerLive ??= { stream: null, source: null, gain: null })
    let starting = null
    let last = null // the most recent voice, so a new note can take over from it (mono)

    const ctxOf = () => globalThis.getSuperdoughAudioController?.()?.audioContext
    const running = () => !!L.stream?.active && L.gain?.context === ctxOf()

    // a voice is one note: a gain node between the shared input and superdough's chain
    const fade = (voice, when) => {
      if (voice.done) return
      const ctx = voice.tap.context
      const end = Math.max(ctx.currentTime, Math.min(voice.end, when)) // a voice only ever ends earlier
      voice.end = end
      voice.tap.gain.cancelScheduledValues(end)
      voice.tap.gain.setTargetAtTime(0, end, FADE)
      clearTimeout(voice.timer)
      voice.timer = setTimeout(
        () => {
          // the fade has finished: free everything, on both sides of the tap
          voice.done = true
          try {
            L.gain?.disconnect(voice.tap)
          } catch (_) {}
          try {
            voice.tap.disconnect()
          } catch (_) {}
          voice.onended?.()
        },
        (end - ctx.currentTime) * 1000 + 100,
      )
    }

    // called by superdough for every event: (audio time the note starts, event value, onended callback)
    const trigger = (time, _value, onended) => {
      const gain = L.gain
      if (!gain) return // input not running: the note is silent
      const ctx = gain.context
      const tap = ctx.createGain()
      tap.gain.value = 0
      tap.gain.setValueAtTime(0, time)
      tap.gain.linearRampToValueAtTime(1, time + FADE) // opens exactly when the note starts, without a click
      audio.nativeConnect.call(gain, tap)
      const voice = { tap, end: Infinity, done: false, timer: 0, onended }
      if (last && !last.done) fade(last, time) // mono: this note takes over from the previous one
      last = voice
      return {
        node: tap,
        nodes: { liveInput: tap },
        stop: (when) => fade(voice, when ?? ctx.currentTime),
      }
    }

    const release = () => {
      try {
        L.source?.disconnect()
      } catch (_) {}
      try {
        L.gain?.disconnect()
      } catch (_) {}
      L.stream?.getTracks().forEach((t) => t.stop())
      L.stream = L.source = L.gain = null
      last = null
    }

    // deviceId is optional, see mixer.liveInput.devices()
    const start = (deviceId) => {
      if (starting) return starting
      if (running() && !deviceId) return Promise.resolve()
      starting = (async () => {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia is unavailable')
        const ctx = ctxOf()
        if (!ctx) throw new Error('the superdough audio controller is not ready')
        release() // a new device, or a new audio context
        if (ctx.state === 'suspended') await ctx.resume()
        L.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          },
          video: false,
        })
        L.source = ctx.createMediaStreamSource(L.stream)
        L.gain = ctx.createGain()
        audio.nativeConnect.call(L.source, L.gain)
      })()
        .catch((err) => {
          release()
          throw err
        })
        .finally(() => {
          starting = null
        })
      return starting
    }

    if (typeof globalThis.registerSound === 'function') {
      globalThis.registerSound('liveinput', trigger, { type: 'synth', prebake: true })
    } else {
      console.warn('live input: registerSound is unavailable')
    }

    mixer.liveInput = {
      start,
      stop: release,
      toggle: () => (running() ? release() : start().catch((err) => console.warn('live input:', err))),
      status: () => ({ running: running(), starting: !!starting }),
      devices: async () =>
        (await navigator.mediaDevices.enumerateDevices())
          .filter((d) => d.kind === 'audioinput')
          .map((d) => ({ id: d.deviceId, label: d.label })),
    }

    // a real teardown closes the microphone, a re-install keeps it open
    rt.onCleanup(() => {
      if (!rt.reinstalling) release()
    })

    // never prompt for the microphone on page load: start by itself only if permission was granted before
    navigator.permissions
      ?.query({ name: 'microphone' })
      .then((p) => p.state === 'granted' && start())
      .catch(() => {})
  }

  // ---------- tracks: every $: / name: block becomes a gated track ----------
  function createTracks({ M, mixer, mutes, audio, fills, evaluation }) {
    const { isMuted, flip } = mutes
    const DUCK_KEYS = ['duckorbit', 'duckattack', 'duckdepth']
    let anon = 0
    evaluation.onStart(() => {
      anon = 0
      M.tracks.length = 0
    })

    Object.defineProperty(mixer, 'tracks', { get: () => M.tracks, enumerable: true, configurable: true })

    // a track's pattern, in order: fills, orbit tag, then mute handling
    const gate = (pat, key) =>
      audio
        .tag(
          pat
            .filterHaps((h) => fills.pass(key, h))
            .withHap((h) => fills.locks(key, h))
            .withValue(fills.strip),
          key,
        )
        .withHap((h) => {
          const v = h.value
          if (!v || typeof v !== 'object') return h
          if (!isMuted(key, M.live)) return h
          const rest = { ...v }
          // a muted ducker keeps playing but stops ducking
          if (v.duckorbit !== undefined) DUCK_KEYS.forEach((d) => delete rest[d])
          // no gates yet: let the event through silently so the orbit gets created
          if (!audio.covered(key)) rest.gain = 0
          return h.withValue(() => rest)
        })

    // '_name' / 'name_' -> muted, 'S$' -> solo ('S' only counts when followed by $,
    // so a track called Snare: isn't mistaken for a solo)
    const parseId = (id) => {
      if (typeof id !== 'string') return { name: id, mark: null }
      if (id.startsWith('_')) return { name: id.slice(1), mark: 'mute' }
      if (id.endsWith('_')) return { name: id.slice(0, -1), mark: 'mute' }
      if (id.startsWith('S$')) return { name: id.slice(1), mark: 'solo' }
      return { name: id, mark: null }
    }

    // the code's marker only takes effect when it changes (or first appears),
    // so alt toggles aren't overwritten on every re-evaluation
    const applyMark = (key, mark) => {
      if ((M.marks[key] ?? null) === mark) return
      M.marks[key] = mark
      for (const s of [M.live, M.saved]) {
        flip(s.muted, key, mark === 'mute')
        flip(s.soloed, key, mark === 'solo')
      }
    }

    const wrap = (orig) =>
      function (id) {
        const { name, mark } = parseId(id)
        const anonymous = name === undefined || name === '' || name === '$'
        const key = anonymous ? '$' + anon++ : String(name)
        audio.forget(key) // rebuilt as its events are queried
        fills.declare(key)
        if (!M.tracks.includes(key)) M.tracks.push(key)
        applyMark(key, mark)
        return orig.call(gate(this, key), anonymous ? '$' : name) // stripped id, so the repl doesn't silence it
      }

    evaluation.hookP(wrap)
  }

  // ---------- keyboard ----------
  // Every shortcut is declared in ARMS, KEYS or DIGIT below. The handlers only know about
  // modifiers and those tables, and the mode-line hint and the help panel are generated from
  // them too. A binding can provide: label, doc, run / digit / keys, and the optional hooks
  // down, up, reset, stray, hint, queued and toast.
  function createKeyboard({ rt, M, mixer, mutes, session, knobs, fills }) {
    const { resolve, flip } = mutes
    const { prepared, stage } = session
    const { order: knobOrder, selected: selectedKnob, saved: savedVal } = knobs
    const down = new Set() // arm keys currently held with alt
    let held = 0 // consecutive auto-repeats of a nudge key, used for acceleration
    let shiftNow = false // follows the shift key, so hints can show recall vs store live
    let clearArm = false // alt+q, Delete: the next digit clears that scene

    // prepared mode queues a change until alt is released, the other modes apply it now
    const act = (now, queued) => (prepared() ? queued() : now())
    const chord = (b) => 'alt+' + b.label.toLowerCase()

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
    const digitDefault = (n, e) => {
      if (M.mode === 'momentary') {
        const k = resolve(n)
        return k && mutes.hold(e.code, [k], e.shiftKey ? 'solo' : undefined)
      }
      const kind = e.shiftKey ? 'soloed' : 'muted'
      const target = prepared() ? stage() : M.live
      if (n === 0) return target[kind].clear()
      const k = resolve(n)
      if (k) flip(target[kind], k)
    }
    const DIGIT = {
      label: '1-9',
      doc: 'mute a track · +Shift solo · 0 clears · momentary mode: hold the key',
      run: digitDefault,
    }

    // Hold-to-arm keys. Order is priority: the first armed key with a `digit` handler gets
    // the digits, and the first armed key supplies the mode-line hint.
    const ARMS = [
      {
        code: 'KeyQ',
        label: 'Q',
        doc: 'scenes: +1-9 recall · +Shift store · +Delete clear (twice = all)',
        hint: () =>
          clearArm
            ? '<b>CLEAR</b> press 1-9 · delete again: ALL scenes'
            : '<b>' + (shiftNow ? 'STORE' : 'RECALL') + '</b> press 1-9',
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
    const MODE_KEYS = { KeyI: 'immediate', KeyP: 'prepared', KeyM: 'momentary' }
    const KEYS = {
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
        run: () => act(mixer.save, mixer.prepareSave),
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
          const t = prepared() ? stage() : M.live
          t.soloed.clear()
          M.tracks.forEach((k) => t.muted.add(k))
        },
      },
      KeyL: {
        label: 'L',
        doc: 'toggle live input (the microphone, as s("liveinput"))',
        run: () => mixer.liveInput.toggle(),
      },
      KeyH: { label: 'H', doc: 'hide / show the overlay', run: () => mixer.toggleOverlay() },
    }
    const modeKey = {
      label: 'I P M',
      doc: 'immediate / prepared / momentary mode',
      run: (e) => mixer.setMode(MODE_KEYS[e.code]),
    }
    Object.keys(MODE_KEYS).forEach((c) => (KEYS[c] = modeKey))
    const bracketKey = {
      label: '[ ]',
      doc: 'previous / next knob',
      run: (e) => mixer.selectKnob(e.code === 'BracketRight' ? 1 : -1),
    }
    KEYS.BracketLeft = KEYS.BracketRight = bracketKey
    const nudgeKey = {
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
    const BINDINGS = [...ARMS, ...new Set(Object.values(KEYS))]
    const armedKeys = () => ARMS.filter((a) => down.has(a.code))

    // find what a keydown should do: { fn, repeat, owner } or undefined
    const resolveKey = (e) => {
      const digit = /^Digit(\d)$/.exec(e.code)
      const arms = armedKeys()
      if (digit) {
        const n = +digit[1]
        const owner = arms.find((a) => a.digit)
        return { owner, fn: () => (owner ? owner.digit(n, e) : DIGIT.run(n, e)) }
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
    const ON_KEYUP = [(e) => mutes.release(e.code)]
    const ON_ALT_UP = [mutes.releaseAll, () => mixer.commit()]
    const ON_BLUR = [mutes.releaseAll, () => (M.staged = null)]
    const MODIFIERS = new Set(['Alt', 'Shift', 'Control', 'Meta'])

    const onKeyDown = (e) => {
      shiftNow = e.shiftKey // also runs for the shift key itself
      if (!e.altKey) {
        down.clear() // alt is not held, so nothing can be armed
        ARMS.forEach((a) => a.reset?.())
        return
      }
      const hit = resolveKey(e)
      if (!MODIFIERS.has(e.key)) armedKeys().forEach((a) => a !== hit?.owner && a.stray?.(e))
      if (!hit) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat || hit.repeat) hit.fn()
    }
    const onKeyUp = (e) => {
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
    const guard = (fn) => (e) => {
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
      if (M.staged) {
        const parts = BINDINGS.map((b) => b.queued?.()).filter(Boolean)
        return '<b>RELEASE to apply</b>' + parts.map((p) => ' · ' + p).join('')
      }
      for (const b of BINDINGS) {
        const t = b.toast?.()
        if (t) return t
      }
      return armedKeys()[0]?.hint() ?? ''
    }

    return { BINDINGS, DIGIT, hint, helpShown: () => down.has('Slash') }
  }

  // ---------- ui: helpers and styling shared by the overlay components ----------
  // A component is a factory returning { el, render }: it owns its element, and render() brings
  // that element up to date with the mixer state. Components never touch each other's DOM.
  function createUi() {
    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESC[c])
    const box = (css) => {
      const n = document.createElement('div')
      n.style.cssText = css
      return n
    }
    // both only touch the DOM when the content changed
    const setText = (el, text) => {
      if (el.textContent !== text) el.textContent = text
    }
    const htmlSetter = (el) => {
      let last = ''
      return (html) => {
        if (html === last) return
        el.innerHTML = html
        last = html
      }
    }
    // the elements marked data-r='name' inside el, by name
    const refs = (el) => Object.fromEntries([...el.querySelectorAll('[data-r]')].map((n) => [n.dataset.r, n]))

    const mix = (hue, pct) => 'color-mix(in srgb, ' + hue + ' ' + pct + '%, var(--mx-bg))'
    const CHANGED = '#e0b030' // amber: differs from the active scene
    const STATUS = {
      on: { bg: mix('#2ecc71', 45), fg: 'var(--mx-fg)' },
      mute: { bg: mix('#e74c3c', 45), fg: 'var(--mx-fg)' },
      solo: { bg: mix('#f1c40f', 70), fg: 'var(--mx-bg)' }, // dark text on the bright yellow
      off: { bg: mix('var(--mx-fg)', 12), fg: 'var(--mx-dim)' },
    }

    return { esc, box, setText, htmlSetter, refs, mix, CHANGED, STATUS }
  }

  // ---------- ui: theme sync, copies the editor's theme into --mx-* variables on el ----------
  function createThemeSync(el) {
    const readTheme = () => {
      const root = getComputedStyle(document.documentElement)
      const ed = document.querySelector('.cm-editor')
      const edStyle = ed && getComputedStyle(ed)
      const opaque = (c) => c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)'
      const pick = (v, fallback) => root.getPropertyValue(v).trim() || fallback
      return {
        bg: pick('--background', opaque(edStyle?.backgroundColor) ? edStyle.backgroundColor : '#222'),
        fg: pick('--foreground', edStyle?.color || '#ddd'),
        dim: pick('--gutterForeground', '#888'),
        accent: pick('--selection', '#555'),
        font: getComputedStyle(document.querySelector('.cm-content') || ed || document.body).fontFamily || 'monospace',
      }
    }
    let last = ''
    return () => {
      const t = readTheme()
      const sig = Object.values(t).join('|')
      if (sig === last) return
      last = sig
      for (const k in t) el.style.setProperty('--mx-' + k, t[k])
    }
  }

  // ---------- ui: track grid ----------
  function createTrackGrid({ ui, M, mutes, fills }) {
    const { esc, mix, STATUS, CHANGED } = ui
    const COLS = 9
    const CELL = 'box-sizing:border-box;border-radius:4px;'
    const CLIP = 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis;'
    const el = ui.box('')
    const setHtml = ui.htmlSetter(el)

    // the digit that addresses a track: 1-9, then T1-T9
    const trackLabel = (i) => (i < 9 ? String(i + 1) : i < 18 ? 'T' + (i - 8) : '·')

    const trackCell = (k, i) => {
      const target = M.staged ?? M.live
      const heard = mutes.status(k, M.live)
      const queued = mutes.status(k, target)
      const pending = heard !== queued
      const dirty = target.muted.has(k) !== M.saved.muted.has(k) || target.soloed.has(k) !== M.saved.soloed.has(k)
      const line2 = pending ? esc(heard) + ' → ' + esc(queued) : fills.fillSeen.has(k) ? fills.label(k) : '&nbsp;'
      const css =
        CELL +
        'padding:4px;text-align:center;overflow:hidden;' +
        'background:' +
        STATUS[heard].bg +
        ';color:' +
        STATUS[heard].fg +
        ';' +
        'outline:' +
        (pending ? '2px dashed var(--mx-fg)' : '2px solid transparent') +
        ';'
      return (
        '<div style="' +
        css +
        '">' +
        '<div style="' +
        CLIP +
        'font-weight:bold">' +
        trackLabel(i) +
        ' ' +
        esc(k) +
        (dirty ? ' <span style="color:' + CHANGED + '">•</span>' : '') +
        '</div>' +
        '<div style="' +
        CLIP +
        'font-size:10px">' +
        line2 +
        '</div>' +
        '</div>'
      )
    }
    // a slot without a track, showing the number the next track there would get
    const emptyCell = (i) =>
      '<div style="' +
      CELL +
      'padding:3px;text-align:center;font-weight:bold;color:var(--mx-dim);' + // 3px + border = a track's 4px
      'background:' +
      mix('var(--mx-fg)', 8) +
      ';border:1px solid ' +
      mix('var(--mx-fg)', 22) +
      '">' +
      trackLabel(i) +
      '</div>'

    const render = () => {
      const n = M.tracks.length
      const cols = Math.max(1, Math.min(COLS, n))
      const empty = (cols - (n % cols)) % cols // completes the last row, always 0 while there is only one
      setHtml(
        '<div style="display:grid;grid-template-columns:repeat(' +
          cols +
          ',72px);gap:6px">' +
          M.tracks.map(trackCell).join('') +
          Array.from({ length: empty }, (_, j) => emptyCell(n + j)).join('') +
          '</div>',
      )
    }
    return { el, render, trackLabel }
  }

  // ---------- ui: scene slots, filled = solid, active = solid outline, queued recall = dashed outline ----------
  function createSceneSlots({ ui, M }) {
    const el = ui.box('display:flex;gap:4px;justify-content:flex-end;align-items:center;color:var(--mx-dim);')
    const setHtml = ui.htmlSetter(el)

    const slot = (i) => {
      const filled = !!M.scenes[i]
      const outline =
        M.staged?.scene === i
          ? '2px dashed var(--mx-fg)'
          : i === M.scene
            ? '2px solid var(--mx-fg)'
            : '2px solid transparent'
      const css =
        'width:18px;padding:2px 0;border-radius:3px;text-align:center;' +
        'background:' +
        (filled ? ui.mix('var(--mx-fg)', 30) : 'transparent') +
        ';' +
        'color:' +
        (filled ? 'var(--mx-fg)' : 'var(--mx-dim)') +
        ';' +
        'outline:' +
        outline +
        ';'
      return '<span style="' + css + '">' + i + '</span>'
    }

    const render = () => {
      const used = Object.keys(M.scenes).map(Number)
      const n = Math.min(9, Math.max(4, M.scene, ...used))
      setHtml('scene ' + Array.from({ length: n }, (_, i) => slot(i + 1)).join(''))
    }
    return { el, render }
  }

  // ---------- ui: mode line, one fixed-height row like vim's ----------
  function createModeLine({ ui, M, mixer, fills, keyboard }) {
    const el = ui.box(
      'display:flex;justify-content:flex-end;align-items:center;gap:12px;' +
        'height:22px;white-space:nowrap;color:var(--mx-dim);',
    )
    const setHtml = ui.htmlSetter(el)

    const render = () => {
      const fill = M.tracks.some((k) => fills.fillSeen.has(k))
        ? 'fill ' + (M.fillQuant === 'step' ? '1/' + M.fillSteps : 'cycle')
        : ''
      const hint = keyboard.hint()
      setHtml(
        (hint ? '<span style="color:var(--mx-fg)">' + hint + '</span>' : '') +
          '<span style="display:flex;gap:10px;align-items:center;flex:none">' +
          '<span style="width:5ch;color:#e74c3c">' +
          (mixer.liveInput?.status().running ? '● mic' : '') +
          '</span>' +
          '<span style="width:2ch;text-align:center" title="Alt+Shift+R restores">' +
          (M.prev ? '⟲' : '') +
          '</span>' +
          '<span style="min-width:10ch;text-align:right">' +
          fill +
          '</span>' +
          '<span style="min-width:16ch;text-align:right;' +
          (M.mode === 'immediate' ? '' : 'color:var(--mx-fg);font-weight:500') +
          '">-- ' +
          M.mode.toUpperCase() +
          ' --</span>' +
          '</span>',
      )
    }
    return { el, render }
  }

  // ---------- ui: help panel, generated from the keymap ----------
  function createHelpPanel({ ui, keyboard }) {
    const { esc, mix } = ui
    const el = ui.box(
      'display:none;grid-template-columns:auto 1fr;gap:3px 14px;text-align:left;padding:8px 12px;' +
        'border-radius:8px;color:var(--mx-fg);' +
        'background:' +
        mix('var(--mx-fg)', 12) +
        ';border:1px solid ' +
        mix('var(--mx-fg)', 22) +
        ';',
    )
    el.innerHTML =
      '<div style="grid-column:1/3;color:var(--mx-dim)">every shortcut is alt + …</div>' +
      [keyboard.DIGIT, ...keyboard.BINDINGS]
        .map((b) => '<b style="font-weight:500">' + esc(b.label) + '</b><span>' + esc(b.doc) + '</span>')
        .join('')

    let shown = false
    const render = () => {
      const on = keyboard.helpShown()
      if (on === shown) return
      shown = on
      el.style.display = on ? 'grid' : 'none'
    }
    return { el, render }
  }

  // ---------- ui: dials, one per knob or knobLink ----------
  // Built once and updated in place, so a drag survives redraws.
  function createDials({ ui, M, mixer, knobs }) {
    const { short, def, live, saved, toPos, fromPos, valIn, clamp01 } = knobs
    const { box, refs, setText, esc, mix, CHANGED } = ui
    const CELL = 'display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 2px;width:58px;'
    const LABEL = 'font-size:10px;max-width:58px;overflow:hidden;text-overflow:ellipsis;'
    const DIAL = 'position:relative;width:36px;height:36px;border-radius:50%;box-sizing:border-box;'
    const NEEDLE =
      'position:absolute;left:calc(50% - 1px);top:3px;width:2px;height:15px;' +
      'transform-origin:1px 15px;border-radius:1px;'
    const fmt = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 100) / 100))
    const point = (needle, pos) => {
      needle.style.transform = 'rotate(' + (pos * 2 - 1) * 135 + 'deg)'
    }

    const makeDraggable = (dial, name) => {
      let drag = null
      const end = () => {
        drag = null
      }
      dial.addEventListener('pointerdown', (e) => {
        dial.setPointerCapture(e.pointerId)
        M.selected = name
        drag = { y: e.clientY, p: toPos(name, live(name)) }
      })
      dial.addEventListener('pointermove', (e) => {
        if (!drag || !M.knobs[name]) return
        const sens = e.shiftKey ? 1500 : 150 // px for the full travel; hold shift for fine
        mixer.set(name, fromPos(name, clamp01(drag.p + (drag.y - e.clientY) / sens)))
      })
      dial.addEventListener('pointerup', end)
      dial.addEventListener('pointercancel', end)
      dial.addEventListener('dblclick', () => mixer.set(name, saved(name))) // snap back to saved
    }

    // render({ index, selected }): index is the knob's place in display order
    const knob = (name) => {
      const el = box(CELL + 'color:var(--mx-fg);border-radius:4px;')
      el.innerHTML =
        '<div data-r="label" style="' +
        LABEL +
        'color:var(--mx-dim)">' +
        esc(name) +
        '</div>' +
        '<div data-r="dial" style="' +
        DIAL +
        'background:' +
        mix('var(--mx-fg)', 8) +
        ';' +
        'border:2px solid var(--mx-dim);cursor:ns-resize;touch-action:none">' +
        '<div data-r="ghost" style="' +
        NEEDLE +
        'background:var(--mx-dim);opacity:0"></div>' +
        '<div data-r="needle" style="' +
        NEEDLE +
        'background:var(--mx-fg)"></div>' +
        '</div>' +
        '<div data-r="val" style="font-weight:bold"></div>' +
        '<div data-r="was" style="font-size:10px;color:' +
        CHANGED +
        ';height:12px;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis"></div>'
      const r = refs(el)
      makeDraggable(r.dial, name)

      const render = ({ index, selected }) => {
        const now = live(name)
        const was = saved(name)
        const target = M.staged?.params ? (M.staged.params[name] ?? def(name)) : now
        const pending = target !== now
        const dirty = now !== was
        el.style.outline = selected ? '1px solid var(--mx-fg)' : '1px solid transparent'
        point(r.needle, toPos(name, now))
        point(r.ghost, toPos(name, pending ? target : was))
        r.ghost.style.opacity = dirty || pending ? '0.9' : '0'
        r.dial.style.borderColor = dirty || pending ? CHANGED : 'var(--mx-dim)'
        r.dial.style.borderStyle = pending ? 'dashed' : 'solid'
        setText(r.label, (index < 9 ? index + 1 + ' ' : '') + short(name))
        setText(r.val, fmt(now))
        setText(r.was, pending ? '→ ' + fmt(target) : dirty ? 'was ' + fmt(was) : '')
      }
      return { el, render }
    }

    // render({ link }): the knobLink declaration this dial shows
    const follower = () => {
      const el = box(CELL + 'color:var(--mx-dim);opacity:.55;pointer-events:none;') // looks and acts disabled
      el.innerHTML =
        '<div data-r="label" style="' +
        LABEL +
        'white-space:nowrap"></div>' +
        '<div style="' +
        DIAL +
        'border:2px dashed var(--mx-dim)">' +
        '<div data-r="needle" style="' +
        NEEDLE +
        'background:var(--mx-dim)"></div>' +
        '</div>' +
        '<div data-r="val" style="font-weight:bold"></div>' +
        '<div style="height:12px"></div>' // matches the 'was' line so rows stay aligned
      const r = refs(el)

      const render = ({ link }) => {
        const hasLeader = !!M.knobs[link.leader]
        const pos = hasLeader ? toPos(link.leader, live(link.leader)) : 0
        point(r.needle, pos)
        setText(r.label, '↳ ' + link.label)
        setText(r.val, hasLeader ? fmt(valIn(link, pos)) : '?') // '?' = leader knob doesn't exist
      }
      return { el, render }
    }

    return { knob, follower }
  }

  // ---------- ui: knob group, a titled frame that takes the state of its track ----------
  function createKnobGroup({ ui, M, mutes, knobs, trackLabel, group }) {
    const { box, mix, setText, STATUS } = ui
    const el = box(
      'background:' +
        mix('var(--mx-fg)', 12) +
        ';border:1px solid ' +
        mix('var(--mx-fg)', 22) +
        ';border-radius:8px;padding:4px 4px 6px;',
    )
    const head = box(
      'font-size:11px;font-weight:bold;text-align:center;padding:2px 6px;border-radius:4px;' +
        'margin-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
    )
    const inner = box('display:flex;gap:2px;')
    el.append(head, inner)

    const render = () => {
      const track = knobs.trackOf(group)
      const st = track ? mutes.status(track, M.live) : null
      setText(head, group === null ? 'global' : track ? trackLabel(M.tracks.indexOf(track)) + ' ' + group : group)
      head.style.background = st ? STATUS[st].bg : 'transparent'
      head.style.color = st ? STATUS[st].fg : 'var(--mx-dim)'
      el.style.opacity = st === 'mute' || st === 'off' ? '0.4' : '1'
    }
    return { el, render, place: (els) => els.forEach((n) => inner.appendChild(n)) }
  }

  // ---------- ui: knob panel, keeps the groups and dials in step with the declared knobs ----------
  function createKnobPanel({ ui, M, mixer, mutes, knobs, trackLabel }) {
    const dials = createDials({ ui, M, mixer, knobs })
    const el = ui.box(
      'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;' + 'pointer-events:auto;user-select:none;', // only the knobs take clicks
    )
    const dialOf = new Map() // item key -> dial
    const groupOf = new Map() // group name (null = global) -> knob group

    // what should be on screen, in display order: [{ group, items: [{ key, make, props }] }]
    const layoutNow = () => {
      const byLeader = new Map()
      M.links.forEach((l) => byLeader.set(l.leader, [...(byLeader.get(l.leader) ?? []), l]))
      const followers = (leader) =>
        (byLeader.get(leader) ?? []).map((link, i) => ({
          key: 'f:' + leader + '#' + i,
          make: () => dials.follower(),
          props: { link },
        }))

      const selected = knobs.selected()
      let index = 0
      const layout = knobs.groups().map(({ group, names }) => ({
        group,
        items: names.flatMap((name) => [
          { key: 'k:' + name, make: () => dials.knob(name), props: { index: index++, selected: name === selected } },
          ...followers(name),
        ]),
      }))

      // followers whose leader knob doesn't exist go to the global group, showing '?'
      const orphans = [...byLeader.keys()].filter((n) => !M.knobs[n]).flatMap(followers)
      if (orphans.length) {
        const global = layout.find((x) => x.group === null)
        if (global) global.items.push(...orphans)
        else layout.push({ group: null, items: orphans })
      }
      return layout
    }

    const ensure = (map, key, make) => {
      if (!map.has(key)) map.set(key, make())
      return map.get(key)
    }
    const prune = (map, keep) =>
      map.forEach((c, key) => {
        if (keep.has(key)) return
        c.el.remove()
        map.delete(key)
      })

    let lastSig = ''
    const render = () => {
      const layout = layoutNow()
      const items = layout.flatMap((x) => x.items)
      prune(dialOf, new Set(items.map((it) => it.key)))
      prune(groupOf, new Set(layout.map((x) => x.group)))
      items.forEach((it) => ensure(dialOf, it.key, it.make).render(it.props))
      layout.forEach(({ group }) =>
        ensure(groupOf, group, () => createKnobGroup({ ui, M, mutes, knobs, trackLabel, group })).render(),
      )

      // only move elements when the structure changed, so an active drag isn't disturbed
      const sig = JSON.stringify(layout.map((x) => [x.group, x.items.map((it) => it.key)]))
      if (sig === lastSig) return
      lastSig = sig
      layout.forEach((x) => {
        const g = groupOf.get(x.group)
        g.place(x.items.map((it) => dialOf.get(it.key).el))
        el.appendChild(g.el)
      })
    }
    return { el, render }
  }

  // ---------- overlay: mounts the components and redraws them every frame ----------
  function createOverlay({ rt, M, mixer, prefs, mutes, knobs, keyboard, fills }) {
    const ui = createUi()
    const tracks = createTrackGrid({ ui, M, mutes, fills })
    // top to bottom
    const components = {
      help: createHelpPanel({ ui, keyboard }),
      knobs: createKnobPanel({ ui, M, mixer, mutes, knobs, trackLabel: tracks.trackLabel }), // group headers show track numbers
      tracks,
      scenes: createSceneSlots({ ui, M }),
      mode: createModeLine({ ui, M, mixer, fills, keyboard }),
    }
    const overlay = ui.box(
      'position:absolute;z-index:11;right:12px;bottom:12px;max-width:calc(100% - 24px);display:flex;flex-direction:column;' +
        'gap:6px;align-items:flex-end;pointer-events:none;font-size:12px;line-height:1.2;font-family:var(--mx-font,monospace);',
    )
    overlay.id = 'mixer-overlay'
    overlay.append(...Object.values(components).map((c) => c.el))

    // mounted inside the code pane, so it can never cover the settings panel
    const host = document.querySelector('.code-container') ?? document.body
    if (getComputedStyle(host).position === 'static') {
      host.style.position = 'relative' // so the overlay's absolute position is relative to the pane
      rt.onCleanup(() => (host.style.position = ''))
    }
    host.appendChild(overlay)
    rt.onCleanup(() => overlay.remove())

    const applyHidden = () => {
      overlay.style.display = M.hidden ? 'none' : 'flex'
    }
    applyHidden()
    mixer.toggleOverlay = () => {
      M.hidden = !M.hidden
      applyHidden()
      prefs.save()
    }

    // one failing component must not stop the others, and only warns once
    const warned = new Set()
    const attempt = (name, fn) => {
      try {
        fn()
      } catch (err) {
        if (!warned.has(name)) console.warn('mixer overlay, ' + name + ':', err)
        warned.add(name)
      }
    }

    const syncTheme = createThemeSync(overlay)
    let raf
    let frame = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (M.hidden) return
      if (frame++ % 30 === 0) attempt('theme', syncTheme) // about twice a second
      for (const name in components) attempt(name, components[name].render)
    }
    rt.onCleanup(() => cancelAnimationFrame(raf))
    draw()
  }

  // ---------- diagnostics: diag(), hardReset(), check() ----------
  function createDiagnostics({ rt, M, audio, mixer }) {
    mixer.diag = () => {
      const ctrl = globalThis.getSuperdoughAudioController?.()
      const ctx = ctrl?.audioContext
      return {
        orbits: ctrl ? Object.keys(ctrl.nodes).length : null,
        orbitOf: { ...M.orbitOf },
        freeOrbits: [...M.freeOrbits],
        gates: audio.gates.size,
        gateEntries: [...audio.gates.values()].map((e) => e.orbit + (e.dry ? ' dry' : ' send') + ' g=' + e.g),
        tracks: M.tracks.length,
        bank: M.bankId,
        scene: M.scene,
        scenes: Object.keys(M.scenes),
        sampleRate: ctx?.sampleRate,
        state: ctx?.state,
        baseLatency: ctx?.baseLatency,
        outputLatency: ctx?.outputLatency,
        underruns: ctx?.playoutStats?.underrunEvents,
        underrunSeconds: ctx?.playoutStats?.fallbackFramesDuration,
        connectPatched: AudioNode.prototype.connect !== audio.nativeConnect,
      }
    }

    mixer.hardReset = () => {
      globalThis.__mixerCleanup?.()
      ;[
        '__mixerState',
        '__mixerOrbitsOf',
        '__mixerUsers',
        '__mixerGates',
        '__mixerFillSeen',
        '__mixerFillState',
        '__mixerFillKeys',
        '__mixerLive',
      ].forEach((k) => delete globalThis[k])
      console.log('mixer reset: re-evaluate the pattern, then the prebake')
    }

    // the mixer leans on things Strudel doesn't promise, so say so when one is missing
    mixer.check = () => {
      const ok = {
        'Pattern/signal/stack':
          typeof Pattern === 'function' && typeof signal === 'function' && typeof stack === 'function',
        getSuperdoughAudioController: typeof globalThis.getSuperdoughAudioController === 'function',
        '.code-container': !!document.querySelector('.code-container'),
        activePattern: !!sessionStorage.getItem('activePattern'),
        userPatterns: !!localStorage.getItem('strudel-settingsuserPatterns'),
      }
      const missing = Object.keys(ok).filter((k) => !ok[k])
      if (missing.length) console.warn('mixer: missing Strudel dependencies:', missing.join(', '))
      return ok
    }
    const checkTimer = setTimeout(mixer.check, 500)
    rt.onCleanup(() => clearTimeout(checkTimer))
  }

  // ---------- wiring: the only place that knows how the pieces connect ----------
  // Order matters only where a factory needs another's result at creation time.
  // Features reach each other at runtime through `mixer`, so there are no cycles.
  const mixes = createMixes()
  const M = createState({ mixes })
  const mixer = (globalThis.mixer = {})
  const prefs = createPrefs(M)
  const evaluation = createEvaluation({ rt })
  const mutes = createMutes({ M, mixer, evaluation })
  const session = createSession({ M, mixer, mixes, mutes, prefs })
  createScenes({ M, mixer, mixes, session, evaluation })
  const knobs = createKnobs({ M, mixer, evaluation })
  const fills = createFills({ rt, M, mixer, prefs, evaluation })
  const audio = createAudio({ rt, M, mutes, evaluation })
  createLiveInput({ rt, mixer, audio })
  createTracks({ M, mixer, mutes, audio, fills, evaluation })
  const keyboard = createKeyboard({ rt, M, mixer, mutes, session, knobs, fills })
  createOverlay({ rt, M, mixer, prefs, mutes, knobs, keyboard, fills })
  createDiagnostics({ rt, M, audio, mixer })
}

installFeature('mixer', installPerformanceMixer)
