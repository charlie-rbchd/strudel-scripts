// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  // src/feature.ts
  function installFeature(name, setup) {
    const key = "__" + name + "Cleanup";
    const cleanups = [];
    const ctx = {
      reinstalling: false,
      onCleanup: (fn) => cleanups.push(fn),
      listen: (type, fn, capture) => {
        window.addEventListener(type, fn, capture);
        cleanups.push(() => window.removeEventListener(type, fn, capture));
      }
    };
    const registry = globalThis;
    registry[key]?.(true);
    registry[key] = (reinstall) => {
      ctx.reinstalling = !!reinstall;
      cleanups.splice(0).reverse().forEach((fn) => {
        try {
          fn();
        } catch (err) {
          console.warn(name + " cleanup:", err);
        }
      });
    };
    const own = setup(ctx);
    if (typeof own === "function") cleanups.push(own);
  }

  // src/mixer/mixes.ts
  function createMixes() {
    const empty = () => ({ muted: /* @__PURE__ */ new Set(), soloed: /* @__PURE__ */ new Set(), params: {} });
    const clone = (s) => ({ muted: new Set(s.muted), soloed: new Set(s.soloed), params: { ...s.params } });
    const toSnap = (s) => ({ muted: [...s.muted], soloed: [...s.soloed], params: { ...s.params } });
    const fromSnap = (sn) => ({
      muted: new Set(sn.muted),
      soloed: new Set(sn.soloed),
      params: { ...sn.params }
    });
    return { empty, clone, toSnap, fromSnap };
  }

  // src/mixer/mix-store.ts
  function createMixStore({ M, mixes }) {
    const { empty, clone, fromSnap } = mixes;
    const edit = (change) => [M.live, M.staged].forEach((s) => s && change(s));
    const declare = (change) => [M.live, M.saved, M.staged].forEach((s) => s && change(s));
    const setParam = (name, value) => {
      M.live.params[name] = value;
      if (M.staged?.params) M.staged.params[name] = value;
    };
    const dropParam = (name) => {
      for (const s of [M.live, M.saved, M.staged]) delete s?.params?.[name];
    };
    const queue = (change) => {
      M.staged ??= { ...clone(M.live), params: null, restore: false, scene: null, at: null };
      if (M.mode === "prepared") M.staged.at = null;
      change(M.staged);
    };
    const queueMix = (mix, from = {}) => queue((s) => Object.assign(s, clone(mix), { scene: null, restore: false }, from));
    const queueRevert = () => queueMix(M.saved);
    const queueRestore = () => {
      if (M.prev) queueMix(M.prev, { restore: true });
    };
    const queueScene = (n) => {
      if (M.scenes[n]) queueMix(fromSnap(M.scenes[n]), { scene: n });
    };
    const same2 = (a, b) => a.size === b.size && [...a].every((k) => b.has(k));
    const queueChangesNothing = () => {
      const s = M.staged;
      return !s || !s.params && !s.scene && same2(s.muted, M.live.muted) && same2(s.soloed, M.live.soloed);
    };
    const landOn = (cycle) => {
      if (M.staged) M.staged.at = cycle;
    };
    const cancel = () => {
      M.staged = null;
    };
    const apply = () => {
      const s = M.staged;
      if (!s) return;
      M.staged = null;
      if (s.params) M.prev = clone(M.live);
      M.live = { muted: s.muted, soloed: s.soloed, params: s.params ?? M.live.params };
      if (s.scene) {
        M.scene = s.scene;
        M.saved = M.scenes[s.scene] ? fromSnap(M.scenes[s.scene]) : clone(M.live);
      }
    };
    const now = (queueIt) => {
      const before = M.staged;
      M.staged = null;
      queueIt();
      if (M.staged) apply();
      else M.staged = before;
    };
    const save = () => {
      M.saved = clone(M.live);
    };
    const setSaved = (mix) => {
      M.saved = mix;
    };
    const forget = () => {
      M.saved = empty();
      M.prev = M.staged = null;
    };
    return {
      edit,
      declare,
      setParam,
      dropParam,
      queue,
      queueRevert,
      queueRestore,
      queueScene,
      queueChangesNothing,
      landOn,
      cancel,
      apply,
      now,
      save,
      setSaved,
      forget
    };
  }

  // src/mixer/state.ts
  function createState({ mixes }) {
    const defaults = () => ({
      tracks: [],
      knobs: {},
      links: [],
      marks: {},
      hold: {},
      orbitOf: {},
      nextOrbit: 20,
      freeOrbits: [],
      live: mixes.empty(),
      saved: mixes.empty(),
      prev: null,
      staged: null,
      selected: null,
      scenes: {},
      scene: 1,
      bankId: null,
      sceneUndo: null,
      clearedAt: 0,
      mode: "immediate",
      launchQuant: 0,
      fillQuant: "cycle",
      fillSteps: 16,
      shotLen: 1,
      hidden: false,
      mic: false,
      micBoost: 0,
      prefsLoaded: false
    });
    const M = globalThis.__mixerState ??= defaults();
    const d = defaults();
    const fields = M;
    for (const [k, v] of Object.entries(d)) fields[k] ??= v;
    for (const k in fields) if (!(k in d)) delete fields[k];
    M.live = { ...mixes.empty(), ...M.live };
    M.saved = { ...mixes.empty(), ...M.saved };
    if (M.prev) M.prev = { ...mixes.empty(), ...M.prev };
    M.hold = {};
    return M;
  }

  // src/mixer/prefs.ts
  var SAVED = ["mode", "launchQuant", "fillQuant", "fillSteps", "shotLen", "hidden", "mic", "micBoost"];
  function createPrefs(M) {
    const PREFS_KEY = "mixer-prefs";
    const pick = (from) => Object.fromEntries(SAVED.map((k) => [k, from[k]]));
    const save = () => {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(pick(M)));
      } catch (e) {
      }
    };
    if (!M.prefsLoaded) {
      M.prefsLoaded = true;
      try {
        const stored = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
        if (typeof stored.prepared === "boolean") stored.mode ??= stored.prepared ? "prepared" : "immediate";
        const valid = Object.entries(pick(stored)).filter(([k, v]) => typeof v === typeof M[k]);
        Object.assign(M, Object.fromEntries(valid));
      } catch (e) {
      }
    }
    return { save };
  }

  // src/mixer/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  var registerSound = (name, trigger, data) => globalThis.registerSound?.(name, trigger, data);
  var PARAM_NAMES = { rate: "frequency", sync: "frequency", Q: "q" };
  function nameWorkletParams() {
    const proto = globalThis.AudioWorkletNode?.prototype;
    const missing = Object.entries(PARAM_NAMES).filter(([name]) => proto && !(name in proto));
    missing.forEach(
      ([name, actual]) => Object.defineProperty(proto, name, {
        configurable: true,
        get() {
          return this.parameters.get(actual);
        }
      })
    );
    return () => missing.forEach(([name]) => Reflect.deleteProperty(proto, name));
  }
  var partName = (part) => "busgain_" + part;
  var pitchPartName = (part) => "lfo_" + part;
  var watched = /* @__PURE__ */ new WeakSet();
  function watchSound(name, see) {
    const sound = globalThis.getSound?.(name);
    if (!sound?.onTrigger || watched.has(sound)) return;
    const { onTrigger } = sound;
    const done = (value, handle) => {
      if (handle) see(value, handle);
      return handle;
    };
    sound.onTrigger = (time, value, ...rest) => {
      const handle = onTrigger(time, value, ...rest);
      return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle);
    };
    watched.add(sound);
    return () => {
      sound.onTrigger = onTrigger;
      watched.delete(sound);
    };
  }
  var soundData = (name) => globalThis.getSound?.(name)?.data;
  var repl = () => globalThis.strudelMirror?.repl;
  var evaluationState = () => {
    const state = repl()?.state;
    if (state?.pending) return "running";
    return state?.evalError ? "failed" : "done";
  };
  var scheduler = () => {
    const s = repl()?.scheduler;
    return s?.started ? s : void 0;
  };
  var cps = () => repl()?.scheduler?.cps ?? 0.5;
  var heardAt = (s, cycle) => s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0);
  function hookRegister(wrap, onAssign) {
    let raw = Object.getOwnPropertyDescriptor(Pattern.prototype, "p")?.value;
    let wrapped = raw && wrap(raw);
    Object.defineProperty(Pattern.prototype, "p", {
      configurable: true,
      get: () => wrapped || void 0,
      set: (fn) => {
        raw = fn;
        wrapped = wrap(fn);
        onAssign();
      }
    });
    return () => {
      Object.defineProperty(Pattern.prototype, "p", { configurable: true, writable: true, value: raw });
    };
  }
  var startOf = (cycle) => {
    const s = repl()?.scheduler;
    return s?.checkpoint && (cycle - s.checkpoint.cycles) / s.cps + s.checkpoint.seconds + s.latency;
  };
  function hookScheduler(wrap) {
    let undo = () => {
    };
    let hooked;
    return {
      // the scheduler exists by the time code is evaluated, but not yet when the prebake runs
      hook() {
        const s = repl()?.scheduler;
        if (!s?.setPattern || s === hooked) return;
        undo();
        hooked = s;
        const own = Object.getOwnPropertyDescriptor(s, "setPattern");
        const { setPattern } = s;
        s.setPattern = (pat, ...rest) => setPattern.call(s, wrap(pat), ...rest);
        undo = () => {
          if (own) Object.defineProperty(s, "setPattern", own);
          else Reflect.deleteProperty(s, "setPattern");
        };
      },
      unhook: () => undo()
    };
  }
  var ACTIVE_PATTERN = "activePattern";
  var activePatternId = () => sessionStorage.getItem(ACTIVE_PATTERN);
  var USER_PATTERNS = "strudel-settingsuserPatterns";
  var userPatternIds = () => {
    try {
      const patterns = JSON.parse(localStorage.getItem(USER_PATTERNS) || "null");
      return patterns && typeof patterns === "object" ? Object.keys(patterns) : [];
    } catch (e) {
      return [];
    }
  };
  var codePane = () => document.querySelector(".code-container");
  var dependencies = () => ({
    "Pattern/signal/stack": typeof Pattern === "function" && typeof signal === "function" && typeof stack === "function",
    getSuperdoughAudioController: typeof globalThis.getSuperdoughAudioController === "function",
    registerSound: typeof globalThis.registerSound === "function",
    strudelMirror: !!repl()?.state && !!repl()?.scheduler?.setPattern,
    ".code-container": !!codePane(),
    activePattern: !!activePatternId(),
    userPatterns: !!localStorage.getItem(USER_PATTERNS)
  });

  // src/mixer/evaluation.ts
  function createEvaluation({ rt }) {
    const SETTLE_MS = 100;
    const startFns = [];
    const settleFns = [];
    const failFns = [];
    let timer;
    const run = (fns) => fns.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.warn("mixer evaluation hook:", err);
      }
    });
    const begin = () => {
      run(startFns);
      clearTimeout(timer);
      timer = setTimeout(settle, SETTLE_MS);
    };
    const settle = () => {
      const state = evaluationState();
      if (state === "running")
        timer = setTimeout(settle, SETTLE_MS);
      else run(state === "failed" ? failFns : settleFns);
    };
    rt.onCleanup(() => clearTimeout(timer));
    return {
      onStart: (fn) => startFns.push(fn),
      onSettled: (fn) => settleFns.push(fn),
      onFailed: (fn) => failFns.push(fn),
      // wrap what `name: pattern` calls
      hookP: (wrap) => rt.onCleanup(hookRegister(wrap, begin)),
      // the last step before the scheduler plays a pattern: nothing can change its events after this
      hookPlaying(wrap) {
        const { hook, unhook } = hookScheduler(wrap);
        startFns.push(hook);
        rt.onCleanup(unhook);
      }
    };
  }

  // src/mixer/quantize.ts
  function createQuantize({
    rt,
    M,
    mixer,
    store,
    prefs
  }) {
    const CYCLES = [0, 1, 2, 4, 8];
    const landFns = [];
    let queried = 0;
    let reading = null;
    const decided = (s) => s.lastEnd ?? queried;
    const active = () => M.launchQuant > 0 && !!scheduler();
    const next = () => Math.ceil(decided(scheduler()) / M.launchQuant) * M.launchQuant;
    const landsAt = () => M.staged?.at ?? null;
    const remaining = () => {
      const s = scheduler();
      const at = landsAt();
      return s && at !== null ? Math.max(0, (heardAt(s, at) - s.getTime()) * s.cps) : null;
    };
    const land = () => {
      const at = landsAt();
      if (at === null) return;
      const s = scheduler();
      if (s && decided(s) <= at) return;
      const time = s ? heardAt(s, at) : 0;
      store.apply();
      landFns.forEach((fn) => fn(time));
    };
    const timer = setInterval(land, 15);
    rt.onCleanup(() => clearInterval(timer));
    const upcoming = () => {
      const { muted, soloed, params } = M.staged;
      return { muted, soloed, params: params ?? M.live.params };
    };
    const read = (mix, fn) => {
      const before = reading;
      reading = mix;
      try {
        return fn();
      } finally {
        reading = before;
      }
    };
    const mixAt = (time, controls) => {
      if (reading) return reading;
      const at = landsAt();
      return at !== null && time && controls?.cyclist && time.valueOf() >= at ? upcoming() : M.live;
    };
    const track = (pat) => new Pattern((state) => {
      if (!state.controls?.cyclist) return pat.query(state);
      const { begin, end } = state.span;
      queried = end.valueOf();
      const at = landsAt();
      if (at === null || queried <= at) return read(M.live, () => pat.query(state));
      if (begin.valueOf() >= at) return read(upcoming(), () => pat.query(state));
      const boundary = begin.sub(begin).add(at);
      const before = state.withSpan((span) => span.withTime((t) => t === end ? boundary : t));
      const after = state.withSpan((span) => span.withTime((t) => t === begin ? boundary : t));
      return [...read(M.live, () => pat.query(before)), ...read(upcoming(), () => pat.query(after))];
    });
    Object.assign(mixer, {
      setLaunchQuant(cycles) {
        M.launchQuant = cycles > 0 ? Math.max(1, Math.round(cycles)) : 0;
        prefs.save();
        if (landsAt() === null) return;
        if (active()) store.landOn(next());
        else store.apply();
      },
      cycleLaunchQuant: () => mixer.setLaunchQuant(CYCLES[(CYCLES.indexOf(M.launchQuant) + 1) % CYCLES.length])
    });
    return { active, next, land, remaining, mixAt, read, track, onLand: (fn) => landFns.push(fn) };
  }

  // src/mixer/mutes.ts
  function createMutes({
    M,
    mixer,
    store,
    evaluation
  }) {
    const resolve = (x) => typeof x === "number" ? M.tracks[x - 1] : x;
    const flip = (set, k, on = !set.has(k)) => {
      if (on) set.add(k);
      else set.delete(k);
    };
    let settled = M.tracks.length ? new Set(M.tracks) : null;
    evaluation.onSettled(() => {
      if (M.tracks.length) settled = new Set(M.tracks);
    });
    const exists = (k) => !settled || settled.has(k) || M.tracks.includes(k);
    const isMuted = (name, s) => {
      const h = M.hold[name];
      if (h === "mute") return true;
      if (h === "open") return false;
      let solos = new Set([...s.soloed].filter(exists));
      for (const k in M.hold) {
        if (M.hold[k] === "solo") {
          solos = new Set(Object.keys(M.hold).filter((x) => M.hold[x] === "solo"));
          break;
        }
      }
      return solos.size > 0 ? !solos.has(name) : s.muted.has(name);
    };
    const status = (k, s) => M.hold[k] === "mute" ? "mute" : M.hold[k] === "open" ? "on" : M.hold[k] === "solo" ? "solo" : isMuted(k, s) ? s.muted.has(k) ? "mute" : "off" : s.soloed.has(k) ? "solo" : "on";
    const holds = /* @__PURE__ */ new Map();
    let chordForce = null;
    const listeners = [];
    const notify = () => listeners.forEach((fn) => fn());
    const hold = (code, keys, force) => {
      const s = M.live;
      const mine = [];
      keys.forEach((k) => {
        if (M.hold[k]) return;
        const dir = force ?? chordForce ?? (isMuted(k, s) ? "open" : "mute");
        if (!force && chordForce === null) chordForce = dir;
        M.hold[k] = dir;
        mine.push(k);
      });
      if (mine.length) holds.set(code, mine);
      notify();
    };
    const release = (code) => {
      holds.get(code)?.forEach((k) => delete M.hold[k]);
      holds.delete(code);
      if (!holds.size) chordForce = null;
      notify();
    };
    const releaseAll = () => [...holds.keys()].forEach(release);
    const edit = (kind, x, on) => {
      const k = resolve(x);
      if (!k) return;
      const target = on ?? !M.live[kind].has(k);
      store.edit((s) => flip(s[kind], k, target));
    };
    Object.assign(mixer, {
      mute: (x) => edit("muted", x, true),
      unmute: (x) => edit("muted", x, false),
      toggleMute: (x) => edit("muted", x),
      muteAll() {
        store.edit((s) => {
          s.soloed.clear();
          M.tracks.forEach((k) => s.muted.add(k));
        });
      },
      unmuteAll: () => store.edit((s) => s.muted.clear()),
      solo: (x) => edit("soloed", x, true),
      unsolo: (x) => edit("soloed", x, false),
      toggleSolo: (x) => edit("soloed", x),
      unsoloAll: () => store.edit((s) => s.soloed.clear())
    });
    return {
      resolve,
      flip,
      isMuted,
      status,
      hold,
      release,
      releaseAll,
      onChange: (fn) => listeners.push(fn)
      // called whenever a hold starts or ends
    };
  }

  // src/mixer/session.ts
  function createSession({
    M,
    mixer,
    store,
    mutes,
    prefs,
    quantize
  }) {
    const prepared = () => M.mode === "prepared";
    const queueing = () => prepared() || M.mode === "immediate" && quantize.active();
    const launch = () => {
      if (store.queueChangesNothing()) store.cancel();
      else if (!quantize.active()) store.apply();
      else if (M.staged.at === null) store.landOn(quantize.next());
    };
    Object.assign(mixer, {
      commit: store.apply,
      // applies whatever is queued, now
      revert: () => store.now(store.queueRevert),
      restore: () => store.now(store.queueRestore),
      prepareRevert: store.queueRevert,
      prepareRestore: store.queueRestore,
      setMode(mode) {
        if (mode === M.mode) return;
        if (M.mode === "prepared") launch();
        if (M.mode === "momentary") mutes.releaseAll();
        M.mode = mode;
        prefs.save();
      },
      cycleMode() {
        const modes = ["immediate", "prepared", "momentary"];
        mixer.setMode(modes[(modes.indexOf(M.mode) + 1) % modes.length]);
      }
    });
    return { prepared, queueing, launch };
  }

  // src/mixer/scenes.ts
  function createScenes({
    M,
    mixer,
    mixes,
    store,
    evaluation
  }) {
    const { toSnap, fromSnap } = mixes;
    const SCENES_KEY = "mixer-scenes";
    const readBanks = () => {
      try {
        return JSON.parse(localStorage.getItem(SCENES_KEY) || "{}") || {};
      } catch (e) {
        return {};
      }
    };
    const writeBanks = (banks) => {
      try {
        localStorage.setItem(SCENES_KEY, JSON.stringify(banks));
      } catch (e) {
        console.warn("mixer: could not save scenes", e);
      }
    };
    const currentBankId = () => activePatternId() || "default";
    const persist = () => {
      const banks = readBanks();
      banks[M.bankId ?? "default"] = M.scenes;
      writeBanks(banks);
    };
    const remember = (what) => {
      M.sceneUndo = { bank: M.bankId, scenes: JSON.parse(JSON.stringify(M.scenes)), what };
      M.clearedAt = performance.now();
    };
    const sync = () => {
      const id = currentBankId();
      if (id === M.bankId) return;
      const first2 = M.bankId === null;
      M.bankId = id;
      M.scenes = readBanks()[id] ?? {};
      M.scene = 1;
      if (!first2) store.forget();
      if (M.scenes[1]) store.setSaved(fromSnap(M.scenes[1]));
    };
    const prune = () => {
      const patterns = userPatternIds();
      if (!patterns.length) return;
      const banks = readBanks();
      let changed = false;
      Object.keys(banks).forEach((id) => {
        if (id !== "default" && id !== M.bankId && !patterns.includes(id)) {
          delete banks[id];
          changed = true;
        }
      });
      if (changed) writeBanks(banks);
    };
    sync();
    prune();
    evaluation.onSettled(sync);
    Object.assign(mixer, {
      save() {
        store.save();
        M.scenes[M.scene] = toSnap(M.saved);
        M.sceneUndo = null;
        persist();
      },
      recallScene: (n) => store.now(() => store.queueScene(n)),
      prepareScene: store.queueScene,
      storeScene(n) {
        M.scene = n;
        mixer.save();
      },
      clearScene(n) {
        if (!M.scenes[n]) return;
        remember("scene " + n);
        delete M.scenes[n];
        persist();
      },
      clearScenes() {
        if (!Object.keys(M.scenes).length) return;
        remember("all scenes");
        M.scenes = {};
        persist();
      },
      undoClear() {
        const u = M.sceneUndo;
        if (!u || u.bank !== M.bankId) return;
        M.scenes = u.scenes;
        M.sceneUndo = null;
        persist();
      }
    });
  }

  // src/mixer/knobs.ts
  var clamp01 = (x) => Math.min(1, Math.max(0, x));
  var posIn = ({ min, max, curve }, v) => {
    if (max === min) return 0;
    if (curve === "log") return clamp01(Math.log(v / min) / Math.log(max / min));
    return clamp01((v - min) / (max - min));
  };
  var valIn = ({ min, max, curve }, p) => curve === "log" ? min * Math.pow(max / min, p) : min + p * (max - min);
  function createKnobs({
    M,
    mixer,
    store,
    evaluation,
    quantize,
    liveKnobs
  }) {
    const toPos = (n, v) => posIn(M.knobs[n], v);
    const snap = (n, v) => {
      const { min, max, step } = M.knobs[n];
      return step ? Math.min(max, min + Math.round((v - min) / step) * step) : v;
    };
    const fromPos = (n, p) => snap(n, valIn(M.knobs[n], p));
    const def = (n) => M.knobs[n]?.def;
    const live = (n) => M.live.params[n] ?? def(n);
    const saved = (n) => M.saved.params[n] ?? def(n);
    const trackOf = (g) => g !== null && M.tracks.includes(g) ? g : null;
    const groupOf = (n) => {
      const i = n.indexOf(".");
      return i > 0 ? n.slice(0, i) : null;
    };
    const short = (n) => {
      const i = n.indexOf(".");
      return i > 0 ? n.slice(i + 1) : n;
    };
    const groups = () => {
      const by = /* @__PURE__ */ new Map();
      Object.keys(M.knobs).forEach((n) => {
        const g = groupOf(n);
        if (!by.has(g)) by.set(g, []);
        by.get(g).push(n);
      });
      const first2 = [...by.keys()];
      const rank = (g) => {
        const t = trackOf(g);
        return g === null ? 1e6 : t ? M.tracks.indexOf(t) : 1e3 + first2.indexOf(g);
      };
      return [...first2].sort((a, b) => rank(a) - rank(b)).map((g) => ({ group: g, names: by.get(g) }));
    };
    const order = () => groups().flatMap((g) => g.names);
    const selected = () => M.selected !== null && M.knobs[M.selected] ? M.selected : order()[0] ?? null;
    let seen = /* @__PURE__ */ new Set();
    const drop = (n) => {
      delete M.knobs[n];
      store.dropParam(n);
    };
    evaluation.onStart(() => {
      seen = /* @__PURE__ */ new Set();
      M.links.length = 0;
    });
    const keep = (names) => Object.keys(M.knobs).filter((n) => !names.has(n)).forEach(drop);
    const declared = () => ({ knobs: { ...M.knobs }, links: [...M.links] });
    let playing = declared();
    evaluation.onSettled(() => {
      keep(seen);
      playing = declared();
    });
    evaluation.onFailed(() => {
      keep(new Set(Object.keys(playing.knobs)));
      Object.assign(M.knobs, playing.knobs);
      M.links.splice(0, Infinity, ...playing.links);
    });
    globalThis.knob = (name, defaultValue, min = 0, max = defaultValue * 2 || 1, curve = "lin") => {
      const step = typeof curve === "number" && curve > 0 ? curve : void 0;
      if (step) curve = "lin";
      if (curve !== "lin" && curve !== "log") {
        console.warn("knob " + name + ': unknown curve "' + curve + '", using linear');
        curve = "lin";
      }
      if (curve === "log" && (min <= 0 || max <= 0)) {
        console.warn("knob " + name + ": log curve needs min > 0, using linear");
        curve = "lin";
      }
      seen.add(name);
      M.knobs[name] = { def: defaultValue, min, max, curve, ...step && { step } };
      const read = (mix) => mix.params[name] ?? defaultValue;
      return liveKnobs.mark(
        signal((time, controls) => read(quantize.mixAt(time, controls))),
        name,
        read
      );
    };
    globalThis.knobLink = (leader, min, max, curve = "lin", label) => {
      if (curve !== "lin" && curve !== "log") curve = "lin";
      if (curve === "log" && (min <= 0 || max <= 0)) {
        console.warn("knobLink " + leader + ": log curve needs min > 0 and max > 0, using linear");
        curve = "lin";
      }
      const spec = { min, max, curve };
      const n = M.links.filter((l) => l.leader === leader).length + 1;
      M.links.push({ leader, label: label ?? leader + "." + n, ...spec });
      const read = (mix) => {
        const lead = M.knobs[leader];
        return lead ? valIn(spec, posIn(lead, mix.params[leader] ?? lead.def)) : min;
      };
      return liveKnobs.mark(
        signal((time, controls) => read(quantize.mixAt(time, controls))),
        leader + ">" + n,
        read
      );
    };
    Object.assign(mixer, {
      set: store.setParam,
      nudge(name, d) {
        if (!M.knobs[name]) return;
        const { min, max } = M.knobs[name];
        mixer.set(name, snap(name, Math.min(max, Math.max(min, live(name) + d))));
      },
      nudgePos(name, dp) {
        if (!M.knobs[name]) return;
        const { min, max, step } = M.knobs[name];
        const now = live(name);
        const next = fromPos(name, clamp01(toPos(name, now) + dp));
        const least = step ? snap(name, Math.min(max, Math.max(min, now + Math.sign(dp) * step))) : next;
        mixer.set(name, dp > 0 ? Math.max(next, least) : Math.min(next, least));
      },
      selectKnob(dir) {
        const names = order();
        if (!names.length) return;
        const i = Math.max(0, names.indexOf(selected()));
        M.selected = names[(i + dir + names.length) % names.length];
      }
    });
    return { clamp01, valIn, toPos, fromPos, def, live, saved, trackOf, short, groups, order, selected };
  }

  // src/mixer/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

  // src/mixer/ask-again.ts
  function createAskAgain({ M, quantize }) {
    let playing;
    const ask = (pat, begin, end, controls, mix) => quantize.read(mix, () => pat.queryArc(begin, end, { ...controls, cyclist: void 0 }));
    const nameOf = ({ value, whole }) => {
      const { orbit, s, bank } = value;
      return [whole?.begin.valueOf(), whole?.end.valueOf(), orbit, s, bank].join();
    };
    const starts = (h) => isControls(h.value) && h.whole?.begin.valueOf() === h.part.begin.valueOf();
    const byName = (haps) => {
      const names = /* @__PURE__ */ new Map();
      haps.filter(starts).forEach((h) => {
        const name = nameOf(h);
        names.set(name, [...names.get(name) ?? [], h.value]);
      });
      return names;
    };
    const elsewhere = () => {
      const params = { ...M.live.params };
      for (const [name, spec] of Object.entries(M.knobs)) {
        const pos = posIn(spec, params[name] ?? spec.def);
        params[name] = valIn(spec, pos < 0.5 ? pos + 0.37 : pos - 0.37);
      }
      return { ...M.live, params };
    };
    const start = (pat) => {
      playing = pat;
    };
    const about = (pat, haps, { span, controls = {} }) => {
      if (!Object.keys(M.knobs).length || !haps.some(starts)) return () => void 0;
      const now = byName(haps);
      const moved = byName(ask(pat, span.begin, span.end, controls, elsewhere()));
      const answers = /* @__PURE__ */ new Map();
      const notesAt = (begin, mix) => {
        const params = JSON.stringify(mix.params);
        const known = answers.get(begin.valueOf());
        if (known?.params === params) return known.notes;
        const notes = byName(ask(pat, begin, begin.add(1e-4), controls, mix));
        answers.set(begin.valueOf(), { params, notes });
        return notes;
      };
      return (h, control) => {
        if (!starts(h)) return;
        const name = nameOf(h);
        const same2 = now.get(name);
        const i = same2.indexOf(h.value);
        const pick = (notes) => {
          const found = notes.get(name);
          const value = found?.length === same2.length ? found[i][control] : void 0;
          return typeof value === "number" ? value : void 0;
        };
        let last = same2[i][control];
        const other = pick(moved);
        if (other === void 0 || other === last) return;
        return (mix) => {
          if (pat === playing) last = pick(notesAt(h.whole.begin, mix)) ?? last;
          return last;
        };
      };
    };
    return { start, about };
  }

  // src/mixer/live-envelopes.ts
  var num = (v, otherwise = 0) => v == null || isNaN(Number(v)) ? otherwise : Number(v);
  var FLOOR = 1e-3;
  var adsrOf = (v, prefix, defaults, suffix = "") => {
    const [a, d, s, r] = ["attack", "decay", "sustain", "release"].map((c) => v[prefix + c + suffix]);
    if (a == null && d == null && s == null && r == null) return defaults;
    const sustain = s != null ? num(s) : d == null ? 1 : FLOOR;
    return [Math.max(num(a), FLOOR), Math.max(num(d), FLOOR), Math.min(sustain, 1), Math.max(num(r), 0.01)];
  };
  function adsrCurve([attack, decay, sustain, release], min, max, end, exp) {
    if (exp) {
      min ||= FLOOR;
      max ||= FLOOR;
    }
    const held = min + sustain * (max - min);
    const planned = (t) => {
      const v = t < attack ? min + (max - min) * t / attack : max + (held - max) * (t - attack) / (decay || 1);
      return exp ? v || FLOOR : v;
    };
    const points = [[0, min]];
    if (attack <= end) points.push([attack, max]);
    points.push(attack + decay <= end ? [attack + decay, held] : [end, planned(end)]);
    if (end < Infinity) points.push([end, points.at(-1)[1]], [end + release, min]);
    const at = (t) => {
      const i = points.findIndex(([time]) => time > t);
      if (i <= 0) return i ? points.at(-1)[1] : min;
      const [[t0, v0], [t1, v1]] = [points[i - 1], points[i]];
      const x = (t - t0) / (t1 - t0);
      if (!exp) return v0 + (v1 - v0) * x;
      return v0 * v1 > 0 ? v0 * (v1 / v0) ** x : v0;
    };
    return { at, corners: points.map(([time]) => time) };
  }
  var clampHz = (v) => Math.min(2e4, Math.max(0, v));
  var filterCurve = (v, cutoff, prefix, end) => {
    const env = num(v[prefix + "env"], 1);
    const below = Math.abs(env) * num(v.fanchor);
    const low = clampHz(2 ** -below * num(v[cutoff]));
    const high = clampHz(2 ** (Math.abs(env) - below) * num(v[cutoff]));
    const adsr = adsrOf(v, prefix, [5e-3, 0.14, 0, 0.1]);
    return env < 0 ? adsrCurve(adsr, high, low, end, true) : adsrCurve(adsr, low, high, end, true);
  };
  var pitchCurve = (v, end) => {
    const exp = num(v.pcurve) === 1;
    const adsr = adsrOf(v, "p", [0.2, 1e-3, 1, 1e-3]);
    const cents2 = 100 * num(v.penv, 1);
    const low = -cents2 * num(v.panchor, adsr[2]);
    return adsrCurve(adsr, low, low + cents2, end, exp);
  };
  var tableCurve = (v, control, end) => {
    const low = num(v[control]);
    const amount = num(v[control + "env"], 0.5);
    return adsrCurve(adsrOf(v, control, [0, 0.5, 0, 0.1]), low, low + amount, end, false);
  };
  var SYNTH_LEVEL = [1e-3, 0.05, 0.6, 0.01];
  var PLAIN_LEVEL = [1e-3, 1e-3, 1, 0.01];
  var levelCurve = (v, before, peak, defaults, end) => {
    const [attack, decay, sustain, release] = adsrOf(v, "", defaults);
    const longest = adsrOf(before, "", defaults)[3];
    return adsrCurve([attack, decay, sustain, Math.min(release, longest)], 0, peak, end, false);
  };
  var fmCurve = (v, suffix, end) => adsrCurve(adsrOf(v, "fm", PLAIN_LEVEL, suffix), 0, 1, end, (v["fmenv" + suffix] ?? "exp") === "exp");
  function trace({ at, corners }, from) {
    const times = [.../* @__PURE__ */ new Set([from, ...corners.filter((t) => t > from)])].sort((a, b) => a - b);
    const points = [[from, at(from)]];
    const line = ([t0, v0], [t1, v1], depth) => {
      const t = (t0 + t1) / 2;
      const v = at(t);
      const close = Math.abs(v - (v0 + v1) / 2) <= 2e-3 * Math.max(Math.abs(v), Math.abs(v0), Math.abs(v1));
      if (depth > 5 || depth > 1 && close) return void points.push([t1, v1]);
      line([t0, v0], [t, v], depth + 1);
      line([t, v], [t1, v1], depth + 1);
    };
    times.slice(1).forEach((t, i) => line([times[i], at(times[i])], [t, at(t)], 0));
    return points;
  }
  var valueAt = (points, time) => {
    const i = points.findIndex(([t]) => t > time);
    if (i <= 0) return i ? points.at(-1)?.[1] ?? 0 : points[0][1];
    const [[t0, v0], [t1, v1]] = [points[i - 1], points[i]];
    return v0 + (v1 - v0) * (time - t0) / (t1 - t0);
  };
  var GLIDE = 0.02;
  function createDrawing(param, begin) {
    let points = [];
    return (curve, now, at = now) => {
      const change = Math.max(now, at);
      const heard = points.length ? points : [[now, 0]];
      const before = heard.filter(([t]) => t > now && t < change);
      const start = change <= begin ? begin : change + GLIDE;
      points = [[now, valueAt(heard, now)], ...before];
      if (change > now && change > begin) points.push([change, valueAt(heard, change)]);
      points.push(...trace(curve, start - begin).map(([t, v]) => [begin + t, v]));
      param.cancelScheduledValues(now);
      param.setValueAtTime(points[0][1], now);
      points.slice(1).forEach(([t, v]) => param.linearRampToValueAtTime(v, t));
    };
  }

  // src/mixer/live-targets.ts
  var same = (v) => v;
  var curved = (v) => globalThis.applyGainCurve?.(v) ?? v;
  var between = (min, max) => (v) => Math.min(max, Math.max(min, v));
  var num2 = (v, otherwise) => v === void 0 ? otherwise : Number(v);
  var stages = (p) => ["attack", "decay", "sustain", "release"].map((stage) => p + stage);
  var has = (...controls) => (v) => controls.every((c) => v[c] !== void 0);
  var OSCILLATORS = ["triangle", "square", "sawtooth", "sine", "user", "tri", "sqr", "saw", "sin"];
  var FM_SYNTHS = [...OSCILLATORS, "supersaw", "pulse"];
  var PITCHED_SYNTHS = [...FM_SYNTHS, "sbd", "goabd"];
  var soundOf = (v) => {
    const name = String(v.s ?? "triangle").toLowerCase();
    const full = v.bank ? String(v.bank).toLowerCase() + "_" + name : name;
    return { name: full, ...soundData(full) };
  };
  var isSynth = (v, names) => {
    const { name, type } = soundOf(v);
    return type === "synth" && names.includes(name);
  };
  var isWavetable = (v) => soundOf(v).type === "wavetable";
  var isSample = (v) => soundOf(v).type === "sample";
  var isSoundfont = (v) => soundOf(v).type === "soundfont" && !!soundOf(v).fonts;
  var toHz = (note) => 440 * 2 ** ((note - 69) / 12);
  var octaves = (v) => 2 ** num2(v.octave, 0);
  var baseHz = (v) => {
    if (typeof v.freq === "number") return v.freq;
    const note = typeof v.note === "string" ? globalThis.noteToMidi?.(v.note) : v.note;
    return typeof note === "number" ? toHz(note) : NaN;
  };
  var cents = (ratio2) => 1200 * Math.log2(Math.max(1e-3, Math.abs(ratio2)));
  var hasHz = (v) => isSynth(v, PITCHED_SYNTHS) || isWavetable(v);
  var hasCents = (v) => isSample(v) || isSoundfont(v);
  var filter = (cutoff, q, p) => {
    const hasLfo = (v) => has(cutoff)(v) && ["rate", "sync", "depth", "depthfrequency", "shape", "skew"].some((c) => v[p + c] !== void 0) && num2(v[p + "depthfrequency"] ?? v[p + "depth"], 1) !== 0;
    return {
      [cutoff]: { scale: same },
      [q]: { scale: same, ready: has(cutoff) },
      [p + "rate"]: { scale: same, ready: (v) => hasLfo(v) && v[p + "sync"] == null },
      [p + "sync"]: { scale: same, times: cps, ready: hasLfo },
      [p + "depth"]: {
        scale: same,
        times: (v) => Number(v[cutoff]),
        ready: (v) => hasLfo(v) && v[p + "depthfrequency"] === void 0
      },
      [p + "depthfrequency"]: { scale: same, ready: hasLfo },
      [p + "skew"]: { scale: same, ready: hasLfo },
      [p + "dc"]: { scale: same, ready: hasLfo }
    };
  };
  var wavetableLfo = (p) => {
    const hasLfo = (v) => isWavetable(v) && num2(v[p + "depth"], 1) !== 0;
    return {
      [p]: { scale: same, ready: isWavetable },
      [p + "rate"]: { scale: same, ready: (v) => hasLfo(v) && v[p + "sync"] == null },
      [p + "sync"]: { scale: same, times: cps, ready: hasLfo },
      [p + "skew"]: { scale: same, ready: hasLfo }
    };
  };
  var MODULATORS = [1, 2, 3, 4, 5, 6, 7, 8];
  var fmSuffix = (i) => i === 1 ? "" : String(i);
  var fmControl = (v, from, to) => {
    const short = "fmi" + fmSuffix(from);
    return from === to + 1 && v[short] != null ? short : `fmi${from}${to}`;
  };
  var fmEdges = (v) => hasFm(v) ? MODULATORS.flatMap(
    (from) => [0, ...MODULATORS].map((to) => ({ control: fmControl(v, from, to), from, to })).filter(({ control }) => v[control])
  ) : [];
  var hasFm = (v) => isSynth(v, FM_SYNTHS) || isWavetable(v);
  var first = (nodes) => [nodes].flat()[0];
  var oscillator = ({ nodes }, i) => {
    const node = first(nodes?.["fm_" + i]);
    return node instanceof OscillatorNode ? node : void 0;
  };
  var pitchOf = (handle, i) => {
    if (i) return oscillator(handle, i)?.frequency;
    const source = first(handle.nodes?.source);
    if (source instanceof AudioWorkletNode) return source.parameters.get("frequency");
    return source instanceof OscillatorNode ? source.frequency : void 0;
  };
  var fmNodes = (handle, v, { from, to }, { inputOf, inputsOf }) => {
    const param = pitchOf(handle, to);
    const others = fmEdges(v).filter((e) => e.to === to);
    const frequency = param && inputsOf(param, others.length)[others.findIndex((e) => e.from === from)];
    return { frequency, amount: inputOf(frequency) };
  };
  var modulatorPitch = (v, i, times) => {
    const edges = fmEdges(v).filter(({ from }) => from === i);
    if (!edges.length) return [];
    return [
      { as: pitchPartName("fm" + i), times, find: (handle) => [oscillator(handle, i)] },
      {
        as: partName("fmfrequency" + i),
        times,
        find: (handle, links) => edges.map((edge) => fmNodes(handle, v, edge, links).frequency)
      }
    ];
  };
  var ratio = (v, i) => num2(v["fmh" + fmSuffix(i)], 1);
  var notePitch = (v, times) => [
    { as: "note", times },
    ...MODULATORS.flatMap((i) => modulatorPitch(v, i, times * ratio(v, i)))
  ];
  var startHz = (v) => (baseHz(v) || toHz(36)) * octaves(v);
  var fmTargets = (i) => {
    const amounts = ["fmi" + fmSuffix(i), ...[0, ...MODULATORS].map((to) => `fmi${i}${to}`)];
    const amount = (control) => ({
      scale: same,
      ready: (v) => fmEdges(v).some((e) => e.control === control),
      parts: (v) => [
        {
          as: partName(control),
          times: 1,
          find: (handle, links) => fmEdges(v).filter((e) => e.control === control).map((edge) => fmNodes(handle, v, edge, links).amount)
        }
      ]
    });
    return {
      ...Object.fromEntries(amounts.map((control) => [control, amount(control)])),
      ["fmh" + fmSuffix(i)]: {
        scale: same,
        ready: (v) => fmEdges(v).some(({ from }) => from === i),
        parts: (v) => modulatorPitch(v, i, startHz(v))
      }
    };
  };
  var hasTremolo = (v) => v.tremolo !== void 0 || v.tremolosync != null;
  var hasPhaser = (v) => has("phaserrate")(v) && num2(v.phaserdepth, 0.75) > 0;
  var hasVibrato = (v) => Number(v.vib) > 0 && (isSynth(v, FM_SYNTHS) || isWavetable(v) || isSample(v) || isSoundfont(v));
  var hasDelay = (v) => Number(v.delay) > 0 && v.delaytime !== 0 && v.delayfeedback !== 0;
  var NOTE_TARGETS = {
    // level
    gain: { scale: curved, times: (v) => curved(num2(v.velocity, 1)) },
    velocity: { scale: curved, as: "gain", times: (v) => curved(num2(v.gain, 0.8)) },
    postgain: { scale: curved },
    pan: { scale: (v) => between(-1, 1)(2 * v - 1) },
    room: { scale: same, ready: (v) => Number(v.room) > 0 },
    // without any, the note has no send to change
    delay: { scale: curved, ready: hasDelay },
    // filters
    ...filter("cutoff", "resonance", "lp"),
    ...filter("hcutoff", "hresonance", "hp"),
    ...filter("bandf", "bandq", "bp"),
    // effects
    stretch: { scale: same },
    coarse: { scale: same },
    crush: { scale: same },
    shape: { scale: same },
    distort: { scale: same },
    distortvol: { scale: curved, ready: has("distort") },
    compressor: { scale: between(-100, 0) },
    compressorRatio: { scale: between(1, 20), ready: has("compressor") },
    compressorKnee: { scale: between(0, 40), ready: has("compressor") },
    compressorAttack: { scale: between(0, 1), ready: has("compressor") },
    compressorRelease: { scale: between(0, 1), ready: has("compressor") },
    tremolo: { scale: same, ready: (v) => v.tremolosync == null },
    tremolosync: { scale: same, times: cps },
    tremoloskew: { scale: same, ready: hasTremolo },
    phaserrate: { scale: same, ready: hasPhaser },
    phasercenter: { scale: same, ready: hasPhaser },
    phaserdepth: { scale: (v) => 2 - between(0, 1.9)(v * 2), ready: hasPhaser },
    // pitch
    note: [
      { scale: toHz, parts: (v) => notePitch(v, octaves(v)), ready: (v) => hasHz(v) && !v.freq },
      { scale: (v) => 100 * v, ready: (v) => hasCents(v) && v.freq === void 0 }
    ],
    freq: [
      { scale: same, parts: (v) => notePitch(v, octaves(v)), ready: hasHz },
      { scale: cents, as: "note", ready: hasCents }
    ],
    octave: {
      scale: (v) => 2 ** v,
      parts: (v) => notePitch(v, baseHz(v)),
      ready: (v) => hasHz(v) && baseHz(v) > 0
    },
    speed: { scale: cents, as: "note", ready: (v) => isSample(v) && v.speed !== 0 },
    vib: { scale: same, ready: hasVibrato },
    vibmod: { scale: (v) => 100 * v, ready: hasVibrato },
    // synths
    detune: { scale: same, ready: (v) => isSynth(v, ["supersaw"]) || isWavetable(v) },
    spread: { scale: between(0, 1), ready: (v) => (isSynth(v, ["supersaw"]) || isWavetable(v)) && num2(v.unison, 5) > 1 },
    pw: { scale: same, ready: (v) => isSynth(v, ["pulse"]) },
    pwrate: { scale: same, ready: (v) => isSynth(v, ["pulse"]) && v.pwsweep !== 0 },
    ...wavetableLfo("wt"),
    ...wavetableLfo("warp"),
    ...Object.assign({}, ...MODULATORS.map(fmTargets))
  };
  var lfoStarts = (cutoff, p) => ({
    [p + "depth"]: { ready: (v) => has(cutoff)(v) && v[p + "depthfrequency"] === void 0 },
    [p + "depthfrequency"]: { ready: has(cutoff) }
  });
  var TOO_LITTLE_TO_HEAR = 1e-5;
  var STARTS = {
    // with FM, the pitch envelope can't follow a knob anymore
    ...Object.fromEntries(
      Object.keys(Object.assign({}, ...MODULATORS.map(fmTargets))).filter((control) => control.startsWith("fmi")).map((control) => [control, { ready: hasFm, unless: ["penv", ...stages("p")] }])
    ),
    vib: { ready: (v) => hasFm(v) || isSample(v) || isSoundfont(v) },
    room: { ready: () => true },
    delay: { ready: (v) => v.delaytime !== 0 && v.delayfeedback !== 0 },
    ...lfoStarts("cutoff", "lp"),
    ...lfoStarts("hcutoff", "hp"),
    ...lfoStarts("bandf", "bp")
  };
  var any = (...controls) => (v) => controls.some((c) => v[c] != null);
  var filterEnvelope = (cutoff, p) => {
    const own = [p + "env", ...stages(p)];
    return {
      controls: [cutoff, ...own, "fanchor"],
      as: cutoff,
      ready: (v) => has(cutoff)(v) && any(...own)(v),
      curve: (v, seconds) => filterCurve(v, cutoff, p, seconds)
    };
  };
  var heldTable = (v, seconds) => seconds * Math.min(1, num2(v.clip, 1));
  var tableEnvelope = (p) => {
    const own = [p + "env", ...stages(p)];
    return {
      controls: [p, ...own],
      as: p,
      ready: (v) => isWavetable(v) && any(...own)(v),
      curve: (v, seconds) => tableCurve(v, p, heldTable(v, seconds))
    };
  };
  var pitchControls = ["penv", ...stages("p")];
  var isHeld = any("clip", "loop", "release");
  var pitchEnvelope = {
    controls: [...pitchControls, "panchor"],
    as: "note",
    curve: (v, seconds) => pitchCurve(v, isSample(v) && !isHeld(v) ? Infinity : isWavetable(v) ? heldTable(v, seconds) : seconds)
  };
  var NOISES = ["pink", "blue", "white", "brown", "crackle"];
  var levelOf = (v) => {
    if (isSynth(v, ["supersaw"])) return [0.3 / Math.sqrt(between(1, 100)(num2(v.unison, 5))), SYNTH_LEVEL];
    if (isSynth(v, [...OSCILLATORS, ...NOISES, "pulse", "bytebeat"])) return [1, SYNTH_LEVEL];
    if (isWavetable(v) || isSoundfont(v)) return [0.3, PLAIN_LEVEL];
    return isSample(v) ? [1, PLAIN_LEVEL] : void 0;
  };
  var sampleSeconds = (v, { nodes }) => {
    if (!isSample(v) || isHeld(v)) return;
    const source = [nodes?.source].flat()[0];
    if (!(source instanceof AudioBufferSourceNode) || !source.buffer) return;
    return (num2(v.end, 1) - num2(v.begin, 0)) * source.buffer.duration / source.playbackRate.value;
  };
  var levelEnvelope = {
    controls: stages(""),
    as: partName("level"),
    ready: (v) => !!levelOf(v) && any(...stages(""))(v),
    curve: (v, seconds, before) => levelCurve(v, before, ...levelOf(before), heldLevel(before, seconds)),
    part: (handle, v, { inputOf }) => isSample(v) ? inputOf(handle.node) : handle.node
    // samples add a gain for cut
  };
  var heldLevel = (v, seconds) => isWavetable(v) ? heldTable(v, seconds) : seconds;
  var fmEnvelope = (i) => {
    const suffix = i === 1 ? "" : String(i);
    const controls = stages("fm").map((stage) => stage + suffix);
    return {
      controls,
      as: partName("fm" + i),
      ready: (v) => hasFm(v) && any(...controls)(v),
      curve: (v, seconds) => fmCurve(v, suffix, seconds),
      part: (handle, v, links) => {
        const edge = fmEdges(v).find(({ from }) => from === i);
        return edge && links.inputOf(fmNodes(handle, v, edge, links).amount);
      }
    };
  };
  var ENVELOPE_TARGETS = {
    level: levelEnvelope,
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ["fm" + i, fmEnvelope(i)])),
    lpenv: filterEnvelope("cutoff", "lp"),
    hpenv: filterEnvelope("hcutoff", "hp"),
    bpenv: filterEnvelope("bandf", "bp"),
    wtenv: tableEnvelope("wt"),
    warpenv: tableEnvelope("warp"),
    // it is in cents, but of a synth only the frequency can be reached
    penvHz: {
      ...pitchEnvelope,
      // it bends what FM makes of the note, but not the modulators, which one parameter can't do
      ready: (v) => hasHz(v) && !fmEdges(v).length && !isSynth(v, ["sbd", "goabd"]) && baseHz(v) > 0 && any(...pitchControls)(v),
      add: (now, before, v) => baseHz(v) * octaves(v) * (2 ** ((now - before) / 1200) - 1)
    },
    penvCents: { ...pitchEnvelope, ready: (v) => hasCents(v) && any(...pitchControls)(v) }
  };
  var TUNING = [
    "autotune",
    "tunescale",
    "tunevibrato",
    "tunebreath",
    "tunegate",
    "tuneharmony",
    "tunetranspose",
    "formant"
  ];
  var isTuned = (v) => TUNING.some((control) => v[control] !== void 0);
  var isCorrected = any("autotune", "tunescale");
  var liveTuners = (name) => (_, id) => [...globalThis.__mixerLive?.tuners ?? []].filter(([key]) => key.startsWith(id + ":")).map(([, { node }]) => node.parameters.get(name));
  var ORBIT_TARGETS = {
    djf: { scale: same, params: (o) => [o.djfNode?.parameters.get("value")] },
    delaytime: { scale: same, params: (o) => [o.delayNode?.delayTime], ready: hasDelay },
    delaysync: {
      scale: (v) => v / cps(),
      params: (o) => [o.delayNode?.delayTime],
      ready: (v) => hasDelay(v) && v.delaytime === void 0
    },
    delayfeedback: { scale: between(0, 0.98), params: (o) => [o.delayNode?.feedback], ready: hasDelay },
    // of the live input, for all notes of a chord
    autotune: { scale: between(0, 1), each: true, params: liveTuners("amount") },
    tunespeed: { scale: between(0, 10), each: true, params: liveTuners("speed"), ready: isCorrected },
    tunehumanize: { scale: between(0, 1), each: true, params: liveTuners("humanize"), ready: isCorrected },
    tuneflex: { scale: between(0, 1), each: true, params: liveTuners("flex"), ready: isCorrected },
    tunevibrato: { scale: between(0, 3), each: true, params: liveTuners("vibrato") },
    tunebreath: { scale: between(0, 1), each: true, params: liveTuners("breath") },
    tunegate: { scale: between(-100, 0), each: true, params: liveTuners("gate") },
    tuneharmony: { scale: same, each: true, params: liveTuners("harmony") },
    tunetranspose: { scale: between(-12, 12), each: true, params: liveTuners("transpose") },
    formant: { scale: between(-12, 12), each: true, params: liveTuners("formant") }
  };

  // src/mixer/live-knobs.ts
  var DRAG = 0.015;
  var LAND = 5e-3;
  var FADE_IN = 0.01;
  var UNIT = 0.3;
  var markOf = Object.fromEntries(
    [
      ...Object.keys(NOTE_TARGETS),
      ...Object.keys(ORBIT_TARGETS),
      ...Object.values(ENVELOPE_TARGETS).flatMap(({ controls }) => controls)
    ].map((c) => [c, Symbol(c)])
  );
  var knobOf = (v, control, mix) => {
    const from = v[markOf[control]];
    const value = v[control];
    return from && typeof value === "number" && value === from.read(mix) ? { ...from, value } : null;
  };
  function createLiveKnobs({
    rt,
    M,
    quantize,
    audio
  }) {
    const sources = globalThis.__mixerKnobSources ??= /* @__PURE__ */ new Map();
    const mark = (pat, key, read) => {
      const withValue = pat.withValue;
      pat.withValue = function(fn) {
        return withValue.call(this, (v) => {
          const result = fn(v);
          if (!isControls(result)) return result;
          const marks = Object.keys(result).filter((c) => markOf[c] && result[c] === v);
          return Object.assign(result, Object.fromEntries(marks.map((c) => [markOf[c], { key, read }])));
        });
      };
      return pat;
    };
    const arriving = /* @__PURE__ */ new WeakSet();
    const held = /* @__PURE__ */ new WeakMap();
    audio.onConnect((node, dest) => {
      if (arriving.delete(node) && dest instanceof GainNode) {
        held.set(dest, dest.gain.value);
        dest.gain.value = 0;
      } else if (held.has(node) && node instanceof GainNode && dest instanceof AudioParam) {
        const { currentTime } = node.context;
        node.gain.setValueAtTime(0, currentTime);
        node.gain.linearRampToValueAtTime(held.get(node), currentTime + FADE_IN);
        held.delete(node);
      }
    });
    const createSource = (context, offset, onConnect, onRelease) => {
      const node = new ConstantSourceNode(context, { offset });
      const connect = globalThis.__nativeConnect;
      const disconnect = AudioNode.prototype.disconnect;
      node.connect = ((dest) => {
        arriving.add(dest);
        connect.call(node, dest);
        onConnect?.();
        dest.disconnect = (...args) => {
          delete dest.disconnect;
          disconnect.call(node, dest);
          disconnect.apply(dest, args);
          onRelease?.();
        };
        return dest;
      });
      node.start();
      return node;
    };
    const drop = (bus) => {
      sources.get(bus)?.node.stop();
      sources.delete(bus);
      Reflect.deleteProperty(audioController()?.buses ?? {}, bus);
    };
    const busFor = (name, scale, { key, read, note }) => {
      const ctrl = audioController();
      if (!ctrl?.buses) return;
      const bus = "knob:" + name + ":" + key;
      let source = sources.get(bus);
      if (source?.node.context !== ctrl.audioContext) {
        const target = scale(read(M.live));
        const one = note ? { made: ctrl.audioContext.currentTime, connected: false } : void 0;
        const node = createSource(
          ctrl.audioContext,
          target,
          one && (() => one.connected = true),
          one && (() => drop(bus))
        );
        sources.set(bus, source = { read, scale, target, node, note: one });
      }
      source.read = read;
      source.scale = scale;
      ctrl.buses[bus] = source.node;
      return bus;
    };
    const nameNodes = (handle, name, nodes) => {
      handle.nodes = { ...handle.nodes, [name]: nodes.filter((node) => node) };
    };
    const envelopeBus = (name, v, reads, note) => {
      const ctrl = audioController();
      if (!ctrl?.buses || note.begin === void 0) return;
      const { curve, part, add = (now, before) => now - before } = ENVELOPE_TARGETS[name];
      const context = ctrl.audioContext;
      const bus = "knob:" + name + ":" + note.key;
      const one = { made: context.currentTime, connected: false };
      const node = createSource(
        context,
        0,
        () => one.connected = true,
        () => drop(bus)
      );
      const draw = createDrawing(node.offset, note.begin);
      let seconds = note.seconds;
      let last = reads.map(([control]) => v[control]);
      const redraw = (mix, at) => {
        const values = reads.map(([, read]) => read(mix));
        if (values.every((value, i) => value === last[i])) return;
        last = values;
        const before = curve(v, seconds, v);
        const now = curve({ ...v, ...Object.fromEntries(reads.map(([c], i) => [c, values[i]])) }, seconds, v);
        const difference = {
          at: (t) => add(now.at(t), before.at(t), v),
          corners: [...now.corners, ...before.corners]
        };
        draw(difference, context.currentTime, at);
      };
      sources.set(bus, { read: () => 0, scale: () => 0, target: 0, node, note: one, redraw });
      ctrl.buses[bus] = node;
      redraw(M.live);
      if (!part) return { bus };
      const see = (handle) => {
        const node2 = part(handle, v, audio.links);
        nameNodes(handle, ENVELOPE_TARGETS[name].as, [node2 instanceof GainNode ? node2 : void 0]);
        seconds = sampleSeconds(v, handle) ?? seconds;
      };
      return { bus, see };
    };
    const unwatch = [];
    const watch = (v) => {
      const name = String(v.s ?? "triangle");
      const undo = watchSound(v.bank ? v.bank + "_" + name : name, (value, handle) => {
        const { bmod } = value;
        Object.values(bmod ?? {}).forEach((m) => m.see?.(handle));
      });
      if (undo) unwatch.push(undo);
    };
    rt.onCleanup(() => unwatch.forEach((undo) => undo()));
    const start = (v, find) => {
      const starts = Object.entries(STARTS).filter(
        ([control, { ready, unless }]) => v[control] === 0 && ready(v) && find(control) && !unless?.some(find)
      );
      return starts.length ? { ...v, ...Object.fromEntries(starts.map(([c]) => [c, TOO_LITTLE_TO_HEAR])) } : v;
    };
    const modulate = (v, find, note) => {
      const modulators = {};
      const done = /* @__PURE__ */ new Set();
      for (const [name, { controls, as, ready }] of Object.entries(ENVELOPE_TARGETS)) {
        if (!ready(v)) continue;
        const reads = controls.flatMap((control) => {
          const from = find(control);
          return from ? [[control, from.read]] : [];
        });
        const envelope = reads.length && envelopeBus(name, v, reads, note);
        if (!envelope) continue;
        if (envelope.see) watch(v);
        modulators["knob_" + name] = { control: as, ...envelope, dc: 0, depthabs: UNIT };
        reads.forEach(([control]) => done.add(control));
      }
      for (const [control, targets] of Object.entries(NOTE_TARGETS)) {
        const from = done.has(control) ? null : find(control);
        if (!from) continue;
        const variants = [targets].flat();
        const i = variants.findIndex(({ ready }) => ready?.(v) ?? true);
        if (i < 0) continue;
        const { scale, as = control, times, parts } = variants[i];
        const bus = busFor(control + (i || ""), scale, from);
        if (!bus) return v;
        const all = parts?.(v) ?? [{ as, times: times?.(v) ?? 1 }];
        if (all.some(({ find: find2 }) => find2)) watch(v);
        all.forEach(({ as: as2, times: times2, find: find2 }, n) => {
          const see = find2 && ((handle) => nameNodes(handle, as2, find2(handle, audio.links)));
          const modulator = { control: as2, bus, dc: -scale(from.value), depthabs: UNIT * times2, ...see && { see } };
          modulators["knob_" + control + (n || "")] = modulator;
        });
      }
      const added = Object.keys(modulators);
      if (!added.length) return v;
      const own = v.bmod;
      return { ...v, bmod: { ...own, ...modulators, __ids: /* @__PURE__ */ new Set([...own?.__ids ?? [], ...added]) } };
    };
    const following = /* @__PURE__ */ new Map();
    const chords = /* @__PURE__ */ new Map();
    const differs = (id, begin, value, starts) => {
      const chord = chords.get(id);
      if (!starts) return !!chord?.differ;
      if (chord?.begin !== begin) chords.set(id, { begin, value, differ: false });
      else if (chord.value !== value) chord.differ = true;
      return chords.get(id).differ;
    };
    const follow = (v, find, begin, starts) => {
      if (v.orbit === void 0) return;
      for (const [control, { ready, each }] of Object.entries(ORBIT_TARGETS)) {
        const id = v.orbit + ":" + control;
        if (each && isTuned(v) && differs(id, begin, v[control], starts)) {
          following.delete(id);
          continue;
        }
        const from = ready?.(v) === false ? null : find(control);
        if (from) {
          const last = (from.note ? void 0 : following.get(id)?.last) ?? from.read(M.live);
          following.set(id, { orbit: v.orbit, control, read: from.read, last });
        } else if (v[control] !== void 0 || control !== "djf" && Number(v.delay) > 0) {
          following.delete(id);
        }
      }
    };
    const askAgain = createAskAgain({ M, quantize });
    let notes = 0;
    const apply = (pat) => {
      askAgain.start(pat);
      return pat.withHaps((haps, state) => {
        const { controls } = state;
        if (!controls?.cyclist) return haps;
        const again = askAgain.about(pat, haps, state);
        return haps.map((h) => {
          const v = h.value;
          if (!h.whole || !isControls(v)) return h;
          const mix = quantize.mixAt(h.whole.begin, controls);
          const key = "note" + notes++;
          const find = (control) => {
            const direct = knobOf(v, control, mix);
            if (direct) return direct;
            const value = v[control];
            const read = typeof value === "number" && again(h, control);
            return read ? { key, read, value, note: true } : null;
          };
          const started = start(v, find);
          follow(started, find, h.whole.begin.valueOf(), +h.part.begin === +h.whole.begin);
          const early = v.stretch === void 0 ? 0 : 0.04;
          const begin = startOf(h.whole.begin.valueOf());
          const note = {
            key,
            begin: begin === void 0 ? void 0 : begin - early,
            seconds: h.duration.valueOf() / cps()
          };
          return h.withValue(() => modulate(started, find, note));
        });
      });
    };
    const glide = (param, target, now, at) => {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(target, Math.max(now, at ?? 0), at === void 0 ? DRAG : LAND);
    };
    const sync = (at) => {
      const ctrl = audioController();
      sources.forEach((s, bus) => {
        if (s.note && !s.note.connected && s.node.context.currentTime > s.note.made + 5) return drop(bus);
        if (ctrl?.buses && !ctrl.buses[bus]) ctrl.buses[bus] = s.node;
        if (s.redraw) return s.redraw(M.live, at);
        const target = s.scale(s.read(M.live));
        if (target === s.target) return;
        s.target = target;
        glide(s.node.offset, target, s.node.context.currentTime, at);
      });
      following.forEach((f) => {
        const value = f.read(M.live);
        if (value === f.last) return;
        f.last = value;
        const { params, scale } = ORBIT_TARGETS[f.control];
        const orbit = ctrl?.nodes[f.orbit];
        if (!orbit) return;
        params(orbit, f.orbit).forEach((param) => param && glide(param, scale(value), ctrl.audioContext.currentTime, at));
      });
    };
    const timer = setInterval(() => sync(), 15);
    quantize.onLand((time) => sync(time - 4 * LAND));
    rt.onCleanup(nameWorkletParams());
    rt.onCleanup(() => clearInterval(timer));
    return { mark, apply };
  }

  // src/mixer/fills.ts
  function createFills({
    rt,
    M,
    mixer,
    prefs,
    evaluation
  }) {
    const KS = globalThis.__mixerFillKeys ??= { held: false, at: 0, shots: /* @__PURE__ */ new Map() };
    KS.held = false;
    const TAP_MS = 200;
    const SHOT_TTL_MS = 8e3;
    const FILL_HISTORY = 64;
    const fillSeen = globalThis.__mixerFillSeen ??= /* @__PURE__ */ new Set();
    const fillState = globalThis.__mixerFillState ??= /* @__PURE__ */ new Map();
    let pending = false;
    const wantsFill = () => KS.held && performance.now() - KS.at >= TAP_MS;
    const fireShot = () => {
      const t = performance.now();
      M.tracks.forEach((k) => fillSeen.has(k) && KS.shots.set(k, { n: M.shotLen, t }));
    };
    const press = () => {
      KS.held = true;
      KS.at = performance.now();
    };
    const release = () => {
      if (KS.held && performance.now() - KS.at < TAP_MS) fireShot();
      KS.held = false;
    };
    const cancel = () => {
      KS.held = false;
    };
    const fillOn = (key, time, scheduling) => {
      const steps = M.fillQuant === "step" ? M.fillSteps : 1;
      const slot = Math.floor(time.valueOf() * steps + 1e-9);
      if (!scheduling) return fillState.get(key)?.hist.get(slot) ?? wantsFill();
      const now = performance.now();
      let st = fillState.get(key);
      if (!st || now - st.t > 1e3) fillState.set(key, st = { last: null, hist: /* @__PURE__ */ new Map(), t: now });
      st.t = now;
      const known = st.hist.get(slot);
      if (known !== void 0) return known;
      let want = wantsFill();
      if (st.last !== null && slot < st.last) return want;
      const shot = KS.shots.get(key);
      if (shot) {
        if (now - shot.t < SHOT_TTL_MS) {
          want = true;
          if (--shot.n <= 0) KS.shots.delete(key);
        } else KS.shots.delete(key);
      }
      if (st.last !== null) {
        const prev = st.hist.get(st.last);
        for (let s = st.last + 1; s < slot && s < st.last + FILL_HISTORY; s++) st.hist.set(s, prev);
      }
      st.hist.set(slot, want);
      st.last = slot;
      st.hist.forEach((_, s) => {
        if (s < slot - FILL_HISTORY) st.hist.delete(s);
      });
      return want;
    };
    const isPattern = (x) => typeof x?.queryArc === "function";
    const asPattern = (x) => isPattern(x) ? x : reify(x);
    const mark = (pat, m) => asPattern(pat).withValue((v) => isControls(v) ? { ...v, _fill: m } : v);
    const strip = (v) => {
      if (isControls(v) && ("_fill" in v || "_fillSet" in v)) {
        const { _fill, _fillSet, ...rest } = v;
        return rest;
      }
      return v;
    };
    const pass = (key, h, scheduling) => {
      const m = isControls(h.value) ? h.value._fill : void 0;
      if (!m) return true;
      fillSeen.add(key);
      const on = fillOn(key, h.whole?.begin ?? h.part.begin, scheduling);
      return m === "alt" ? on : !on;
    };
    const locks = (key, h, scheduling) => {
      const event = h.value;
      if (!isControls(event) || !isControls(event._fillSet)) return h;
      const locked = { ...event, ...event._fillSet };
      if (!fillOn(key, h.whole?.begin ?? h.part.begin, scheduling)) return h;
      return h.withValue(() => locked);
    };
    const apply = (pat, key) => pat.withHaps((haps, state) => {
      const scheduling = !!state.controls?.cyclist;
      return haps.filter((h) => pass(key, h, scheduling)).map((h) => locks(key, h, scheduling));
    }).withValue(strip);
    const defineMethod = (name, fn) => {
      const prev = Object.getOwnPropertyDescriptor(Pattern.prototype, name);
      Pattern.prototype[name] = fn;
      rt.onCleanup(
        () => prev ? Object.defineProperty(Pattern.prototype, name, prev) : Reflect.deleteProperty(Pattern.prototype, name)
      );
    };
    defineMethod("fill", function(alt) {
      pending = true;
      return stack(mark(this, "main"), mark(alt, "alt"));
    });
    defineMethod("fillAdd", function(extra) {
      pending = true;
      return stack(this, mark(extra, "alt"));
    });
    defineMethod("fillSet", function(locks2) {
      pending = true;
      return this.set(asPattern(locks2).withValue((v) => ({ _fillSet: v })));
    });
    const label = (k) => {
      if (!fillSeen.has(k)) return "&nbsp;";
      const st = fillState.get(k);
      const on = !!st && st.last !== null && performance.now() - st.t < 1e3 && !!st.hist.get(st.last);
      const want = wantsFill() || KS.shots.has(k);
      if (want && on) return '<b style="outline:1px solid var(--mx-fg);padding:0 3px;border-radius:2px">FILL</b>';
      if (want) return '<span style="color:#e0b030">… fill</span>';
      if (on) return '<span style="color:#e0b030">FILL …</span>';
      return '<span style="opacity:.6">fill</span>';
    };
    evaluation.onStart(() => {
      fillSeen.clear();
      pending = false;
    });
    evaluation.onSettled(() => {
      if (!M.tracks.length) return;
      fillState.forEach((_, k) => !M.tracks.includes(k) && fillState.delete(k));
    });
    Object.assign(mixer, {
      setFillQuant(mode, steps) {
        M.fillQuant = mode === "step" ? "step" : "cycle";
        if (steps && steps > 0) M.fillSteps = steps;
        prefs.save();
      },
      setShotLen(n) {
        if (n > 0) M.shotLen = n;
        prefs.save();
      },
      cycleFillGrid() {
        const grids = [
          ["cycle", 1],
          ["step", 4],
          ["step", 8],
          ["step", 16]
        ];
        const i = grids.findIndex(([q2, n2]) => q2 === M.fillQuant && (q2 === "cycle" || n2 === M.fillSteps));
        const [q, n] = grids[(i + 1) % grids.length];
        M.fillQuant = q;
        if (q === "step") M.fillSteps = n;
        prefs.save();
      }
    });
    return {
      press,
      release,
      cancel,
      label,
      apply,
      fillSeen,
      // called by the track hook as each track registers
      declare(key) {
        fillSeen.delete(key);
        if (pending) {
          fillSeen.add(key);
          pending = false;
        }
      }
    };
  }

  // src/mixer/audio.ts
  function createAudio({
    rt,
    M,
    mutes,
    evaluation,
    quantize
  }) {
    const { isMuted } = mutes;
    const RAMP = 5e-3;
    const LEAD = 4 * RAMP;
    const SOLO_RAMP = 0.03;
    const orbitsOf = globalThis.__mixerOrbitsOf ??= /* @__PURE__ */ new Map();
    const users = globalThis.__mixerUsers ??= /* @__PURE__ */ new Map();
    const gates = globalThis.__mixerGates ??= /* @__PURE__ */ new Map();
    const nativeConnect = globalThis.__nativeConnect ??= AudioNode.prototype.connect;
    const tracksOn = (o) => [...users.get(o) ?? []];
    const orbitFor = (key) => {
      if (M.orbitOf[key] !== void 0) return M.orbitOf[key];
      const free = M.freeOrbits.findIndex((o) => !tracksOn(o).length);
      if (free >= 0) return M.orbitOf[key] = M.freeOrbits.splice(free, 1)[0];
      while (tracksOn(M.nextOrbit).length) M.freeOrbits.push(M.nextOrbit++);
      return M.orbitOf[key] = M.nextOrbit++;
    };
    const forget = (key) => {
      orbitsOf.get(key)?.forEach((o) => users.get(o)?.delete(key));
      orbitsOf.delete(key);
    };
    const releaseOrbit = (key) => {
      const o = M.orbitOf[key];
      if (o === void 0) return;
      forget(key);
      if (users.get(o)?.size) return;
      delete M.orbitOf[key];
      M.freeOrbits.push(o);
      M.freeOrbits.sort((a, b) => a - b);
    };
    const uses = (key, o) => {
      if (o !== M.orbitOf[key]) {
        const owner = Object.keys(M.orbitOf).find((k) => M.orbitOf[k] === o);
        if (owner) {
          delete M.orbitOf[owner];
          M.freeOrbits.push(o);
          M.freeOrbits.sort((a, b) => a - b);
        }
      }
      if (!orbitsOf.has(key)) orbitsOf.set(key, /* @__PURE__ */ new Set());
      orbitsOf.get(key).add(o);
      if (!users.has(o)) users.set(o, /* @__PURE__ */ new Set());
      users.get(o).add(key);
    };
    const TRACK = /* @__PURE__ */ Symbol("track");
    const trackOf = (v) => v[TRACK];
    const tag = (pat, key) => pat.withValue((v) => {
      if (!isControls(v)) return v;
      return { ...v, orbit: v.orbit ?? orbitFor(key), [TRACK]: key };
    });
    let ctrl;
    const refreshGates = () => {
      ctrl = audioController();
      if (!ctrl) return;
      for (const [o, n] of Object.entries(ctrl.nodes)) {
        for (const node of [n.summingNode, n.reverbNode, n.delayNode]) {
          if (node && !gates.has(node)) {
            const g = node.context.createGain();
            nativeConnect.call(g, node);
            gates.set(node, { orbit: +o, dry: node === n.summingNode, gate: g, g: 1 });
          }
        }
      }
    };
    const dryReady = (o) => [...gates.values()].some((e) => e.orbit === o && e.dry && e.gate);
    const covered = (key) => {
      const os = orbitsOf.get(key);
      return !!os && os.size > 0 && [...os].every(dryReady);
    };
    const orbitWith = (node) => Object.values(ctrl?.nodes ?? {}).find(
      (n) => n.summingNode === node || n.reverbNode === node || n.delayNode === node
    );
    const isTail = (node, orbit) => node === orbit.reverbNode || node === orbit.delayNode?.delayGain;
    const inputs = /* @__PURE__ */ new WeakMap();
    const inputOf = (node) => node && inputs.get(node);
    const paramInputs = /* @__PURE__ */ new WeakMap();
    const inputsOf = (param, count) => count ? (paramInputs.get(param) ?? []).slice(-count) : [];
    const connectFns = [];
    const connect = function(dest, ...rest) {
      connectFns.forEach((fn) => fn(this, dest));
      if (dest instanceof AudioParam) paramInputs.set(dest, [...(paramInputs.get(dest) ?? []).slice(-15), this]);
      const node = dest;
      const orbit = orbitWith(node);
      if (orbit && !gates.has(node)) refreshGates();
      const e = gates.get(node);
      if (!e && node instanceof AudioNode) inputs.set(node, this);
      if (!e || orbit && isTail(this, orbit)) return nativeConnect.call(this, dest, ...rest);
      nativeConnect.call(this, e.gate, ...rest);
      return node;
    };
    AudioNode.prototype.connect = connect;
    const syncOrbits = (at) => {
      refreshGates();
      const s = M.live;
      const tc = s.soloed.size > 0 && at === void 0 ? SOLO_RAMP : RAMP;
      gates.forEach((e, node) => {
        const live = ctrl?.nodes?.[e.orbit];
        if (!live || live.summingNode !== node && live.reverbNode !== node && live.delayNode !== node) {
          return gates.delete(node);
        }
        if (!e.gate) return;
        const keys = users.get(e.orbit);
        if (!keys?.size) return;
        const silent = [...keys].every((k) => isMuted(k, s));
        const g = silent ? 0 : 1;
        if (e.g !== g) {
          const now = ctrl.audioContext.currentTime;
          e.gate.gain.cancelScheduledValues(now);
          e.gate.gain.setTargetAtTime(g, Math.max(now, at ?? 0), tc);
          e.g = g;
        }
      });
    };
    const timer = setInterval(syncOrbits, 15);
    quantize.onLand((time) => syncOrbits(time - LEAD));
    mutes.onChange(syncOrbits);
    rt.onCleanup(() => {
      clearInterval(timer);
      AudioNode.prototype.connect = nativeConnect;
      if (!rt.reinstalling) {
        gates.forEach((e) => e.gate?.gain.setValueAtTime(1, e.gate.context.currentTime));
        gates.clear();
      }
    });
    evaluation.onSettled(() => {
      if (!M.tracks.length) return;
      [...orbitsOf.keys()].filter((k) => !M.tracks.includes(k)).forEach(forget);
      Object.keys(M.orbitOf).filter((k) => !M.tracks.includes(k)).forEach(releaseOrbit);
    });
    return {
      gates,
      nativeConnect,
      links: { inputOf, inputsOf },
      onConnect: (fn) => connectFns.push(fn),
      tag,
      trackOf,
      uses,
      tracksOn,
      covered,
      forget
    };
  }

  // src/pitch/corrector.ts
  function createCorrector(rate) {
    const SIZE = 1 << 14;
    const MASK = SIZE - 1;
    const HOP = 128;
    const LOWEST = 65;
    const HOLD = 0.08;
    const LASTS = 0.025;
    const SUNG = 0.015;
    const HIGHEST = 1100;
    const SOFTER = 0.5;
    const SOFT = 1 - Math.exp(-2 * Math.PI * 600 / rate);
    let pitch = 0;
    let goal = 0;
    const recent = new Float32Array(SIZE);
    const coarse = new Float32Array(SIZE);
    const step = Math.max(1, Math.round(rate / 12e3));
    const match = new Float32Array(Math.ceil(rate / step / LOWEST) + 3);
    let sum = 0;
    let time = 0;
    let period = rate / 200;
    const trail = new Float32Array(512);
    let looks = 0;
    let turns = [0, 0, 0];
    let direction = 1;
    let extreme = 0;
    let extremeAt = 0;
    let turnedAt = 0;
    let swing = 0;
    let swungBefore = 0;
    let wobble = 0;
    let sure = 0;
    let held = 0;
    let shift = 0;
    let bent = 0;
    let interval = 0;
    let transposed = 0;
    let ratio2 = 1;
    let quiet = 0;
    let sung = 0;
    let lastSung = -Infinity;
    let loud = 0;
    let lastLoud = -Infinity;
    let level = 1;
    let softness = 1;
    let low = 0;
    let mark = 0;
    let next = 0;
    const grains = Array.from({ length: 16 }, () => ({
      from: 0,
      at: 0,
      half: 1,
      ratio: 1,
      gain: 0,
      back: 0,
      blend: 0,
      on: false
    }));
    const [opening, closing] = [4e-3, 0.025].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    function process(input, output, settings) {
      for (let i = 0; i < output.length; i++) {
        const x = input ? input[i] : 0;
        recent[time & MASK] = x;
        sum += x;
        time++;
        if (time % step === 0) {
          coarse[time / step & MASK] = sum / step;
          sum = 0;
        }
        if (time % HOP === 0) look(settings);
        const isSung = time - lastSung < HOLD * rate;
        const isOpen = settings.gate <= -100 || time - lastLoud < HOLD * rate;
        const wanted = isOpen ? isSung ? 1 : settings.breath : 0;
        level += (wanted - level) * (wanted > level ? opening : closing);
        output[i] = play() * level;
      }
    }
    function alike(signal2, end, lag, length) {
      let [product, energy] = [0, 1e-9];
      for (let i = 1; i <= length; i++) {
        const a = signal2[end - i & MASK];
        const b = signal2[end - i - lag & MASK];
        product += a * b;
        energy += a * a + b * b;
      }
      return 2 * product / energy;
    }
    function top(a, b, c) {
      const curve = a - 2 * b + c;
      return curve < 0 ? 0.5 * (a - c) / curve : 0;
    }
    function findPeriod() {
      const end = Math.floor(time / step) + 1;
      const shortest = Math.floor(rate / step / HIGHEST);
      const longest = match.length - 2;
      let energy = 0;
      for (let i = 1; i <= longest; i++) energy += coarse[end - i & MASK] ** 2;
      if (energy / longest < 1e-6) return 0;
      const least = Math.round(rate / step * 6e-3);
      let highest = 0;
      let below = false;
      for (let lag2 = 1; lag2 <= longest + 1; lag2++) {
        const m = alike(coarse, end, lag2, Math.max(least, lag2));
        match[lag2] = m;
        if (m < 0.3) below = true;
        if (!below) match[lag2] = 0;
        else if (lag2 >= shortest && m > highest) highest = m;
      }
      if (highest < 0.75) return 0;
      let lag = shortest;
      while (lag <= longest && !(match[lag] > highest * 0.92 && match[lag] >= match[lag - 1] && match[lag] >= match[lag + 1]))
        lag++;
      if (lag > longest) return 0;
      const guess = Math.round((lag + top(match[lag - 1], match[lag], match[lag + 1])) * step);
      const length = Math.max(least * step, guess);
      let best = guess;
      let [before, at, after] = [0, -1, 0];
      let previous = alike(recent, time, guess - step - 1, length);
      let current = alike(recent, time, guess - step, length);
      for (let l = guess - step; l <= guess + step; l++) {
        const following = alike(recent, time, l + 1, length);
        if (current > at) [best, before, at, after] = [l, previous, current, following];
        previous = current;
        current = following;
      }
      return best + top(before, at, after);
    }
    function listen(gate) {
      const length = Math.round(Math.ceil(0.01 * rate / period) * period);
      let [now, before] = [0, 0];
      for (let i = 1; i <= length; i++) {
        now += recent[time - i & MASK] ** 2;
        before += recent[time - i - length & MASK] ** 2;
      }
      const least = 10 ** (gate / 10) * length;
      const isOpen = time - lastLoud < HOLD * rate;
      loud = now > least && now > before / 2 ? loud + 1 : 0;
      if (isOpen ? now > least / 4 : loud * HOP >= LASTS * rate) lastLoud = time;
    }
    function noteFor(pitch2, { scale, target }) {
      if (target >= 0) return target + 12 * Math.round((pitch2 - target) / 12);
      let closest = 0;
      let distance = Infinity;
      for (let note = Math.floor(pitch2) - 6; note <= pitch2 + 7; note++) {
        if (!(scale >> (note % 12 + 12) % 12 & 1)) continue;
        const d = Math.abs(note - pitch2) - (note === goal ? 0.15 : 0);
        if (d < distance) [closest, distance] = [note, d];
      }
      return closest || pitch2;
    }
    function follow(atOnce) {
      let [re, im, energy] = [0, 0, 1e-9];
      const start = time - Math.round(period);
      for (let i = start; i < time; i++) {
        const e = recent[i & MASK] ** 2;
        re += e * Math.cos(2 * Math.PI * (i - start) / period);
        im += e * Math.sin(2 * Math.PI * (i - start) / period);
        energy += e;
      }
      const clear = Math.hypot(re, im) / energy;
      if (clear < 0.05) return;
      const off = start + Math.atan2(im, re) / (2 * Math.PI) * period - mark;
      mark += (off - Math.round(off / period) * period) * (atOnce ? 1 : 0.1 * clear);
    }
    const similar = (a, b) => a < 2 * b && b < 2 * a;
    function findVibrato(starts) {
      const second = rate / HOP;
      if (starts) {
        extreme = turnedAt = pitch;
        wobble = sure = swing = 0;
        turns = [-second, -second, -second];
        looks = extremeAt = 0;
      }
      trail[looks % trail.length] = pitch;
      if ((pitch - extreme) * direction >= 0) {
        extreme = pitch;
        extremeAt = looks;
      } else if (Math.abs(pitch - extreme) > 0.05) {
        swungBefore = swing;
        swing = Math.abs(extreme - turnedAt);
        turnedAt = extreme;
        turns = [turns[1], turns[2], extremeAt];
        direction = -direction;
        extreme = pitch;
        extremeAt = looks;
      }
      const [a, b, c] = turns;
      const [shortest, longest] = [second / 18, second / 7];
      let regular = Math.min(b - a, c - b) >= shortest && Math.max(b - a, c - b, (looks - c) / 1.3) <= longest;
      regular &&= similar(b - a, c - b) && similar(swing, swungBefore);
      if (regular) {
        let sum2 = 0;
        for (let i = 0; i < c - a; i++) sum2 += trail[(looks - i + trail.length) % trail.length];
        const off = pitch - sum2 / (c - a);
        if (Math.abs(off) < swing * 0.75 + 0.1) wobble = off;
        else {
          regular = false;
          turns = [-second, -second, -second];
        }
      }
      looks++;
      sure += ((regular ? 1 : 0) - sure) * (1 - Math.exp(-HOP / rate / 0.03));
      return sure * wobble;
    }
    function stepsFrom(note, { scale, harmony }) {
      let left = Math.abs(Math.round(harmony));
      let moved = 0;
      while (left > 0 && Math.abs(moved) < 12) {
        moved += Math.sign(harmony);
        if (scale >> ((Math.round(note) + moved) % 12 + 12) % 12 & 1) left--;
      }
      return moved;
    }
    function look(settings) {
      const smooth = 1 - Math.exp(-HOP / rate / 0.01);
      ratio2 += (2 ** (settings.formant / 12) - ratio2) * smooth;
      softness = 10 ** (-SOFTER * Math.max(0, interval + transposed) / 20);
      if (settings.gate > -100) listen(settings.gate);
      const found = findPeriod();
      if (!found) {
        if (++quiet > 2) {
          pitch = goal = sung = 0;
          shift *= 0.7;
          bent *= 0.7;
          interval *= 0.7;
          transposed *= 0.7;
        }
        return;
      }
      const starts = !pitch;
      quiet = 0;
      period = found;
      if (++sung * HOP >= SUNG * rate) lastSung = time;
      follow(starts);
      transposed += (settings.transpose - transposed) * (starts ? 1 : smooth);
      pitch = 69 + 12 * Math.log2(rate / found / 440);
      const vibrato = findVibrato(starts);
      bent = settings.vibrato < 0 ? 0 : vibrato * (settings.vibrato - 1);
      const middle = settings.vibrato < 0 ? pitch : pitch - vibrato;
      const note = noteFor(middle, settings);
      held = note === goal ? held + HOP / rate : 0;
      goal = note;
      const near = 1 / (1 + (Math.abs(goal - middle) * settings.flex / 0.15) ** 4);
      const wanted = (goal - middle) * settings.amount * near;
      const along = starts || settings.speed <= 0 ? 1 : 1 - Math.exp(-3 * HOP / rate / settings.speed);
      interval += (stepsFrom(goal, settings) - interval) * along;
      const speed = settings.speed + 0.3 * settings.humanize * Math.min(1, Math.max(0, (held - 0.1) / 0.3));
      shift += (wanted - shift) * (speed > 0 ? 1 - Math.exp(-3 * HOP / rate / speed) : 1);
    }
    function read(at) {
      const i = Math.floor(at);
      const t = at - i;
      const a = recent[i - 1 & MASK];
      const b = recent[i & MASK];
      const c = recent[i + 1 & MASK];
      const d = recent[i + 2 & MASK];
      return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    }
    function play() {
      const now = time - 1;
      while (next - period / ratio2 <= now) {
        const half = period / ratio2;
        if (now - (next - half) > half * 0.05 + 1) next = now + half;
        const at = next - half;
        const apart = period / 2 ** ((shift + bent + interval + transposed) / 12);
        const latest = at - 3 - 2 * Math.max(0, period - half) + period;
        mark += Math.floor((latest - mark) / period) * period;
        const grain = grains.find((g) => !g.on);
        if (grain) {
          grain.on = true;
          grain.from = mark - period;
          grain.at = at;
          grain.half = half;
          grain.ratio = ratio2;
          grain.blend = Math.min(1, Math.max(0, 2 * (period / apart - 1))) * (1 - (latest - mark) / period);
          grain.back = period;
          grain.gain = Math.sqrt(apart / half);
        }
        next += apart;
      }
      let sum2 = 0;
      for (const grain of grains) {
        if (!grain.on) continue;
        const t = now - grain.at;
        if (t >= 2 * grain.half) {
          grain.on = false;
          continue;
        }
        const from = grain.from + t * grain.ratio;
        let x = read(from);
        if (grain.blend) x += (read(from - grain.back) - x) * grain.blend;
        sum2 += grain.gain * 0.5 * (1 - Math.cos(Math.PI * t / grain.half)) * x;
      }
      low += (sum2 - low) * SOFT;
      return low + (sum2 - low) * softness;
    }
    return { process, pitch: () => pitch, goal: () => goal };
  }

  // src/mixer/live-tuner.ts
  var CONTROLS = [
    "autotune",
    "tunescale",
    "tunespeed",
    "tunehumanize",
    "tuneflex",
    "tunevibrato",
    "tunebreath",
    "tunegate",
    "tuneharmony",
    "tunetranspose",
    "formant"
  ];
  var ANY_NOTE = 4095;
  var NAMES = {
    amount: 0,
    speed: 0,
    humanize: 0,
    flex: 0,
    vibrato: -1,
    breath: 1,
    gate: -100,
    harmony: 0,
    scale: ANY_NOTE,
    target: -1,
    transpose: 0,
    formant: 0
  };
  var CODE = `
const createCorrector = ${createCorrector.toString()}
registerProcessor(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(
    Object.entries(NAMES).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: "k-rate" }))
  )}
  constructor() {
    super()
    this.corrector = createCorrector(sampleRate)
    this.settings = {}
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], parameters) {
    for (const name in parameters) this.settings[name] = parameters[name][0]
    this.corrector.process(input[0], output[0], this.settings)
    return !this.stopped
  }
})`;
  var NAME = "live-tuner-" + [...CODE].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7).toString(36);
  var IDLE = 10;
  function createLiveTuner({ rt, L, audio }) {
    if (globalThis.registerControl) CONTROLS.forEach((name) => globalThis.registerControl(name));
    rt.onCleanup(() => CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name)));
    const remove = (key) => {
      const node = L.tuners?.get(key)?.node;
      try {
        if (node) L.gain?.disconnect(node);
      } catch (_) {
      }
      node?.port.postMessage("stop");
      node?.disconnect();
      L.tuners?.delete(key);
    };
    const release = () => {
      L.tuners?.forEach((_, key) => remove(key));
      L.tuners = null;
    };
    const attach = async () => {
      const { gain } = L;
      if (!gain?.context.audioWorklet) return;
      try {
        new AudioWorkletNode(gain.context, NAME).port.postMessage("stop");
      } catch (_) {
        const code = `const NAME = '${NAME}'` + CODE;
        const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        await gain.context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
        if (L.gain !== gain) return;
      }
      release();
      L.tuners = /* @__PURE__ */ new Map();
    };
    const tunerFor = (key, { context }) => {
      const tuners = L.tuners;
      if (!tuners.has(key)) {
        const node = new AudioWorkletNode(context, NAME, {
          outputChannelCount: [1],
          channelCount: 1,
          channelCountMode: "explicit"
        });
        audio.nativeConnect.call(L.gain, node);
        tuners.set(key, { node, until: 0 });
      }
      return tuners.get(key);
    };
    const scales = /* @__PURE__ */ new Map();
    const notesOf = (scale) => {
      if (scale === void 0) return ANY_NOTE;
      const name = [scale].flat(9).join(":").replaceAll(" ", ":");
      if (!scales.has(name)) {
        const steps = Array.from({ length: 12 }, (_, i) => reify(i).scale?.(name).queryArc(0, 1)[0]?.value);
        const notes = steps.map((v) => typeof v === "string" ? globalThis.noteToMidi?.(v) : void 0);
        scales.set(
          name,
          notes.reduce((bits, note) => note === void 0 ? bits : bits | 1 << note % 12, 0)
        );
      }
      return scales.get(name) || ANY_NOTE;
    };
    const share = (v) => Math.min(1, Math.max(0, Number(v ?? 0)));
    const octave = (v) => Math.min(12, Math.max(-12, Number(v ?? 0)));
    const targetOf = ({ note, freq }) => {
      if (typeof freq === "number") return 69 + 12 * Math.log2(freq / 440);
      const midi = typeof note === "string" ? globalThis.noteToMidi?.(note) : note;
      return typeof midi === "number" ? midi : NAMES.target;
    };
    return {
      attach,
      release,
      // where a note takes the input from, set to what the note asks for. `n` counts the notes of a chord.
      inputFor(v, n, time) {
        const { gain, tuners } = L;
        if (!gain || !tuners || !isTuned(v)) return gain;
        const { currentTime } = gain.context;
        tuners.forEach(({ until }, key) => until + IDLE < currentTime && remove(key));
        const tuner = tunerFor(`${v.orbit}:${n}`, gain);
        tuner.until = Math.max(tuner.until, time + Number(v.duration ?? Infinity));
        const settings = {
          amount: share(v.autotune ?? (v.tunescale === void 0 ? NAMES.amount : 1)),
          // a scale turns it on
          speed: Math.max(0, Number(v.tunespeed ?? NAMES.speed)),
          humanize: share(v.tunehumanize),
          flex: share(v.tuneflex),
          vibrato: v.tunevibrato === void 0 ? NAMES.vibrato : Math.min(3, Math.max(0, Number(v.tunevibrato))),
          gate: Math.min(0, Math.max(NAMES.gate, Number(v.tunegate ?? NAMES.gate))),
          harmony: Number(v.tuneharmony ?? NAMES.harmony),
          breath: share(v.tunebreath ?? NAMES.breath),
          scale: notesOf(v.tunescale),
          target: targetOf(v),
          transpose: octave(v.tunetranspose),
          formant: octave(v.formant)
        };
        Object.entries(settings).forEach(([name, value]) => tuner.node.parameters.get(name).setValueAtTime(value, time));
        return tuner.node;
      }
    };
  }

  // src/mixer/live-input.ts
  function createLiveInput({
    rt,
    M,
    mixer,
    prefs,
    audio
  }) {
    const FADE = 5e-3;
    const L = globalThis.__mixerLive ??= { stream: null, source: null, gain: null };
    const tuner = createLiveTuner({ rt, L, audio });
    const addTuner = () => tuner.attach().catch((err) => console.warn("live input: no pitch correction:", err));
    let starting = null;
    const latest = /* @__PURE__ */ new Map();
    const ctxOf = () => audioController()?.audioContext;
    const running = () => !!L.stream?.active && L.gain?.context === ctxOf();
    const fade = (voice, when) => {
      if (voice.done) return;
      const ctx = voice.tap.context;
      const end = Math.max(ctx.currentTime, Math.min(voice.end, when));
      voice.end = end;
      voice.tap.gain.cancelScheduledValues(end);
      voice.tap.gain.setTargetAtTime(0, end, FADE);
      clearTimeout(voice.timer);
      voice.timer = setTimeout(
        () => {
          voice.done = true;
          try {
            voice.from.disconnect(voice.tap);
          } catch (_) {
          }
          try {
            voice.tap.disconnect();
          } catch (_) {
          }
          voice.onended?.();
        },
        (end - ctx.currentTime) * 1e3 + 100
      );
    };
    const trigger = (time, value, onended) => {
      const v = isControls(value) ? value : {};
      let chord = latest.get(v.orbit);
      const before = chord;
      if (!chord || Math.abs(chord.time - time) > 1e-3) chord = { time, voices: [] };
      const from = tuner.inputFor(v, chord.voices.length, time);
      if (!from) return;
      const ctx = from.context;
      const tap = ctx.createGain();
      tap.gain.value = 0;
      tap.gain.setValueAtTime(0, time);
      tap.gain.linearRampToValueAtTime(1, time + FADE);
      audio.nativeConnect.call(from, tap);
      const voice = { tap, from, end: Infinity, done: false, timer: void 0, onended };
      if (before !== chord) before?.voices.forEach((other) => fade(other, time));
      chord.voices.push(voice);
      latest.set(v.orbit, chord);
      if (typeof v.duration === "number") fade(voice, time + v.duration);
      return {
        node: tap,
        nodes: { liveInput: tap },
        stop: (when) => fade(voice, when ?? ctx.currentTime)
      };
    };
    const release = () => {
      tuner.release();
      try {
        L.source?.disconnect();
      } catch (_) {
      }
      try {
        L.gain?.disconnect();
      } catch (_) {
      }
      L.stream?.getTracks().forEach((t) => t.stop());
      L.stream = L.source = L.gain = null;
      latest.clear();
    };
    const start = (deviceId) => {
      if (starting) return starting;
      if (running() && !deviceId) return Promise.resolve();
      starting = (async () => {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("getUserMedia is unavailable");
        const ctx = ctxOf();
        if (!ctx) throw new Error("the superdough audio controller is not ready");
        release();
        if (ctx.state === "suspended") await ctx.resume();
        L.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            latency: 0,
            // the shortest that the device can do
            ...deviceId ? { deviceId: { exact: deviceId } } : {}
          },
          video: false
        });
        const source = ctx.createMediaStreamSource(L.stream);
        L.source = source;
        L.gain = ctx.createGain();
        L.gain.gain.value = boost();
        audio.nativeConnect.call(source, L.gain);
        await addTuner();
      })().catch((err) => {
        release();
        throw err;
      }).finally(() => {
        starting = null;
      });
      return starting;
    };
    const remember = (on) => {
      M.mic = on;
      prefs.save();
    };
    const boost = () => 10 ** (M.micBoost / 20);
    const setBoost = (dB) => {
      if (!Number.isFinite(dB)) return console.warn("live input: the boost has to be a number, in dB");
      M.micBoost = Math.min(40, Math.max(-40, dB));
      prefs.save();
      L.gain?.gain.setTargetAtTime(boost(), L.gain.context.currentTime, 0.02);
    };
    const turnOn = (deviceId) => start(deviceId).then(() => remember(true));
    const turnOff = () => {
      release();
      remember(false);
    };
    if (running()) addTuner();
    registerSound("liveinput", trigger, { type: "synth", prebake: true });
    mixer.liveInput = {
      start: turnOn,
      stop: turnOff,
      toggle: () => running() ? turnOff() : turnOn().catch((err) => console.warn("live input:", err)),
      setBoost,
      status: () => ({ running: running(), starting: !!starting, boost: M.micBoost }),
      devices: async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput").map((d) => ({ id: d.deviceId, label: d.label }))
    };
    rt.onCleanup(() => {
      if (!rt.reinstalling) release();
    });
    navigator.permissions?.query({ name: "microphone" }).then((p) => M.mic && p.state === "granted" ? start() : void 0).catch(() => {
    });
  }

  // src/mixer/tracks.ts
  function createTracks({
    M,
    mixer,
    store,
    mutes,
    audio,
    fills,
    evaluation,
    quantize
  }) {
    const { isMuted, flip } = mutes;
    const DUCK_KEYS = ["duckorbit", "duckattack", "duckdepth"];
    let anon = 0;
    evaluation.onStart(() => {
      anon = 0;
      M.tracks.length = 0;
    });
    let playing = [...M.tracks];
    evaluation.onSettled(() => playing = [...M.tracks]);
    evaluation.onFailed(() => M.tracks.splice(0, Infinity, ...playing));
    Object.defineProperty(mixer, "tracks", { get: () => M.tracks, enumerable: true, configurable: true });
    const mute = (pat) => pat.withHaps((haps, { controls }) => {
      if (controls?.cyclist)
        haps.forEach(({ value: v }) => {
          const key = isControls(v) && audio.trackOf(v);
          if (key) audio.uses(key, v.orbit);
        });
      return haps.map((h) => {
        const v = h.value;
        const key = isControls(v) && audio.trackOf(v);
        if (!key) return h;
        const mix = quantize.mixAt(h.whole?.begin ?? h.part.begin, controls);
        if (!isMuted(key, mix)) return h;
        const rest = { ...v };
        if (v.duckorbit !== void 0) DUCK_KEYS.forEach((d) => delete rest[d]);
        if (!audio.covered(key) || audio.tracksOn(v.orbit).some((k) => !isMuted(k, mix))) rest.gain = 0;
        return h.withValue(() => rest);
      });
    });
    const parseId = (id) => {
      if (typeof id !== "string") return { name: id, mark: null };
      if (id.startsWith("_")) return { name: id.slice(1), mark: "mute" };
      if (id.endsWith("_")) return { name: id.slice(0, -1), mark: "mute" };
      if (id.startsWith("S$")) return { name: id.slice(1), mark: "solo" };
      return { name: id, mark: null };
    };
    const applyMark = (key, mark) => {
      if ((M.marks[key] ?? null) === mark) return;
      M.marks[key] = mark;
      store.declare((s) => {
        flip(s.muted, key, mark === "mute");
        flip(s.soloed, key, mark === "solo");
      });
    };
    const wrap = (register) => function(id) {
      const { name, mark } = parseId(id);
      const anonymous = name === void 0 || name === "" || name === "$";
      const key = anonymous ? "$" + anon++ : String(name);
      audio.forget(key);
      fills.declare(key);
      if (!M.tracks.includes(key)) M.tracks.push(key);
      applyMark(key, mark);
      return register.call(quantize.track(audio.tag(fills.apply(this, key), key)), anonymous ? "$" : name);
    };
    evaluation.hookP(wrap);
    return { mute };
  }

  // src/mixer/actions.ts
  function createActions({
    M,
    mixer,
    store,
    mutes,
    session,
    knobs,
    fills,
    quantize
  }) {
    const { prepared, queueing, launch } = session;
    const momentary = () => M.mode === "momentary";
    const change = (now, queue) => {
      quantize.land();
      if (!queueing()) return now();
      queue();
      if (!prepared()) launch();
    };
    const edit = (fn) => change(
      () => store.edit(fn),
      () => store.queue(fn)
    );
    const goTo = (queue) => change(() => store.now(queue), queue);
    return {
      // mute or solo track n, 1 = first
      track(n, kind, source) {
        const key = mutes.resolve(n);
        if (!key) return;
        if (momentary()) mutes.hold(source, [key], kind === "soloed" ? "solo" : void 0);
        else edit((s) => mutes.flip(s[kind], key));
      },
      clear(kind) {
        if (!momentary()) edit((s) => s[kind].clear());
      },
      muteAll(source) {
        if (momentary()) mutes.hold(source, M.tracks, "mute");
        else
          edit((s) => {
            s.soloed.clear();
            M.tracks.forEach((k) => s.muted.add(k));
          });
      },
      recallScene: (n) => goTo(() => store.queueScene(n)),
      revert: () => goTo(store.queueRevert),
      restore: () => goTo(store.queueRestore),
      cancel() {
        quantize.land();
        store.cancel();
      },
      fill: { press: fills.press, release: fills.release, cancel: fills.cancel },
      // the nth knob in display order, 1 = first
      selectKnob(n) {
        const name = knobs.order()[n - 1];
        if (name) M.selected = name;
      },
      snapKnob() {
        const name = knobs.selected();
        if (name) mixer.set(name, knobs.saved(name));
      },
      // a key or pad was let go
      release: mutes.release,
      // the end of a gesture, such as letting go of alt: prepared changes are complete
      finish() {
        mutes.releaseAll();
        launch();
      },
      // the gesture was interrupted: drop what it prepared, but what waits for a boundary still lands
      abandon() {
        mutes.releaseAll();
        if (M.staged?.at === null) store.cancel();
      }
    };
  }

  // src/mixer/keyboard.ts
  function createKeyboard({
    rt,
    M,
    mixer,
    actions,
    knobs,
    quantize
  }) {
    const down = /* @__PURE__ */ new Set();
    let held = 0;
    let shiftNow = false;
    let clearArm = false;
    const chord = (b) => "alt+" + b.label.toLowerCase();
    const clearReset = () => {
      clearArm = false;
    };
    const clearStep = () => {
      if (clearArm) {
        clearArm = false;
        mixer.clearScenes();
      } else clearArm = true;
    };
    const kindOf = (e) => e.shiftKey ? "soloed" : "muted";
    const DIGIT = {
      label: "1-9",
      doc: "mute a track · +Shift solo · 0 clears · momentary mode: hold the key",
      run: (n, e) => n === 0 ? actions.clear(kindOf(e)) : actions.track(n, kindOf(e), e.code)
    };
    const ARMS = [
      {
        code: "KeyQ",
        label: "Q",
        doc: "scenes: +1-9 recall · +Shift store · +Delete clear (twice = all)",
        hint: () => clearArm ? "<b>CLEAR</b> press 1-9 · delete again: ALL scenes" : `<b>${shiftNow ? "STORE" : "RECALL"}</b> press 1-9`,
        digit(n, e) {
          if (clearArm) {
            clearArm = false;
            return mixer.clearScene(n);
          }
          if (n === 0) return;
          if (e.shiftKey) mixer.storeScene(n);
          else actions.recallScene(n);
        },
        keys: { Backspace: clearStep, Delete: clearStep },
        queued: () => M.staged?.scene ? "scene " + M.staged.scene : null,
        up: clearReset,
        reset: clearReset,
        stray: clearReset
        // any other key cancels a pending clear
      },
      {
        code: "KeyT",
        label: "T",
        doc: "tracks 10-18: +1-9 mutes · +Shift solo · momentary mode: hold the key",
        hint: () => "<b>TRACKS 10-18</b> press 1-9",
        digit(n, e) {
          if (n > 0) actions.track(n + 9, kindOf(e), e.code);
        }
      },
      {
        code: "KeyF",
        label: "F",
        doc: "fill: tap = one-shot, hold = continuous",
        hint: () => "<b>FILL</b> tap = one-shot · hold = continuous",
        down: actions.fill.press,
        up: actions.fill.release,
        reset: actions.fill.cancel
      },
      {
        code: "KeyK",
        label: "K",
        doc: "knobs: +1-9 select",
        hint: () => "<b>KNOB</b> press 1-9",
        digit: (n) => actions.selectKnob(n)
      },
      { code: "Slash", label: "/", doc: "hold to show this help", hint: () => "<b>HELP</b>" }
    ];
    const MODE_KEYS = { KeyI: "immediate", KeyP: "prepared", KeyM: "momentary" };
    const KEYS = {
      KeyR: {
        label: "R",
        doc: "revert to the active scene · +Shift restore",
        run: (e) => e.shiftKey ? actions.restore() : actions.revert(),
        queued() {
          const s = M.staged;
          return s?.params && !s.scene ? s.restore ? "restore" : "revert" : null;
        }
      },
      KeyS: {
        label: "S",
        doc: "save into the active scene",
        run: () => mixer.save()
        // never queued: it saves what you hear
      },
      KeyG: { label: "G", doc: "cycle the fill grid", run: () => mixer.cycleFillGrid() },
      KeyZ: {
        label: "Z",
        doc: "undo the last scene clear",
        run: () => mixer.undoClear(),
        toast() {
          const u = M.sceneUndo;
          return u && u.bank === M.bankId && performance.now() - M.clearedAt < 2e3 ? u.what + " cleared · " + chord(KEYS.KeyZ) + " to undo" : null;
        }
      },
      Tab: { label: "Tab", doc: "cycle mode", run: () => mixer.cycleMode() },
      Escape: { label: "Esc", doc: "cancel queued changes", run: actions.cancel },
      Backspace: {
        label: "Backspace",
        doc: "snap the selected knob to its saved value",
        run: actions.snapKnob
      },
      Period: {
        label: ".",
        doc: "mute everything",
        run: (e) => actions.muteAll(e.code)
      },
      KeyB: {
        label: "B",
        doc: "launch quantization: changes land on every 1, 2, 4 or 8 cycles, or at once",
        run: () => mixer.cycleLaunchQuant()
      },
      KeyL: {
        label: "L",
        doc: 'toggle live input (the microphone, as s("liveinput"))',
        run: () => mixer.liveInput.toggle()
      },
      KeyH: { label: "H", doc: "hide / show the overlay", run: () => mixer.toggleOverlay() }
    };
    const modeKey = {
      label: "I P M",
      doc: "immediate / prepared / momentary mode",
      run: (e) => mixer.setMode(MODE_KEYS[e.code])
    };
    Object.keys(MODE_KEYS).forEach((c) => KEYS[c] = modeKey);
    const bracketKey = {
      label: "[ ]",
      doc: "previous / next knob",
      run: (e) => mixer.selectKnob(e.code === "BracketRight" ? 1 : -1)
    };
    KEYS.BracketLeft = KEYS.BracketRight = bracketKey;
    const nudgeKey = {
      label: "- =",
      doc: "nudge the selected knob · Ctrl = fine",
      repeat: true,
      run: (e) => {
        const k = knobs.selected();
        if (!k) return;
        held = e.repeat ? held + 1 : 0;
        const accel = 1 + Math.min(held / 8, 5);
        const step = (e.ctrlKey ? 2e-3 : 0.02) * accel;
        mixer.nudgePos(k, e.code === "Equal" ? step : -step);
      }
    };
    KEYS.Minus = KEYS.Equal = nudgeKey;
    const BINDINGS = [...ARMS, ...new Set(Object.values(KEYS))];
    const armedKeys = () => ARMS.filter((a) => down.has(a.code));
    const resolveKey = (e) => {
      const digit = /^Digit(\d)$/.exec(e.code);
      const arms = armedKeys();
      if (digit) {
        const n = +digit[1];
        const owner = arms.find((a) => a.digit);
        return { owner, fn: () => owner ? owner.digit(n, e) : DIGIT.run(n, e) };
      }
      const arm = ARMS.find((a) => a.code === e.code);
      if (arm)
        return {
          owner: arm,
          fn: () => {
            down.add(arm.code);
            arm.down?.();
          }
        };
      for (const a of arms) if (a.keys?.[e.code]) return { owner: a, fn: a.keys[e.code] };
      const k = KEYS[e.code];
      return k && { fn: () => k.run(e), repeat: k.repeat };
    };
    const MODIFIERS = /* @__PURE__ */ new Set(["Alt", "Shift", "Control", "Meta"]);
    const onKeyDown = (e) => {
      shiftNow = e.shiftKey;
      if (!e.altKey) {
        down.clear();
        ARMS.forEach((a) => a.reset?.());
        return;
      }
      const hit = resolveKey(e);
      if (!MODIFIERS.has(e.key)) armedKeys().forEach((a) => a !== hit?.owner && a.stray?.());
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat || hit.repeat) hit.fn();
    };
    const onKeyUp = (e) => {
      shiftNow = e.shiftKey;
      const arm = ARMS.find((a) => a.code === e.code);
      if (arm && down.delete(e.code)) arm.up?.();
      actions.release(e.code);
      if (e.key === "Alt") {
        armedKeys().forEach((a) => a.up?.());
        down.clear();
        ARMS.forEach((a) => a.reset?.());
        actions.finish();
      }
    };
    const onBlur = () => {
      down.clear();
      shiftNow = false;
      ARMS.forEach((a) => a.reset?.());
      actions.abandon();
    };
    const guard = (fn) => (e) => {
      try {
        fn(e);
      } catch (err) {
        console.warn("mixer key handler:", err);
      }
    };
    rt.listen("keydown", guard(onKeyDown), true);
    rt.listen("keyup", guard(onKeyUp), true);
    rt.listen("blur", onBlur, false);
    const hint = () => {
      const queued = BINDINGS.map((b) => b.queued?.()).filter(Boolean);
      const armed = armedKeys()[0]?.hint();
      if (M.staged) {
        const wait = quantize.remaining();
        if (wait !== null) return [armed, `<b>LANDS in ${wait.toFixed(1)}</b>`, ...queued].filter(Boolean).join(" · ");
        return ["<b>RELEASE to apply</b>", ...queued].join(" · ");
      }
      for (const b of BINDINGS) {
        const t = b.toast?.();
        if (t) return t;
      }
      return armed ?? "";
    };
    return { BINDINGS, DIGIT, hint, helpShown: () => down.has("Slash") };
  }

  // src/mixer/ui/shared.ts
  function createUi() {
    const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ESC[c]);
    const box = (css) => {
      const n = document.createElement("div");
      n.style.cssText = css;
      return n;
    };
    const setText = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    const htmlSetter = (el) => {
      let last = "";
      return (html) => {
        if (html === last) return;
        el.innerHTML = html;
        last = html;
      };
    };
    const refs = (el, ...names) => Object.fromEntries(names.map((name) => [name, el.querySelector(`[data-r=${name}]`)]));
    const mix = (hue, pct) => `color-mix(in srgb, ${hue} ${pct}%, var(--mx-bg))`;
    const CHANGED = "#e0b030";
    const STATUS = {
      on: { bg: mix("#2ecc71", 45), fg: "var(--mx-fg)" },
      mute: { bg: mix("#e74c3c", 45), fg: "var(--mx-fg)" },
      solo: { bg: mix("#f1c40f", 70), fg: "var(--mx-bg)" },
      // dark text on the bright yellow
      off: { bg: mix("var(--mx-fg)", 12), fg: "var(--mx-dim)" }
    };
    return { esc, box, setText, htmlSetter, refs, mix, CHANGED, STATUS };
  }

  // src/mixer/ui/theme-sync.ts
  function createThemeSync(el) {
    const readTheme = () => {
      const root = getComputedStyle(document.documentElement);
      const ed = document.querySelector(".cm-editor");
      const edStyle = ed && getComputedStyle(ed);
      const opaque = (c) => c && c !== "transparent" && c !== "rgba(0, 0, 0, 0)";
      const pick = (v, fallback) => root.getPropertyValue(v).trim() || fallback;
      return {
        bg: pick("--background", edStyle && opaque(edStyle.backgroundColor) ? edStyle.backgroundColor : "#222"),
        fg: pick("--foreground", edStyle?.color || "#ddd"),
        dim: pick("--gutterForeground", "#888"),
        accent: pick("--selection", "#555"),
        font: getComputedStyle(document.querySelector(".cm-content") || ed || document.body).fontFamily || "monospace"
      };
    };
    let last = "";
    return () => {
      const t = readTheme();
      const sig = Object.values(t).join("|");
      if (sig === last) return;
      last = sig;
      for (const k in t) el.style.setProperty("--mx-" + k, t[k]);
    };
  }

  // src/mixer/ui/track-grid.ts
  function createTrackGrid({ ui, M, mutes, fills }) {
    const { esc, mix, STATUS, CHANGED } = ui;
    const COLS = 9;
    const CELL = "box-sizing:border-box; border-radius:4px; text-align:center;";
    const CLIP = "overflow:hidden; white-space:nowrap; text-overflow:ellipsis;";
    const el = ui.box("");
    const setHtml = ui.htmlSetter(el);
    const trackLabel = (i) => i < 9 ? String(i + 1) : i < 18 ? `T${i - 8}` : "·";
    const trackCell = (k, i) => {
      const target = M.staged ?? M.live;
      const heard = mutes.status(k, M.live);
      const queued = mutes.status(k, target);
      const pending = heard !== queued;
      const dirty = target.muted.has(k) !== M.saved.muted.has(k) || target.soloed.has(k) !== M.saved.soloed.has(k);
      const name = `${trackLabel(i)} ${esc(k)}${dirty ? ` <span style="color:${CHANGED}">•</span>` : ""}`;
      const line2 = pending ? `${heard} → ${queued}` : fills.fillSeen.has(k) ? fills.label(k) : "&nbsp;";
      return `
      <div style="
        ${CELL} padding:4px; overflow:hidden;
        background:${STATUS[heard].bg}; color:${STATUS[heard].fg};
        outline:${pending ? "2px dashed var(--mx-fg)" : "2px solid transparent"};
      ">
        <div style="${CLIP} font-weight:bold">${name}</div>
        <div style="${CLIP} font-size:10px">${line2}</div>
      </div>`;
    };
    const emptyCell = (i) => `
      <div style="
        ${CELL} padding:3px; font-weight:bold; color:var(--mx-dim);
        background:${mix("var(--mx-fg)", 8)}; border:1px solid ${mix("var(--mx-fg)", 22)};
      ">${trackLabel(i)}</div>`;
    const render = () => {
      const n = M.tracks.length;
      const cols = Math.max(1, Math.min(COLS, n));
      const empty = (cols - n % cols) % cols;
      setHtml(`
      <div style="display:grid; grid-template-columns:repeat(${cols},72px); gap:6px">
        ${M.tracks.map(trackCell).join("")}
        ${Array.from({ length: empty }, (_, j) => emptyCell(n + j)).join("")}
      </div>`);
    };
    return { el, render, trackLabel };
  }

  // src/mixer/ui/scene-slots.ts
  function createSceneSlots({ ui, M }) {
    const el = ui.box("display:flex; gap:4px; justify-content:flex-end; align-items:center; color:var(--mx-dim);");
    const setHtml = ui.htmlSetter(el);
    const slot = (i) => {
      const filled = !!M.scenes[i];
      const outline = M.staged?.scene === i ? "2px dashed var(--mx-fg)" : i === M.scene ? "2px solid var(--mx-fg)" : "2px solid transparent";
      return `
      <span style="
        width:18px; padding:2px 0; border-radius:3px; text-align:center;
        background:${filled ? ui.mix("var(--mx-fg)", 30) : "transparent"};
        color:${filled ? "var(--mx-fg)" : "var(--mx-dim)"};
        outline:${outline};
      ">${i}</span>`;
    };
    const render = () => {
      const used = Object.keys(M.scenes).map(Number);
      const n = Math.min(9, Math.max(4, M.scene, ...used));
      setHtml(`scene ${Array.from({ length: n }, (_, i) => slot(i + 1)).join("")}`);
    };
    return { el, render };
  }

  // src/mixer/ui/mode-line.ts
  function createModeLine({
    ui,
    M,
    mixer,
    fills,
    keyboard
  }) {
    const el = ui.box(`
    display:flex; justify-content:flex-end; align-items:center; gap:12px;
    height:22px; white-space:nowrap; color:var(--mx-dim);
  `);
    const setHtml = ui.htmlSetter(el);
    const render = () => {
      const grid = M.fillQuant === "step" ? `1/${M.fillSteps}` : "cycle";
      const fill = M.tracks.some((k) => fills.fillSeen.has(k)) ? `fill ${grid}` : "";
      const launch = M.launchQuant ? `launch ${M.launchQuant}` : "";
      const mic = mixer.liveInput?.status().running ? "● mic" : "";
      const restore = M.prev ? "⟲" : "";
      const modeCss = M.mode === "immediate" ? "" : "color:var(--mx-fg); font-weight:500;";
      const hint = keyboard.hint();
      setHtml(`
      ${hint && `<span style="color:var(--mx-fg)">${hint}</span>`}
      <span style="display:flex; gap:10px; align-items:center; flex:none">
        <span style="width:5ch; color:#e74c3c">${mic}</span>
        <span style="width:2ch; text-align:center" title="Alt+Shift+R restores">${restore}</span>
        <span style="min-width:10ch; text-align:right; color:var(--mx-fg)">${launch}</span>
        <span style="min-width:10ch; text-align:right">${fill}</span>
        <span style="min-width:16ch; text-align:right; ${modeCss}">-- ${M.mode.toUpperCase()} --</span>
      </span>`);
    };
    return { el, render };
  }

  // src/mixer/ui/help-panel.ts
  function createHelpPanel({ ui, keyboard }) {
    const { esc, mix } = ui;
    const el = ui.box(`
    display:none; grid-template-columns:auto 1fr; gap:3px 14px; text-align:left; padding:8px 12px;
    border-radius:8px; color:var(--mx-fg);
    background:${mix("var(--mx-fg)", 12)}; border:1px solid ${mix("var(--mx-fg)", 22)};
  `);
    const row = (b) => `
    <b style="font-weight:500">${esc(b.label)}</b>
    <span>${esc(b.doc)}</span>`;
    el.innerHTML = `
    <div style="grid-column:1/3; color:var(--mx-dim)">every shortcut is alt + …</div>
    ${[keyboard.DIGIT, ...keyboard.BINDINGS].map(row).join("")}`;
    let shown = false;
    const render = () => {
      const on = keyboard.helpShown();
      if (on === shown) return;
      shown = on;
      el.style.display = on ? "grid" : "none";
    };
    return { el, render };
  }

  // src/mixer/ui/dials.ts
  function createDials({ ui, M, mixer, knobs }) {
    const { short, def, live, saved, toPos, fromPos, valIn: valIn2, clamp01: clamp012 } = knobs;
    const { box, refs, setText, esc, mix, CHANGED } = ui;
    const CELL = `
    display:flex; flex-direction:column; align-items:center; gap:2px;
    padding:4px 2px; width:58px;`;
    const LABEL = "font-size:10px; max-width:58px; overflow:hidden; text-overflow:ellipsis;";
    const DIAL = "position:relative; width:36px; height:36px; border-radius:50%; box-sizing:border-box;";
    const NEEDLE = `
    position:absolute; left:calc(50% - 1px); top:3px; width:2px; height:15px;
    transform-origin:1px 15px; border-radius:1px;`;
    const fmt = (v) => Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 100) / 100);
    const point = (needle, pos) => {
      needle.style.transform = `rotate(${(pos * 2 - 1) * 135}deg)`;
    };
    const makeDraggable = (dial, name) => {
      let drag = null;
      const end = () => {
        drag = null;
      };
      dial.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        dial.setPointerCapture(e.pointerId);
        M.selected = name;
        drag = { y: e.clientY, p: toPos(name, live(name)) };
      });
      dial.addEventListener("pointermove", (e) => {
        if (!(e.buttons & 1)) end();
        if (!drag || !M.knobs[name]) return;
        const sens = e.shiftKey ? 1500 : 150;
        mixer.set(name, fromPos(name, clamp012(drag.p + (drag.y - e.clientY) / sens)));
      });
      dial.addEventListener("pointerup", end);
      dial.addEventListener("pointercancel", end);
      dial.addEventListener("dblclick", () => mixer.set(name, saved(name)));
    };
    const knob = (name) => {
      const el = box(`${CELL} color:var(--mx-fg); border-radius:4px;`);
      el.innerHTML = `
      <div data-r="label" style="${LABEL} color:var(--mx-dim)">${esc(name)}</div>
      <div data-r="dial" style="
        ${DIAL} background:${mix("var(--mx-fg)", 8)}; border:2px solid var(--mx-dim);
        cursor:ns-resize; touch-action:none;
      ">
        <div data-r="ghost" style="${NEEDLE} background:var(--mx-dim); opacity:0"></div>
        <div data-r="needle" style="${NEEDLE} background:var(--mx-fg)"></div>
      </div>
      <div data-r="val" style="font-weight:bold"></div>
      <div data-r="was" style="
        font-size:10px; color:${CHANGED}; height:12px;
        white-space:nowrap; max-width:100%; overflow:hidden; text-overflow:ellipsis;
      "></div>`;
      const r = refs(el, "label", "dial", "ghost", "needle", "val", "was");
      makeDraggable(r.dial, name);
      const render = ({ index, selected }) => {
        const now = live(name);
        const was = saved(name);
        const target = M.staged?.params ? M.staged.params[name] ?? def(name) : now;
        const pending = target !== now;
        const dirty = now !== was;
        el.style.outline = selected ? "1px solid var(--mx-fg)" : "1px solid transparent";
        point(r.needle, toPos(name, now));
        point(r.ghost, toPos(name, pending ? target : was));
        r.ghost.style.opacity = dirty || pending ? "0.9" : "0";
        r.dial.style.borderColor = dirty || pending ? CHANGED : "var(--mx-dim)";
        r.dial.style.borderStyle = pending ? "dashed" : "solid";
        setText(r.label, index < 9 ? `${index + 1} ${short(name)}` : short(name));
        setText(r.val, fmt(now));
        setText(r.was, pending ? `→ ${fmt(target)}` : dirty ? `was ${fmt(was)}` : "");
      };
      return { el, render };
    };
    const follower = () => {
      const el = box(`${CELL} color:var(--mx-dim); opacity:.55; pointer-events:none;`);
      el.innerHTML = `
      <div data-r="label" style="${LABEL} white-space:nowrap"></div>
      <div style="${DIAL} border:2px dashed var(--mx-dim)">
        <div data-r="needle" style="${NEEDLE} background:var(--mx-dim)"></div>
      </div>
      <div data-r="val" style="font-weight:bold"></div>
      <div style="height:12px"></div>`;
      const r = refs(el, "label", "needle", "val");
      const render = ({ link }) => {
        const hasLeader = !!M.knobs[link.leader];
        const pos = hasLeader ? toPos(link.leader, live(link.leader)) : 0;
        point(r.needle, pos);
        setText(r.label, `↳ ${link.label}`);
        setText(r.val, hasLeader ? fmt(valIn2(link, pos)) : "?");
      };
      return { el, render };
    };
    return { knob, follower };
  }

  // src/mixer/ui/knob-group.ts
  function createKnobGroup({
    ui,
    M,
    mutes,
    knobs,
    trackLabel,
    group
  }) {
    const { box, mix, setText, STATUS } = ui;
    const el = box(`
    background:${mix("var(--mx-fg)", 12)}; border:1px solid ${mix("var(--mx-fg)", 22)};
    border-radius:8px; padding:4px 4px 6px;
  `);
    const head = box(`
    font-size:11px; font-weight:bold; text-align:center; padding:2px 6px; border-radius:4px;
    margin-bottom:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
  `);
    const inner = box("display:flex; gap:2px;");
    el.append(head, inner);
    const render = () => {
      const track = knobs.trackOf(group);
      const st = track ? mutes.status(track, M.live) : null;
      setText(head, group === null ? "global" : track ? `${trackLabel(M.tracks.indexOf(track))} ${group}` : group);
      head.style.background = st ? STATUS[st].bg : "transparent";
      head.style.color = st ? STATUS[st].fg : "var(--mx-dim)";
      el.style.opacity = st === "mute" || st === "off" ? "0.4" : "1";
    };
    return { el, render, place: (els) => els.forEach((n) => inner.appendChild(n)) };
  }

  // src/mixer/ui/knob-panel.ts
  function createKnobPanel({
    ui,
    M,
    mixer,
    mutes,
    knobs,
    trackLabel
  }) {
    const dials = createDials({ ui, M, mixer, knobs });
    const el = ui.box(`
    display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end;
    pointer-events:auto; user-select:none;
  `);
    const knobDials = /* @__PURE__ */ new Map();
    const followerDials = /* @__PURE__ */ new Map();
    const knobGroups = /* @__PURE__ */ new Map();
    const ensure = (map, key, make) => {
      const existing = map.get(key);
      if (existing) return existing;
      const made = make();
      map.set(key, made);
      return made;
    };
    const prune = (map, keep) => map.forEach((c, key) => {
      if (keep.has(key)) return;
      c.el.remove();
      map.delete(key);
    });
    const layoutNow = () => {
      const byLeader = /* @__PURE__ */ new Map();
      M.links.forEach((l) => byLeader.set(l.leader, [...byLeader.get(l.leader) ?? [], l]));
      const followers = (leader) => (byLeader.get(leader) ?? []).map((link, i) => {
        const key = `f:${leader}#${i}`;
        return {
          key,
          draw() {
            const dial = ensure(followerDials, key, dials.follower);
            dial.render({ link });
            return dial.el;
          }
        };
      });
      const selected = knobs.selected();
      let count = 0;
      const knob = (name) => {
        const key = `k:${name}`;
        const index = count++;
        return {
          key,
          draw() {
            const dial = ensure(knobDials, key, () => dials.knob(name));
            dial.render({ index, selected: name === selected });
            return dial.el;
          }
        };
      };
      const layout = knobs.groups().map(({ group, names }) => ({ group, items: names.flatMap((name) => [knob(name), ...followers(name)]) }));
      const orphans = [...byLeader.keys()].filter((n) => !M.knobs[n]).flatMap(followers);
      if (orphans.length) {
        const global = layout.find((x) => x.group === null);
        if (global) global.items.push(...orphans);
        else layout.push({ group: null, items: orphans });
      }
      return layout;
    };
    let lastSig = "";
    const render = () => {
      const layout = layoutNow();
      const keys = new Set(layout.flatMap((x) => x.items.map((it) => it.key)));
      prune(knobDials, keys);
      prune(followerDials, keys);
      prune(knobGroups, new Set(layout.map((x) => x.group)));
      const drawn = layout.map(({ group, items }) => {
        const frame = ensure(knobGroups, group, () => createKnobGroup({ ui, M, mutes, knobs, trackLabel, group }));
        frame.render();
        return { frame, els: items.map((it) => it.draw()) };
      });
      const sig = JSON.stringify(layout.map((x) => [x.group, x.items.map((it) => it.key)]));
      if (sig === lastSig) return;
      lastSig = sig;
      drawn.forEach(({ frame, els }) => {
        frame.place(els);
        el.appendChild(frame.el);
      });
    };
    return { el, render };
  }

  // src/mixer/ui/overlay.ts
  function createOverlay({
    rt,
    M,
    mixer,
    prefs,
    mutes,
    knobs,
    keyboard,
    fills
  }) {
    const ui = createUi();
    const tracks = createTrackGrid({ ui, M, mutes, fills });
    const components = {
      help: createHelpPanel({ ui, keyboard }),
      knobs: createKnobPanel({ ui, M, mixer, mutes, knobs, trackLabel: tracks.trackLabel }),
      // group headers show track numbers
      tracks,
      scenes: createSceneSlots({ ui, M }),
      mode: createModeLine({ ui, M, mixer, fills, keyboard })
    };
    const overlay = ui.box(`
    position:absolute; z-index:11; right:12px; bottom:12px; max-width:calc(100% - 24px);
    display:flex; flex-direction:column; gap:6px; align-items:flex-end; pointer-events:none;
    font-size:12px; line-height:1.2; font-family:var(--mx-font,monospace);
  `);
    overlay.id = "mixer-overlay";
    overlay.append(...Object.values(components).map((c) => c.el));
    const host = codePane() ?? document.body;
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
      rt.onCleanup(() => host.style.position = "");
    }
    host.appendChild(overlay);
    rt.onCleanup(() => overlay.remove());
    const applyHidden = () => {
      overlay.style.display = M.hidden ? "none" : "flex";
    };
    applyHidden();
    mixer.toggleOverlay = () => {
      M.hidden = !M.hidden;
      applyHidden();
      prefs.save();
    };
    const warned = /* @__PURE__ */ new Set();
    const attempt = (name, fn) => {
      try {
        fn();
      } catch (err) {
        if (!warned.has(name)) console.warn(`mixer overlay, ${name}:`, err);
        warned.add(name);
      }
    };
    const syncTheme = createThemeSync(overlay);
    let raf = 0;
    let frame = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (M.hidden) return;
      if (frame++ % 30 === 0) attempt("theme", syncTheme);
      for (const name in components) attempt(name, components[name].render);
    };
    rt.onCleanup(() => cancelAnimationFrame(raf));
    draw();
  }

  // src/mixer/output-watch.ts
  var CHECK = 1e3;
  var TIMES = 3;
  var OFF = 0.1;
  var STEADY = 0.05;
  var CLOSED = 300;
  var PAUSE = 6e4;
  function createOutputWatch({ rt }) {
    let last;
    let speeds = [];
    let tried = false;
    let warned = false;
    let next = 0;
    let busy = false;
    const reopen = async (ctx) => {
      const sink = ctx.sinkId;
      await ctx.setSinkId({ type: "none" });
      await new Promise((resolve) => setTimeout(resolve, CLOSED));
      await ctx.setSinkId(typeof sink === "string" ? sink : "").catch(() => ctx.setSinkId(""));
    };
    const repair = async (ctx, speed) => {
      const problem = `mixer: the audio runs at ${speed.toFixed(2)} times its normal speed`;
      if (tried || performance.now() < next || !ctx.setSinkId || typeof ctx.sinkId === "object") {
        if (!warned) console.warn(problem + ". Reload the page if it sounds broken.");
        warned = true;
        return;
      }
      tried = busy = true;
      next = performance.now() + PAUSE;
      console.log(problem + ", so its output is opened again");
      try {
        await reopen(ctx);
      } catch (err) {
        console.warn("mixer: could not open the audio output again:", err);
      }
      busy = false;
    };
    const check = () => {
      const ctx = audioController()?.audioContext;
      const before = last;
      last = ctx?.state === "running" && !busy ? { ctx, audio: ctx.currentTime, real: performance.now() } : void 0;
      const elapsed = last && before?.ctx === ctx ? last.real - before.real : 0;
      if (!elapsed || elapsed > 2 * CHECK) return void (speeds = []);
      speeds = [...speeds, (last.audio - before.audio) * 1e3 / elapsed].slice(-TIMES);
      if (speeds.length < TIMES) return;
      const off = speeds.filter((speed) => Math.abs(speed - 1) > OFF).length;
      if (!off) tried = warned = false;
      if (off < TIMES || Math.max(...speeds) - Math.min(...speeds) > STEADY) return;
      repair(ctx, speeds[TIMES - 1]);
      speeds = [];
    };
    const timer = setInterval(check, CHECK);
    rt.onCleanup(() => clearInterval(timer));
    return { speed: () => speeds.at(-1) };
  }

  // src/mixer/diagnostics.ts
  function createDiagnostics({
    rt,
    M,
    audio,
    output,
    mixer
  }) {
    mixer.diag = () => {
      const ctrl = audioController();
      const ctx = ctrl?.audioContext;
      return {
        orbits: ctrl ? Object.keys(ctrl.nodes).length : null,
        orbitOf: { ...M.orbitOf },
        freeOrbits: [...M.freeOrbits],
        gates: audio.gates.size,
        gateEntries: [...audio.gates.values()].map((e) => e.orbit + (e.dry ? " dry" : " send") + " g=" + e.g),
        tracks: M.tracks.length,
        bank: M.bankId,
        scene: M.scene,
        scenes: Object.keys(M.scenes),
        sampleRate: ctx?.sampleRate,
        state: ctx?.state,
        inputLatency: globalThis.__mixerLive?.stream?.getAudioTracks?.()[0]?.getSettings().latency,
        baseLatency: ctx?.baseLatency,
        outputLatency: ctx?.outputLatency,
        speed: output.speed(),
        // of the audio clock, normally 1
        underruns: ctx?.playbackStats?.underrunEvents,
        underrunSeconds: ctx?.playbackStats?.underrunDuration,
        connectPatched: AudioNode.prototype.connect !== audio.nativeConnect
      };
    };
    mixer.hardReset = () => {
      globalThis.__mixerCleanup?.();
      const shared = [
        "__mixerState",
        "__mixerOrbitsOf",
        "__mixerUsers",
        "__mixerGates",
        "__mixerFillSeen",
        "__mixerFillState",
        "__mixerFillKeys",
        "__mixerLive",
        "__mixerKnobSources"
      ];
      shared.forEach((k) => Reflect.deleteProperty(globalThis, k));
      console.log("mixer reset: re-evaluate the pattern, then the prebake");
    };
    mixer.check = () => {
      const ok = dependencies();
      const missing = Object.keys(ok).filter((k) => !ok[k]);
      if (missing.length) console.warn("mixer: missing Strudel dependencies:", missing.join(", "));
      return ok;
    };
    const checkTimer = setTimeout(mixer.check, 500);
    rt.onCleanup(() => clearTimeout(checkTimer));
  }

  // src/mixer/index.ts
  function installPerformanceMixer(rt) {
    const mixes = createMixes();
    const M = createState({ mixes });
    const store = createMixStore({ M, mixes });
    const mixer = globalThis.mixer = {};
    const prefs = createPrefs(M);
    const evaluation = createEvaluation({ rt });
    const quantize = createQuantize({ rt, M, mixer, store, prefs });
    const mutes = createMutes({ M, mixer, store, evaluation });
    const session = createSession({ M, mixer, store, mutes, prefs, quantize });
    createScenes({ M, mixer, mixes, store, evaluation });
    const audio = createAudio({ rt, M, mutes, evaluation, quantize });
    const liveKnobs = createLiveKnobs({ rt, M, quantize, audio });
    const knobs = createKnobs({ M, mixer, store, evaluation, quantize, liveKnobs });
    const fills = createFills({ rt, M, mixer, prefs, evaluation });
    createLiveInput({ rt, M, mixer, prefs, audio });
    const tracks = createTracks({ M, mixer, store, mutes, audio, fills, evaluation, quantize });
    evaluation.hookPlaying((pat) => liveKnobs.apply(tracks.mute(pat)));
    const actions = createActions({ M, mixer, store, mutes, session, knobs, fills, quantize });
    const keyboard = createKeyboard({ rt, M, mixer, actions, knobs, quantize });
    createOverlay({ rt, M, mixer, prefs, mutes, knobs, keyboard, fills });
    const output = createOutputWatch({ rt });
    createDiagnostics({ rt, M, audio, output, mixer });
  }

  // src/entries/mixer.ts
  installFeature("mixer", installPerformanceMixer);
})();
// mini-on
