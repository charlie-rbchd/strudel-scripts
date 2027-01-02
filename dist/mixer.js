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
      listen: (type, fn, capture2) => {
        window.addEventListener(type, fn, capture2);
        cleanups.push(() => window.removeEventListener(type, fn, capture2));
      }
    };
    const registry = globalThis;
    registry[key]?.(true);
    const cleanUp = (reinstall) => {
      ctx.reinstalling = !!reinstall;
      cleanups.splice(0).reverse().forEach((fn) => {
        try {
          fn();
        } catch (err) {
          console.warn(name + " cleanup:", err);
        }
      });
    };
    registry[key] = cleanUp;
    try {
      const own = setup(ctx);
      if (typeof own === "function") cleanups.push(own);
    } catch (err) {
      console.error(name + " could not start:", err);
      cleanUp();
    }
  }

  // src/shared/reference.ts
  var TAG = "strudel-scripts";
  var escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  var prose = (text) => escape(text).replace(/`([^`]+)`/g, "<code>$1</code>");
  var COLORS = { string: "#C3E88D", number: "#F78C6C", call: "#82AAFF", sign: "#89DDFF", comment: "#545454" };
  var TOKENS = /(?<comment>\/\/.*)|(?<string>"[^"]*"|'[^']*')|(?<number>(?<!\w)-?(?:\d+\.?\d*|\.\d+))|(?<call>[a-z]\w*(?=\())|(?<sign>[.,:|=*/+-]|=>)/gi;
  var highlight = (code) => {
    let html = "";
    let end = 0;
    for (const { 0: text, index, groups = {} } of code.matchAll(TOKENS)) {
      const kind = Object.keys(COLORS).find((name) => groups[name] !== void 0);
      html += `${escape(code.slice(end, index))}<span style="color:${COLORS[kind]}">${escape(text)}</span>`;
      end = index + text.length;
    }
    html += escape(code.slice(end));
    return `<pre class="shiki" style="background-color:#212121;color:#EEFFFF"><code>${html}</code></pre>`;
  };
  function entryOf(name, { text, args = {}, syntax, example, synonyms = [] }, isMethod) {
    const names = [name, ...synonyms];
    const call = (name2) => `${isMethod ? "pattern." : ""}${name2}(${Object.keys(args).join(", ")})`;
    const params = Object.entries(args);
    const entry = {
      name,
      longname: (isMethod ? "Pattern#" : "") + name,
      allNames: names.join(" "),
      synonyms,
      synonyms_text: synonyms.join(", "),
      tags: [TAG],
      description: `<p>${prose(text).replace(/\n/g, "</p><p>")}</p>`,
      syntaxHtml: highlight(syntax ?? names.map(call).join("\n")),
      params: params.map(([name2, [text2]]) => ({ name: name2, description: escape(text2) })),
      paramsHtml: params.map(
        ([name2, [, otherwise, type = "number | Pattern"]]) => highlight(`${name2} : ${type}${otherwise === void 0 ? "" : ` = ${otherwise}`}`)
      ),
      examples: [example],
      examplesHtml: [highlight(example)]
    };
    return entry;
  }
  function find() {
    for (const element of document.querySelectorAll("body *")) {
      const key = Object.keys(element).find((key2) => key2.startsWith("__reactFiber"));
      let fiber = key ? element[key] : null;
      while (fiber && !fiber.memoizedProps?.docs) fiber = fiber.return;
      if (fiber) return fiber.memoizedProps.docs;
    }
  }
  var WAIT = 500;
  function addToReference(rt, docs) {
    let undo = () => {
    };
    let timer;
    const add = (tries) => {
      const list = find();
      if (!list?.["Pattern#lpf"]) {
        if (tries > 0) timer = setTimeout(() => add(tries - 1), WAIT);
        return;
      }
      const added = Object.entries(docs).map(([name, doc]) => {
        const entry = entryOf(name, doc, name in Pattern.prototype);
        if (Object.values(list).some((other) => other.name === name && !other.tags?.includes(TAG)))
          entry.name = "." + name;
        list[entry.longname] = entry;
        return entry;
      });
      undo = () => added.forEach((entry) => {
        if (list[entry.longname] === entry) Reflect.deleteProperty(list, entry.longname);
      });
    };
    add(20);
    rt.onCleanup(() => {
      clearTimeout(timer);
      undo();
    });
  }

  // src/mixer/reference.ts
  var MIXER_DOCS = {
    knob: {
      text: "A knob in the dock of the mixer, for any control. With only two values, as in `knob('hold', 0, 0, 1, 1)`, it is a button.",
      args: {
        name: ["with the name of its track in front, such as 'bass.lpf'", void 0, "string"],
        value: ["where it starts", void 0, "number"],
        min: ["the lowest value", 0, "number"],
        max: ["the highest value, twice where it starts unless you set it", void 0, "number"],
        curve: ["'lin' or 'log', or the size of its steps", "'lin'", "string | number"]
      },
      example: `note("c2 eb2 g2").s("sawtooth").lpf(knob('bass.lpf', 800, 100, 5000, 'log'))`
    },
    knobLink: {
      text: "Follows another `knob`, in a range of its own. With the first value above the last, it goes the other way.",
      args: {
        leader: ["the name of the other knob", void 0, "string"],
        min: ["its value when the other one is at its lowest", void 0, "number"],
        max: ["its value when the other one is at its highest", void 0, "number"],
        curve: ["'lin' or 'log'", "'lin'", "string"],
        label: ["its name on the screen", void 0, "string"]
      },
      example: `note("c2 eb2 g2").s("sawtooth").lpf(knob('bass.lpf', 800, 100, 5000, 'log')).gain(knobLink('bass.lpf', 1, .5))`
    },
    fill: {
      text: "Plays something else instead of the track during a fill, for as long as you hold Alt+F.",
      args: { alt: ["a pattern, or a function of the track", void 0, "Pattern | function"] },
      example: 's("hh*8").fill(x => x.ply(2))'
    },
    fillAdd: {
      text: "Plays something on top of the track during a fill.",
      args: { extra: ["a pattern, or a function of the track", void 0, "Pattern | function"] },
      example: 'note("c2 eb2 g2").s("sawtooth").fillAdd(x => x.add(note(12)))'
    },
    fillSet: {
      text: "Sets controls of the track during a fill.",
      args: { locks: ["the controls", void 0, "Pattern"] },
      example: 'note("c2 eb2 g2").s("sawtooth").lpf(500).fillSet(lpf(5000))'
    },
    perFill: {
      text: "Moves a pattern on with each fill, rather than with each cycle.",
      example: 's("hh*8").fill(x => x.ply("<2 4>".perFill()))'
    },
    perScene: {
      text: "Plays one cycle of a pattern each time that a scene lands, from there on: the first one the first time, the second the next. It is silent the rest of the time.",
      example: 's("<cr sbd>").perScene()'
    }
  };

  // src/shared/extensions.ts
  var all = () => globalThis.__extensions ??= /* @__PURE__ */ new Map();
  var extensions = () => [...all().values()];
  function extend(name, extension) {
    all().set(name, extension);
    return () => {
      if (all().get(name) === extension) all().delete(name);
    };
  }

  // src/mixer/mixes.ts
  function createMixes() {
    const empty = () => ({ muted: /* @__PURE__ */ new Set(), soloed: /* @__PURE__ */ new Set(), params: {} });
    const clone = (s) => ({ muted: new Set(s.muted), soloed: new Set(s.soloed), params: { ...s.params } });
    const toSnap = (s) => ({ muted: [...s.muted], soloed: [...s.soloed], params: { ...s.params } });
    const fromSnap = ({ muted, soloed, params } = {}) => ({
      muted: new Set(muted),
      soloed: new Set(soloed),
      params: { ...params }
    });
    return { empty, clone, toSnap, fromSnap };
  }

  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  var PARAM_NAMES = { rate: "frequency", sync: "frequency", Q: "q", dc: "dcoffset" };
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
  var lfos = /* @__PURE__ */ new WeakMap();
  function watchLfo(node) {
    if (!(node instanceof AudioWorkletNode)) return;
    const [depth, offset, min, max] = ["depth", "dcoffset", "min", "max"].map((name) => node.parameters.get(name));
    if (!depth || !offset || !min || !max) return;
    const isAt = (param, value) => Math.abs(param.value - value) <= 1e-6 * Math.abs(value) + 1e-9;
    if (!isAt(min, offset.value * depth.value) || !isAt(max, (offset.value + 1) * depth.value)) return;
    const free = () => {
      min.value = -1e9;
      max.value = 1e9;
    };
    lfos.set(depth, free);
    lfos.set(offset, free);
  }
  var freeLfo = (param) => lfos.get(param)?.();
  var watched = /* @__PURE__ */ new WeakMap();
  function watchSound(name, by, see) {
    const sound = globalThis.getSound?.(name);
    if (!sound?.onTrigger || watched.get(sound)?.all.has(by)) return;
    const { onTrigger } = sound;
    const all3 = watched.get(sound)?.all ?? /* @__PURE__ */ new Map();
    if (!watched.has(sound)) {
      const done = (value, handle) => {
        if (handle) all3.forEach((see2) => see2(value, handle));
        return handle;
      };
      sound.onTrigger = (time, value, ...rest) => {
        const handle = onTrigger(time, value, ...rest);
        return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle);
      };
      watched.set(sound, { all: all3, undo: () => sound.onTrigger = onTrigger });
    }
    all3.set(by, see);
    return () => {
      all3.delete(by);
      if (all3.size) return;
      watched.get(sound)?.undo();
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
  var playing = () => repl()?.scheduler?.pattern;
  var cps = () => repl()?.scheduler?.cps ?? 0.5;
  var heardAt = (s, cycle) => s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0);
  var cycleAt = (s, time) => s.now() + (time - s.getTime() - s.latency + (s.clock?.duration ?? 0)) * s.cps;
  var play = (s, hap) => globalThis.getScheduleFunc?.()?.(hap, heardAt(s, hap.whole.begin.valueOf()), s.cps);
  var SOON = 0.012;
  var soonest = (s, time = 0) => cycleAt(s, Math.max(time, s.getTime() + SOON));
  function playMissed(s, cycle, isMissed) {
    if (s.lastEnd === void 0 || cycle >= s.lastEnd) return;
    for (const hap of playing()?.queryArc(cycle, s.lastEnd, { _cps: s.cps, cyclist: "cyclist" }) ?? [])
      if (hap.hasOnset() && isMissed(hap)) play(s, hap);
  }
  var heardNow = (s) => s.now() - (s.latency - (s.clock?.duration ?? 0)) * s.cps;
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
  var activePatternId = () => {
    const id = sessionStorage.getItem(ACTIVE_PATTERN);
    return id === "null" ? null : id;
  };
  var openPatternId = () => {
    try {
      const open2 = JSON.parse(sessionStorage.getItem("viewingPatternData") || "null");
      return open2 ? open2.id || null : activePatternId();
    } catch (e) {
      return activePatternId();
    }
  };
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
  function keepCursorInView(resize) {
    const editor = globalThis.strudelMirror?.editor;
    const isInView = () => {
      const cursor = editor?.coordsAtPos(editor.state.selection.main.head);
      const pane = editor?.scrollDOM.getBoundingClientRect();
      return !!cursor && !!pane && cursor.top >= pane.top && cursor.bottom <= pane.bottom;
    };
    const wasInView = isInView();
    resize();
    if (wasInView && !isInView()) editor?.dispatch({ scrollIntoView: true });
  }
  var dependencies = () => ({
    "Pattern/signal/stack": typeof Pattern === "function" && typeof signal === "function" && typeof stack === "function",
    getSuperdoughAudioController: typeof globalThis.getSuperdoughAudioController === "function",
    registerSound: typeof globalThis.registerSound === "function",
    strudelMirror: !!repl()?.state && !!repl()?.scheduler?.setPattern,
    ".code-container": !!codePane(),
    activePattern: !!activePatternId(),
    userPatterns: !!localStorage.getItem(USER_PATTERNS)
  });

  // src/shared/follow.ts
  var wordOf = (word) => typeof word === "string" ? word : String(word.queryArc(0, 0)[0]?.value ?? "");

  // src/shared/range.ts
  var clamp01 = (x) => Math.min(1, Math.max(0, x));
  var posIn = ({ min, max, curve }, v) => {
    if (max === min) return 0;
    if (curve === "log") return clamp01(Math.log(v / min) / Math.log(max / min));
    return clamp01((v - min) / (max - min));
  };
  var valIn = ({ min, max, curve }, p) => curve === "log" ? min * Math.pow(max / min, p) : min + p * (max - min);
  function curveFor(who, word, min, max) {
    const curve = wordOf(word);
    if (curve === "log" && min > 0 && max > 0) return "log";
    const why = curve === "log" ? "log curve needs min > 0 and max > 0" : `unknown curve "${curve}"`;
    if (curve !== "lin") console.warn(`${who}: ${why}, using linear`);
    return "lin";
  }

  // src/mixer/fader.ts
  var FADER = " fader";
  var hasFader = (M) => !!M.fader || !!M.morph && !M.chain;
  var isFaderSelected = (M) => M.selected === FADER && hasFader(M);
  function selectFader(M) {
    if (M.selected === FADER) return;
    M.lastKnob = M.selected;
    M.selected = FADER;
  }
  function deselectFader(M) {
    if (M.selected === FADER) M.selected = M.lastKnob;
  }
  function faderView(M) {
    const { fader, morph } = M;
    if (fader) return { left: fader.active.scene, right: fader.scene, pos: fader.pos };
    if (!morph || !hasFader(M)) return null;
    const s = scheduler();
    const pos = s ? Math.min(1, Math.max(0, (heardNow(s) - morph.begin) / (morph.end - morph.begin))) : 0;
    return { left: M.prev?.active.scene ?? M.scene, right: morph.scene, pos };
  }
  function faderGoal(M) {
    const { fader } = M;
    if (!fader || fader.pos === 0 || fader.pos === 1) return null;
    return fader.at === 0 ? { scene: fader.scene, mix: fader.to, from: fader.from } : { scene: fader.active.scene, mix: fader.from, from: fader.to };
  }

  // src/mixer/knobs.ts
  var snapTo = ({ min, max, step }, v) => step ? Math.min(max, min + Math.round((v - min) / step) * step) : v;
  function createKnobs({
    M,
    mixer,
    store,
    evaluation,
    quantize,
    liveKnobs
  }) {
    const toPos = (n, v) => posIn(M.knobs[n], v);
    const snap = (n, v) => snapTo(M.knobs[n], v);
    const fromPos = (n, p) => snap(n, valIn(M.knobs[n], p));
    const def = (n) => M.knobs[n]?.def;
    const live = (n) => M.pressed[n] ?? M.live.params[n] ?? def(n);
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
    const selected = () => {
      const name = M.selected === FADER ? M.lastKnob : M.selected;
      return name !== null && M.knobs[name] ? name : order()[0] ?? null;
    };
    let seen = /* @__PURE__ */ new Set();
    const drop = (n) => {
      delete M.knobs[n];
      delete M.pressed[n];
      store.dropParam(n);
    };
    evaluation.onStart(() => {
      seen = /* @__PURE__ */ new Set();
      M.links.length = 0;
    });
    const others = (names) => Object.keys(M.knobs).filter((n) => !names.has(n));
    const declared = () => ({ knobs: { ...M.knobs }, links: [...M.links] });
    let playing2 = declared();
    evaluation.onSettled(() => {
      others(seen).forEach(drop);
      playing2 = declared();
    });
    evaluation.onFailed(() => {
      others(new Set(Object.keys(playing2.knobs))).forEach((n) => delete M.knobs[n]);
      Object.assign(M.knobs, playing2.knobs);
      M.links.splice(0, Infinity, ...playing2.links);
    });
    globalThis.knob = (word, defaultValue, min = 0, max = defaultValue * 2 || 1, shape = "lin") => {
      const name = wordOf(word);
      const step = typeof shape === "number" && shape > 0 ? shape : void 0;
      const curve = typeof shape === "number" ? "lin" : curveFor("knob " + name, shape, min, max);
      seen.add(name);
      M.knobs[name] = { def: defaultValue, min, max, curve, ...step && { step } };
      const read = (mix) => M.pressed[name] ?? mix.params[name] ?? defaultValue;
      return liveKnobs.mark(
        signal((time, controls) => read(quantize.mixAt(time, controls))),
        name,
        read
      );
    };
    globalThis.knobLink = (word, min, max, shape = "lin", label) => {
      const leader = wordOf(word);
      const spec = { min, max, curve: curveFor("knobLink " + leader, shape, min, max) };
      const n = M.links.filter((l) => l.leader === leader).length + 1;
      M.links.push({ leader, label: label === void 0 ? leader + "." + n : wordOf(label), ...spec });
      const read = (mix) => {
        const lead = M.knobs[leader];
        return lead ? valIn(spec, posIn(lead, M.pressed[leader] ?? mix.params[leader] ?? lead.def)) : min;
      };
      return liveKnobs.mark(
        signal((time, controls) => read(quantize.mixAt(time, controls))),
        leader + ">" + n,
        read
      );
    };
    const select = (dir, first2 = (name) => name) => {
      const names = [...order().filter((n) => first2(n) === n), ...hasFader(M) ? [FADER] : []];
      if (!names.length) return;
      const name = selected();
      const i = Math.max(0, names.indexOf(isFaderSelected(M) || name === null ? FADER : first2(name)));
      const next = names[(i + dir + names.length) % names.length];
      if (next === names[i]) return;
      if (next === FADER) selectFader(M);
      else M.selected = next;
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
      selectKnob: (dir) => select(dir)
    });
    return { clamp01, valIn, toPos, fromPos, def, live, saved, trackOf, groupOf, short, groups, order, selected, select };
  }

  // src/mixer/morph.ts
  var morphOf = (M) => M.held ? M.held.morph : M.morph;
  var between = (spec, from, to, done) => done === 0 ? from : done === 1 ? to : snapTo(spec, valIn(spec, posIn(spec, from) + done * (posIn(spec, to) - posIn(spec, from))));
  function glideAt({ from, to, begin, end, landed }, specs, mix, cycle) {
    if (cycle < begin) return mix;
    const done = end > begin ? Math.min(1, (cycle - begin) / (end - begin)) : 1;
    const params = { ...mix.params };
    for (const [name, start] of Object.entries(from)) {
      const spec = specs[name];
      if (!spec) continue;
      params[name] = between(spec, start, to.params[name] ?? spec.def, done);
    }
    return { ...done === 1 && !landed ? to : mix, params };
  }
  function createMorph({
    rt,
    M,
    mixer,
    mixes,
    store,
    prefs,
    quantize
  }) {
    const stop = () => {
      if (scheduler()) store.glide(quantize.decided());
      M.morph = M.fader = M.chain = null;
      if (M.held) M.held.morph = null;
    };
    const start = (scene, to, cycles, restore = null) => {
      if (!cycles) {
        stop();
        store.fade({ scene, restore, to });
        return selectFader(M);
      }
      cycles = Math.max(1, cycles);
      deselectFader(M);
      const now = quantize.decided();
      const before = M.morph && !M.morph.landed ? M.morph.since ?? M.morph.begin : now;
      const replaces = before < now;
      stop();
      const boundary = quantize.active() ? quantize.next() : null;
      const begin = replaces ? now : boundary ?? now;
      const since = replaces ? before : begin;
      let end = boundary === null ? Math.round(since + cycles) : since + cycles;
      if (end <= now) end = boundary ?? Math.floor(now) + 1;
      store.morph({ scene, restore, to, begin, since, end });
    };
    const canStart = (cycles) => !cycles || !!scheduler();
    const enter = (scene) => {
      if (!scheduler() || !M.morphLen) return store.enter(scene);
      const begin = quantize.decided();
      store.glide(begin);
      store.enter(scene, { begin, end: Math.round(begin + M.morphLen) });
    };
    const launch = () => {
      const { scene, restore, muted, soloed, params, presses, over } = M.staged;
      const to = { muted, soloed, params: { ...params, ...presses } };
      if (canStart(over)) start(restore?.scene ?? scene ?? M.scene, to, over, restore);
      else store.apply();
    };
    const advance = () => {
      const morphs = [M.morph, M.held?.morph].filter((g) => !!g);
      if (!morphs.length) return;
      const s = scheduler();
      for (const g of morphs) {
        if (g.landed || s && quantize.decided() <= g.end) continue;
        store.arrive(g);
        quantize.landed(s ? heardAt(s, g.end) : 0);
      }
      const now = s ? heardNow(s) : Infinity;
      store.glide(now);
      if (M.morph && now >= M.morph.end) M.morph = null;
      if (M.held?.morph && now >= M.held.morph.end) M.held.morph = null;
    };
    const timer = setInterval(advance, 15);
    rt.onCleanup(() => clearInterval(timer));
    const remaining = () => {
      const s = scheduler();
      const g = morphOf(M);
      if (M.chain && g === M.morph) return null;
      return g && s ? { scene: g.scene, restore: !!g.restore, cycles: Math.max(0, g.end - heardNow(s)) } : null;
    };
    Object.assign(mixer, {
      morphScene(n, cycles = M.morphLen) {
        if (!M.scenes[n]) return;
        if (canStart(cycles)) start(n, mixes.fromSnap(M.scenes[n]), cycles);
        else mixer.recallScene(n);
      },
      morphBack(cycles = M.morphLen) {
        if (canStart(cycles)) start(M.scene, mixes.clone(M.saved), cycles);
        else mixer.revert();
      },
      morphRestore(cycles = M.morphLen) {
        const { prev } = M;
        if (!prev) return;
        if (canStart(cycles)) start(prev.active.scene, mixes.clone(prev), cycles, prev.active);
        else mixer.restore();
      },
      setMorphLen(cycles) {
        M.morphLen = Math.min(64, Math.max(0, Math.round(cycles) || 0));
        prefs.save();
      }
    });
    return { enter, launch, stop, remaining };
  }

  // src/mixer/mix-store.ts
  function carry(before, after, into) {
    for (const kind of ["muted", "soloed"]) {
      for (const k of before[kind]) if (!after[kind].has(k)) into[kind].delete(k);
      for (const k of after[kind]) if (!before[kind].has(k)) into[kind].add(k);
    }
  }
  function createMixStore({ M, mixes }) {
    const { empty, clone, fromSnap } = mixes;
    const lasting = () => M.held?.base ?? M.live;
    const edit = (change) => [M.live, M.staged, morphOf(M)?.to].forEach((s) => s && change(s));
    const ends = (g) => g ? ["active" in g ? g.from : void 0, g.to] : [];
    const declare = (change) => (/* @__PURE__ */ new Set([M.live, lasting(), M.saved, M.staged, ...ends(M.morph), ...ends(M.held?.morph), ...ends(M.fader)])).forEach(
      (s) => s && change(s)
    );
    const release = (name) => {
      if (M.fader) M.fader.moves = M.fader.moves.filter((other) => other !== name);
    };
    const setParam = (name, value) => {
      M.live.params[name] = value;
      if (M.staged?.params) M.staged.params[name] = value;
      delete M.staged?.presses[name];
      if (M.fader && !M.held) {
        release(name);
        ends(M.fader).forEach((mix) => mix.params[name] = value);
      }
      const morph2 = morphOf(M);
      if (!morph2) return;
      delete morph2.from[name];
      morph2.to.params[name] = value;
    };
    const dropParam = (name) => {
      const morphs = [M.morph, M.held?.morph];
      for (const s of [M.live, lasting(), M.saved, M.staged, ...morphs.map((g) => g?.to), ...ends(M.fader)])
        delete s?.params?.[name];
      morphs.forEach((g) => delete g?.from[name]);
      release(name);
      delete M.staged?.presses[name];
    };
    const enter = (n, span) => {
      if (!M.scenes[n]) return;
      const to = fromSnap(M.scenes[n]);
      const base = lasting();
      M.live = span ? clone(M.live) : to;
      M.held = { scene: n, base, morph: span ? glideFrom(M.live, { scene: n, restore: null, to, ...span }) : null };
    };
    const leave = () => {
      M.live = lasting();
      M.held = null;
    };
    const queue = (change) => {
      M.staged ??= { ...clone(M.live), params: null, presses: {}, restore: null, scene: null, over: null, at: null };
      if (M.preparing) M.staged.at = null;
      change(M.staged);
    };
    const queueMix = (mix, from = {}) => {
      queue((s) => Object.assign(s, clone(mix), { presses: {}, scene: null, restore: null, over: null }, from));
    };
    const queueRevert = (over = null) => queueMix(M.saved, { over });
    const queueRestore = (over = null) => {
      if (M.prev) queueMix(M.prev, { restore: M.prev.active, over });
    };
    const queueScene = (n, over = null) => {
      if (M.scenes[n]) queueMix(fromSnap(M.scenes[n]), { scene: n, over });
    };
    const same2 = (a, b) => a.size === b.size && [...a].every((k) => b.has(k));
    const queueChangesNothing = () => {
      const s = M.staged;
      const isPressed = ([name, value]) => (M.live.params[name] ?? M.knobs[name]?.def) !== value;
      if (s && Object.entries(s.presses).some(isPressed)) return false;
      return !s || !s.params && !s.scene && same2(s.muted, M.live.muted) && same2(s.soloed, M.live.soloed);
    };
    const landOn = (cycle) => {
      if (M.staged) M.staged.at = cycle;
    };
    const cancel = () => {
      M.staged = null;
    };
    const cancelMix = () => {
      if (M.staged?.params) M.staged = null;
    };
    const isLeaving = () => !!M.staged && (M.staged.scene ?? M.staged.restore ?? M.staged.over) !== null;
    const settle = (scene, before) => {
      if (scene === M.scene && !M.scenes[scene]) return;
      M.scene = scene;
      M.saved = M.scenes[scene] ? fromSnap(M.scenes[scene]) : clone(before?.saved ?? lasting());
    };
    const keepPrevious = (mix = M.live) => {
      M.prev = { ...clone(mix), active: { scene: M.scene, saved: clone(M.saved) } };
    };
    const arriveFns = [];
    const apply = () => {
      const s = M.staged;
      if (!s) return;
      if (isLeaving()) M.chain = null;
      M.staged = null;
      leave();
      if (s.params) {
        keepPrevious();
        M.morph = M.fader = null;
        M.arrived = true;
      } else if (M.morph) carry(M.live, s, M.morph.to);
      M.live = { muted: s.muted, soloed: s.soloed, params: { ...s.params ?? M.live.params } };
      Object.entries(s.presses).forEach(([name, value]) => setParam(name, value));
      const scene = s.restore?.scene ?? s.scene;
      if (scene) settle(scene, s.restore);
      if (s.params) arriveFns.forEach((fn) => fn());
    };
    const now = (queueIt) => {
      const before = M.staged;
      M.staged = null;
      queueIt();
      if (M.staged) apply();
      else M.staged = before;
    };
    const glideFrom = (mix, to) => {
      const value = (mix2, name) => mix2.params[name] ?? M.knobs[name].def;
      const moves = Object.keys(M.knobs).filter((name) => value(mix, name) !== value(to.to, name));
      return { ...to, from: Object.fromEntries(moves.map((n) => [n, value(mix, n)])), landed: false };
    };
    const morph = (to) => {
      leave();
      cancelMix();
      keepPrevious();
      M.fader = M.chain = null;
      M.morph = glideFrom(M.live, to);
    };
    const step = (to) => {
      if (!isLeaving()) cancelMix();
      if (M.morph) glide(Infinity);
      keepPrevious(lasting());
      M.morph = glideFrom(lasting(), to);
    };
    const endMorph = () => {
      M.morph = null;
    };
    const glide = (cycle) => {
      const move = (g, mix) => mix.params = glideAt(g, M.knobs, mix, cycle).params;
      if (M.morph) move(M.morph, lasting());
      if (M.held?.morph) move(M.held.morph, M.live);
    };
    const arrive = (g) => {
      const lasts = g === M.morph;
      const mix = lasts ? lasting() : M.live;
      if (lasts && M.staged && !M.staged.params) carry(mix, g.to, M.staged);
      Object.assign(mix, { muted: new Set(g.to.muted), soloed: new Set(g.to.soloed) });
      if (lasts) {
        settle(g.scene, g.restore);
        M.arrived = true;
      }
      g.landed = true;
    };
    const fade = (to) => {
      leave();
      cancelMix();
      keepPrevious();
      M.morph = M.chain = null;
      const moves = Object.keys(glideFrom(M.live, { ...to, begin: 0, end: 0 }).from);
      M.fader = { ...to, active: M.prev.active, from: clone(M.live), moves, pos: 0, at: 0 };
    };
    const takeOver = (pos) => {
      const { morph: morph2, prev } = M;
      if (!morph2 || !prev) return;
      const { scene, restore, to, landed } = morph2;
      const { muted, soloed } = clone(landed ? prev : lasting());
      const from = { muted, soloed, params: { ...prev.params, ...morph2.from } };
      M.morph = M.chain = null;
      M.fader = { scene, restore, to, active: prev.active, from, moves: Object.keys(morph2.from), pos, at: landed ? 1 : 0 };
    };
    const moveFader = (pos) => {
      const { fader } = M;
      if (!fader) return null;
      const { from, to, active } = fader;
      const { params } = lasting();
      fader.pos = pos;
      for (const name of fader.moves) {
        const spec = M.knobs[name];
        if (spec) params[name] = between(spec, from.params[name] ?? spec.def, to.params[name] ?? spec.def, pos);
      }
      if (pos !== 0 && pos !== 1) return null;
      if (pos === fader.at) return null;
      fader.at = pos;
      if (pos === 1) settle(fader.scene, fader.restore);
      else settle(active.scene, active);
      const [before, after] = pos === 1 ? [from, to] : [to, from];
      return (s) => carry(before, after, s);
    };
    const save = () => {
      M.saved = clone(lasting());
    };
    const setSaved = (mix) => {
      M.saved = mix;
    };
    const replace = (live, saved) => {
      M.live = live;
      M.saved = saved;
    };
    const forget = () => {
      leave();
      M.saved = empty();
      M.prev = M.staged = M.morph = M.fader = M.chain = null;
    };
    return {
      lasting,
      edit,
      declare,
      setParam,
      dropParam,
      enter,
      leave,
      queue,
      queueRevert,
      queueRestore,
      queueScene,
      queueChangesNothing,
      landOn,
      cancel,
      cancelMix,
      isLeaving,
      apply,
      onArrive: (fn) => arriveFns.push(fn),
      // after a whole mix is applied
      now,
      morph,
      step,
      endMorph,
      glide,
      arrive,
      fade,
      takeOver,
      moveFader,
      save,
      setSaved,
      replace,
      forget
    };
  }

  // src/mixer/state.ts
  var atStart = () => ({ index: -1, now: null, left: 0, to: null });
  function createState({ mixes }) {
    const defaults = () => ({
      tracks: [],
      knobs: {},
      links: [],
      marks: {},
      hold: {},
      pressed: {},
      orbitOf: {},
      nextOrbit: 20,
      freeOrbits: [],
      live: mixes.empty(),
      held: null,
      saved: mixes.empty(),
      prev: null,
      staged: null,
      morph: null,
      fader: null,
      steps: [],
      place: atStart(),
      chain: null,
      arrived: false,
      landings: [],
      selected: null,
      lastKnob: null,
      scenes: {},
      scene: 1,
      bankId: null,
      sceneUndo: null,
      undoneAt: 0,
      mode: "immediate",
      picked: {},
      preparing: false,
      launchQuant: 0,
      morphLen: 4,
      fillQuant: "cycle",
      fillSteps: 16,
      view: "full",
      prefsLoaded: false
    });
    const M = globalThis.__mixerState ??= defaults();
    const d = defaults();
    const fields = M;
    for (const [k, v] of Object.entries(d)) fields[k] ??= v;
    for (const k in fields) if (!(k in d)) delete fields[k];
    M.live = { ...mixes.empty(), ...M.live };
    M.saved = { ...mixes.empty(), ...M.saved };
    if (M.prev) M.prev = { ...mixes.empty(), ...M.prev, active: M.prev.active ?? { scene: M.scene, saved: M.saved } };
    M.hold = {};
    if (M.held) M.live = M.held.base;
    M.held = null;
    M.preparing = false;
    M.picked = {};
    return M;
  }

  // src/mixer/types.ts
  var MODES = ["immediate", "momentary"];
  var VIEWS = ["full", "tracks", "hidden"];
  var followingView = (view) => VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];

  // src/mixer/prefs.ts
  var SAVED = ["mode", "launchQuant", "morphLen", "fillQuant", "fillSteps", "view"];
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
        const valid = Object.entries(pick(stored)).filter(([k, v]) => typeof v === typeof M[k]);
        Object.assign(M, Object.fromEntries(valid));
      } catch (e) {
      }
    }
    if (!MODES.includes(M.mode)) M.mode = "immediate";
    if (!VIEWS.includes(M.view)) M.view = "full";
    return { save };
  }

  // src/mixer/evaluation.ts
  function createEvaluation({ rt }) {
    const SETTLE_MS = 100;
    const startFns = [];
    const readyFns = [];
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
      onReady: (fn) => readyFns.push(fn),
      onSettled: (fn) => settleFns.push(fn),
      onFailed: (fn) => failFns.push(fn),
      // wrap what `name: pattern` calls
      hookP: (wrap) => rt.onCleanup(hookRegister(wrap, begin)),
      // the last step before the scheduler plays a pattern: nothing can change its events after this
      hookPlaying(wrap) {
        const { hook, unhook } = hookScheduler((pat) => {
          run(readyFns);
          return wrap(pat);
        });
        startFns.push(hook);
        rt.onCleanup(unhook);
      }
    };
  }

  // src/mixer/quantize.ts
  var CYCLES = [0, 1, 2, 4, 8];
  function createQuantize({
    rt,
    M,
    mixer,
    store,
    prefs
  }) {
    const following = (cycles) => CYCLES[(CYCLES.indexOf(cycles) + 1) % CYCLES.length];
    const landFns = [];
    let queried = 0;
    let reading = null;
    let before = null;
    const decided = () => scheduler().lastEnd ?? queried;
    const active = () => M.launchQuant > 0 && !!scheduler();
    const next = () => Math.ceil(decided() / M.launchQuant) * M.launchQuant;
    const landsAt = () => M.staged?.at ?? null;
    const remaining = () => {
      const s = scheduler();
      const at = landsAt();
      return s && at !== null ? Math.max(0, (heardAt(s, at) - s.getTime()) * s.cps) : null;
    };
    const landed = (time) => landFns.forEach((fn) => fn(time));
    const land = () => {
      const at = landsAt();
      if (at === null) return;
      const s = scheduler();
      if (s && decided() <= at) return;
      const time = s ? heardAt(s, at) : 0;
      if (s) before = { mix: M.live, at };
      store.apply();
      landed(time);
    };
    const forget = () => {
      const s = scheduler();
      if (before && (!s || heardNow(s) >= before.at)) before = null;
    };
    const timer = setInterval(() => {
      land();
      forget();
    }, 15);
    rt.onCleanup(() => clearInterval(timer));
    const upcoming = () => {
      const { muted, soloed, params, presses } = M.staged;
      return { muted, soloed, params: { ...params ?? M.live.params, ...presses } };
    };
    const read = (mix, fn) => {
      const before2 = reading;
      reading = mix;
      try {
        return fn();
      } finally {
        reading = before2;
      }
    };
    const mixOn = (cycle) => {
      const at = landsAt();
      const isUpcoming = at !== null && cycle >= at;
      const mix = isUpcoming ? upcoming() : M.live;
      const morph = morphOf(M);
      if (!morph || isUpcoming && M.staged.params) return mix;
      const gliding = glideAt(morph, M.knobs, mix, cycle);
      return isUpcoming ? { ...gliding, params: { ...gliding.params, ...M.staged.presses } } : gliding;
    };
    const mixAt = (time, controls) => reading ?? (time && controls?.cyclist ? mixOn(time.valueOf()) : time && controls?.heard && before && time.valueOf() < before.at ? before.mix : M.live);
    const track = (pat) => new Pattern((state) => {
      if (!state.controls?.cyclist) return pat.query(state);
      const { begin, end } = state.span;
      queried = end.valueOf();
      const isInside = (cycle) => cycle > begin.valueOf() && cycle < queried;
      const cuts = /* @__PURE__ */ new Map();
      const at = landsAt();
      if (at !== null && isInside(at)) cuts.set(at, begin.sub(begin).add(at));
      const morph = morphOf(M);
      if (morph && isInside(morph.end)) cuts.set(morph.end, begin.sub(begin).add(morph.end));
      if ((morph?.begin ?? Infinity) < queried) {
        for (const { whole } of read(mixOn(begin.valueOf()), () => pat.query(state)))
          if (whole && isInside(whole.begin.valueOf())) cuts.set(whole.begin.valueOf(), whole.begin);
      }
      const times = [begin, ...[...cuts].sort(([a], [b]) => a - b).map(([, time]) => time), end];
      return times.slice(0, -1).flatMap((from, i) => {
        const part = cuts.size ? state.withSpan((span) => span.withTime((t) => t === begin ? from : times[i + 1])) : state;
        return read(mixOn(from.valueOf()), () => pat.query(part));
      });
    });
    Object.assign(mixer, {
      setLaunchQuant(cycles) {
        M.launchQuant = cycles > 0 ? Math.max(1, Math.round(cycles)) : 0;
        prefs.save();
        if (landsAt() === null) return;
        if (active()) store.landOn(next());
        else store.apply();
      },
      cycleLaunchQuant: () => mixer.setLaunchQuant(following(M.launchQuant))
    });
    return {
      following,
      active,
      decided,
      next,
      land,
      landed,
      remaining,
      mixAt,
      read,
      track,
      onLand: (fn) => landFns.push(fn)
    };
  }

  // src/mixer/mutes.ts
  function createMutes({ M, mixer, store }) {
    const resolve = (x) => typeof x === "number" ? M.tracks[x - 1] : x;
    const flip = (set, k, on = !set.has(k)) => {
      if (on) set.add(k);
      else set.delete(k);
    };
    const exists = (k) => M.tracks.includes(k);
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

  // src/mixer/buttons.ts
  var SPRING = 100;
  var isButton = ({ min, max, step }) => !!step && Math.round((max - min) / step) <= 1;
  function createButtons({
    rt,
    M,
    mixer,
    evaluation,
    quantize
  }) {
    const is = (name) => !!M.knobs[name] && isButton(M.knobs[name]);
    const isOn = (name, value) => snapTo(M.knobs[name], value) !== M.knobs[name].min;
    const other = (name, params) => {
      const spec = M.knobs[name];
      return isOn(name, params[name] ?? spec.def) ? spec.min : snapTo(spec, spec.max);
    };
    const holds = /* @__PURE__ */ new Map();
    const hold = (source, name, value = other(name, M.live.params)) => {
      if (name in M.pressed) return;
      M.pressed[name] = value;
      holds.set(source, name);
    };
    const release = (source) => {
      const name = holds.get(source);
      if (name !== void 0) delete M.pressed[name];
      holds.delete(source);
    };
    const releaseAll = () => [...holds.keys()].forEach(release);
    const sendBack = (name) => {
      if (!is(name)) return;
      delete M.pressed[name];
      if (isOn(name, M.live.params[name] ?? M.knobs[name].def)) mixer.set(name, M.knobs[name].min);
    };
    const springs = /* @__PURE__ */ new Set();
    const since = /* @__PURE__ */ new Map();
    let landed = 0;
    evaluation.onStart(() => springs.clear());
    quantize.onLand((time) => {
      const now = audioController()?.audioContext.currentTime ?? 0;
      landed = performance.now() + Math.max(0, time - now) * 1e3;
    });
    const timer = setInterval(() => {
      for (const name of springs) {
        if (!is(name) || !isOn(name, M.live.params[name] ?? M.knobs[name].def)) since.delete(name);
        else if (!since.has(name)) since.set(name, Math.max(performance.now(), landed));
        else if (performance.now() > since.get(name) + SPRING) sendBack(name);
      }
    }, 15);
    rt.onCleanup(() => clearInterval(timer));
    return {
      is,
      isOn,
      other,
      hold,
      release,
      releaseAll,
      sendBack,
      spring: (name) => void springs.add(name),
      springs: (name) => springs.has(name)
    };
  }

  // src/shared/hint.ts
  var SHIFT = "⇧";
  var DELETE = "⌫";
  var ENTER = "↩";
  var UNDO = ["alt+z", "undo"];
  var inCycles = (n) => `${n} cycle${n === 1 ? "" : "s"}`;
  var clearHint = (what) => ({
    title: "CLEAR",
    keys: [
      ["1-9", "one"],
      [DELETE, `all ${what}`]
    ]
  });
  var LASTS = 4e3;
  function createMessages() {
    let last = null;
    return {
      say(text, ...keys) {
        last = { text, keys, at: performance.now() };
      },
      latest: () => last && performance.now() - last.at < LASTS ? last : null
    };
  }

  // src/mixer/chain.ts
  var MOST_STEPS = 8;
  var LONGEST = 64;
  var EARLY = 0.5;
  var LENGTH = 8;
  var GLIDE = 4;
  function createChain({
    rt,
    M,
    mixer,
    mixes,
    store,
    morph,
    quantize
  }) {
    const enter = ({ scene }, begin, end) => {
      if (M.scenes[scene]) store.step({ scene, restore: null, to: mixes.fromSnap(M.scenes[scene]), begin, end });
    };
    const rewind = () => {
      M.place = atStart();
    };
    const isIn = ({ index, now }) => !!now && M.steps[index] === now;
    const isEmpty = ({ scene }) => !M.scenes[scene];
    const nextStep = () => {
      const { to, now, index } = M.place;
      if (to && !isEmpty(to)) return to;
      if (M.chain?.isResuming && isIn(M.place) && !isEmpty(now)) return now;
      const inOrder = M.steps.map((_, i) => M.steps[(index + 1 + i) % M.steps.length]);
      return inOrder.find((step) => !isEmpty(step)) ?? inOrder[0];
    };
    const turnOf = (step) => M.chain?.isResuming && !M.place.to && step === M.place.now ? Math.max(1, Math.round(M.place.left)) : step.cycles;
    const take = (step) => {
      M.place = { index: M.steps.indexOf(step), now: step, left: turnOf(step), to: null };
    };
    const start = () => {
      if (M.steps.every(isEmpty)) return;
      deselectFader(M);
      store.cancelMix();
      morph.stop();
      M.chain = { at: null, isResuming: true };
      if (!scheduler()) return wait();
      M.chain.at = boundary();
      advance();
    };
    const go = (step) => {
      const { chain } = M;
      if (isEmpty(step)) return;
      M.place.to = step;
      if (!chain) return;
      store.cancelMix();
      if (chain.at === null) return wait();
      turnBack();
      Object.assign(chain, { at: boundary(), isResuming: false });
    };
    const boundary = () => quantize.active() ? quantize.next() : Math.ceil(quantize.decided());
    const turnBack = () => {
      if (!M.morph || M.morph.landed) return;
      store.glide(quantize.decided());
      store.endMorph();
    };
    const wait = () => {
      const step = nextStep();
      const isNew = !!M.place.to || !isIn(M.place) || M.scene !== step.scene;
      take(step);
      M.chain = { at: null, isResuming: false };
      if (isNew) enter(step, 0, 0);
    };
    const change = (to) => {
      if (!to.length) {
        mixer.pauseChain();
        M.steps = [];
        return rewind();
      }
      const before = M.steps.length ? nextStep() : null;
      const { place, steps: old } = M;
      const wasGlide = before?.glide;
      const length = place.now?.cycles ?? 0;
      const steps = to.map(({ of, ...step }) => of ? Object.assign(of, step) : step);
      M.steps = steps;
      const last2 = old.slice(0, place.index + 1).filter((step) => steps.includes(step)).at(-1);
      place.index = steps.indexOf(place.now && steps.includes(place.now) ? place.now : last2);
      if (place.to && !steps.includes(place.to)) place.to = null;
      const longer = place.to ? 0 : (place.now?.cycles ?? 0) - length;
      if (longer) place.left = Math.max(1, place.left + longer);
      const { chain } = M;
      if (!chain) return;
      if (chain.at === null && !isIn(M.place)) return wait();
      if (chain.at !== null && !chain.isResuming && longer) {
        const at = chain.at + longer;
        chain.at = at > quantize.decided() ? at : boundary();
      }
      if (nextStep() !== before || before?.glide !== wasGlide || longer) turnBack();
    };
    let isRunning = false;
    const advance = () => {
      const { chain, place } = M;
      const s = scheduler();
      if (!s) {
        if (isRunning) rewind();
        if (isRunning && chain) wait();
        isRunning = false;
        return;
      }
      isRunning = true;
      if (!chain) return;
      chain.at ??= Math.max(0, Math.floor(heardNow(s))) + place.left;
      const { at, isResuming } = chain;
      const { now } = place;
      if (now && !isResuming) place.left = Math.min(now.cycles, Math.max(0, at - heardNow(s)));
      if (store.isLeaving() && M.staged.at !== null && M.staged.at <= at) return;
      const step = nextStep();
      const decided = quantize.decided();
      const isNew = !!place.to || (isResuming && now ? M.scene : now?.scene) !== step.scene;
      const isComing = !!M.morph && !M.morph.landed;
      const glide = step.glide && !isResuming && !place.to ? Math.min(now?.cycles ?? 0, M.morphLen || GLIDE) : 0;
      if (decided > at && !isComing) {
        if (isNew && M.scene !== step.scene && M.scenes[step.scene]) return enter(step, at, at);
        take(step);
        Object.assign(chain, { at: at + M.place.left, isResuming: false });
      } else if (isNew && !isComing && decided > at - glide - EARLY * s.cps)
        enter(step, glide ? Math.max(at - glide, decided) : at, at);
    };
    const timer = setInterval(advance, 15);
    rt.onCleanup(() => clearInterval(timer));
    const toDraft = () => M.steps.map((step) => ({ ...step, of: step }));
    let last = null;
    const edit = (to) => {
      last = { at: performance.now(), bank: M.bankId, steps: toDraft() };
      change(to);
    };
    const undo = () => {
      const before = draft && isChanged ? null : last;
      if (!before && !(draft && isChanged)) return null;
      const run = () => {
        if (before) {
          last = null;
          change(before.steps);
        }
        if (!draft) return;
        const left = (isSelected ? draft.slice(0, cursor + 1) : []).map(({ of }) => M.steps.indexOf(of));
        const index = left.filter((i) => i >= 0).at(-1);
        arm.down();
        if (index !== void 0) arm.select(index);
      };
      return before ? { at: before.at, run: before.bank === M.bankId ? run : null } : { at: performance.now(), run };
    };
    let draft = null;
    let cycles = LENGTH;
    let isChanged = false;
    let cursor = -1;
    let isSelected = false;
    let isMoved = false;
    const lengthOf = (cycles2) => Math.min(LONGEST, Math.max(1, Math.round(cycles2) || LENGTH));
    const reset = () => {
      draft = null;
      isChanged = isSelected = isMoved = false;
    };
    const apply = () => {
      if (!draft || !isChanged) return;
      edit(draft);
      draft = toDraft();
      isChanged = false;
    };
    const arm = {
      down() {
        reset();
        draft = toDraft();
        cursor = draft.length - 1;
        cycles = draft.at(-1)?.cycles ?? LENGTH;
      },
      add(scene, glide) {
        if (!draft || !M.scenes[scene] || draft.length >= MOST_STEPS) return;
        draft.splice(++cursor, 0, { scene, glide, cycles });
        isChanged = true;
        isSelected = false;
      },
      takeOut() {
        if (!draft || cursor < 0) return;
        draft.splice(cursor--, 1);
        isChanged = true;
        if (cursor < 0) isSelected = false;
        if (isSelected) cycles = draft[cursor].cycles;
      },
      select(index) {
        if (!draft?.length) return;
        isSelected = isMoved = true;
        cursor = index;
        cycles = draft[index].cycles;
      },
      // First from the one that plays, and around. After the last one comes the place for the next one, if there is room.
      move(by) {
        if (!draft?.length) return;
        const { to, now } = M.place;
        const size = draft.length;
        const from = isSelected ? cursor : isMoved || isChanged ? -1 : draft.findIndex(({ of }) => of === (to ?? now));
        const index = from >= 0 ? from + by : by < 0 ? cursor : (cursor + 1) % size;
        if (draft[index]) return arm.select(index);
        if (size === MOST_STEPS) return arm.select(index < 0 ? size - 1 : 0);
        isSelected = false;
        isMoved = true;
        cursor = size - 1;
        cycles = draft[cursor].cycles;
      },
      // of the one that is selected, or else of the next one
      changeLength(by) {
        cycles = lengthOf(Math.max(1, cycles * by));
        if (!draft || !isSelected || draft[cursor].cycles === cycles) return;
        draft[cursor].cycles = cycles;
        isChanged = true;
      },
      // whether the knobs move to it
      toggleGlide() {
        if (!draft || !isSelected) return;
        draft[cursor].glide = !draft[cursor].glide;
        isChanged = true;
      },
      // play from the one that is selected, or from where it was paused
      play() {
        apply();
        const step = isSelected ? M.steps[cursor] : null;
        if (M.chain && step) go(step);
        if (M.chain) return;
        if (step) go(step);
        start();
      },
      pause() {
        apply();
        mixer.pauseChain();
      },
      up() {
        apply();
        reset();
      },
      reset,
      hint() {
        if (M.steps.length && !draft?.length) return { title: "RELEASE to clear the chain", keys: [["1-9", "add"]] };
        const play2 = [ENTER, "play"];
        const change2 = [
          ["- =", inCycles(cycles)],
          [SHIFT, "glide"]
        ];
        const takeOut = [DELETE, "take out"];
        if (draft && isSelected) return { title: `SCENE ${draft[cursor].scene}`, keys: [play2, ...change2, takeOut] };
        if (!draft?.length) return { title: "NEXT", keys: [["1-9", "add"], ...change2] };
        return {
          title: "NEXT",
          keys: [["1-9", "add"], M.chain ? [".", "pause"] : play2, ...change2, ["[ ]", "select"], takeOut]
        };
      }
    };
    Object.assign(mixer, {
      playChain(steps) {
        const all3 = steps?.map((step) => typeof step === "number" ? { scene: step } : step);
        const known = all3?.filter(({ scene }) => M.scenes[scene]).slice(0, MOST_STEPS);
        if (known?.length) {
          mixer.pauseChain();
          rewind();
          last = null;
          M.steps = known.map(({ scene, glide = false, cycles: cycles2 = LENGTH }) => ({ scene, glide, cycles: lengthOf(cycles2) }));
        }
        start();
      },
      pauseChain() {
        if (M.chain) morph.stop();
      }
    });
    const view = (isActive) => {
      const shown = isActive ? draft : null;
      if (!shown && (!M.steps.length || hasFader(M))) return null;
      const steps = shown ?? M.steps;
      const { now, left, to } = M.place;
      return {
        steps,
        now: shown ? shown.find(({ of }) => of && of === now) : now,
        target: shown ? shown.find(({ of }) => of && of === to) : to,
        selected: isSelected ? shown?.[cursor] : null,
        isEmpty,
        done: now ? 1 - left / now.cycles : 0,
        cursor: shown && (isSelected || shown.length < MOST_STEPS) ? { after: cursor, cycles } : null,
        isOn: !!M.chain || !!shown
      };
    };
    const pick = (index) => {
      if (draft) arm.select(index);
      else if (M.steps[index]) go(M.steps[index]);
    };
    const toggle = () => M.chain ? arm.pause() : arm.play();
    return { arm, view, pick, toggle, undo };
  }

  // src/mixer/all.ts
  function createAll({
    M,
    mixer,
    store,
    buttons,
    knobs,
    quantize
  }) {
    const { live, saved, def, toPos, fromPos, clamp01: clamp012, trackOf, groupOf, short, order } = knobs;
    let isOn = false;
    const turns = /* @__PURE__ */ new Map();
    const held = /* @__PURE__ */ new Set();
    const isOfTrack = (name) => trackOf(groupOf(name)) !== null && !buttons.is(name);
    const sameAs = (name) => isOfTrack(name) ? order().filter((other) => isOfTrack(other) && short(other) === short(name)) : [name];
    const write = (name, value, isHeld2) => {
      if (!isHeld2) return mixer.set(name, value);
      M.pressed[name] = value;
      held.add(name);
    };
    const turn = (name, by, isHeld2 = false) => {
      const names = sameAs(name);
      const key = names.join("\n");
      let turn2 = turns.get(key);
      if (!turn2 || names.some((n) => live(n) !== turn2.values[n]))
        turn2 = { from: Object.fromEntries(names.map((n) => [n, toPos(n, live(n))])), moved: 0, values: {} };
      if (isOn) turns.set(key, turn2);
      const { from, values } = turn2;
      const positions = Object.values(from);
      turn2.moved = Math.min(1 - Math.min(...positions), Math.max(-Math.max(...positions), turn2.moved + by));
      for (const n of names) {
        values[n] = fromPos(n, clamp012(from[n] + turn2.moved));
        write(n, values[n], isHeld2);
      }
    };
    const snap = (name, isHeld2) => sameAs(name).forEach((n) => write(n, saved(n), isHeld2));
    const release = () => {
      const back = {};
      for (const n of held) {
        const value = M.pressed[n];
        delete M.pressed[n];
        if (!M.knobs[n] || value === void 0 || !quantize.active()) continue;
        const before = M.staged?.presses[n] ?? M.live.params[n] ?? def(n);
        if (value === before) continue;
        mixer.set(n, value);
        back[n] = before;
      }
      held.clear();
      turns.clear();
      if (!Object.keys(back).length) return;
      store.queue((s) => Object.assign(s.presses, back));
      if (M.staged.at === null) store.landOn(quantize.next());
    };
    Object.assign(mixer, {
      nudgeAll(name, by) {
        if (M.knobs[name]) turn(name, by);
      }
    });
    return {
      isOn: () => isOn,
      down() {
        isOn = true;
      },
      up() {
        isOn = false;
        release();
      },
      release,
      sameAs,
      select: (dir) => knobs.select(dir, (name) => sameAs(name)[0]),
      // those that turn together count as one
      turn,
      snap
    };
  }

  // src/shared/define-method.ts
  function defineMethod(rt, name, fn) {
    const before = Object.getOwnPropertyDescriptor(Pattern.prototype, name);
    Object.assign(Pattern.prototype, { [name]: fn });
    rt.onCleanup(
      () => before ? Object.defineProperty(Pattern.prototype, name, before) : Reflect.deleteProperty(Pattern.prototype, name)
    );
  }

  // src/mixer/per-scene.ts
  var LASTS2 = 1;
  var HISTORY = 16;
  var SMALL = 1e-6;
  function createPerScene({
    rt,
    M,
    store,
    audio
  }) {
    const last = { begin: 0, t: -Infinity };
    let announced = null;
    const upcoming = (isInside) => {
      const { staged, morph } = M;
      const at = staged?.params ? staged.at : null;
      if (at !== null && isInside(at)) return at;
      const isReplaced = at !== null && at <= (morph?.end ?? 0);
      return morph && !morph.landed && !isReplaced && isInside(morph.end) ? morph.end : null;
    };
    const decideIn = (begin, end) => {
      const now = performance.now();
      const [from, to] = [begin.valueOf(), end.valueOf()];
      if (now - last.t > 1e3 || from < last.begin - 1) {
        M.landings = [];
        M.arrived = false;
        announced = null;
      }
      Object.assign(last, { begin: from, t: now });
      const isInside = (cycle) => cycle >= from && cycle < to;
      const land = (at) => {
        M.landings = [...M.landings, { at, n: (M.landings.at(-1)?.n ?? -1) + 1 }].slice(-HISTORY);
      };
      const time = (cycle) => begin.sub(begin).add(cycle);
      if (announced !== null && !M.arrived && from > announced + 1) announced = null;
      if (M.arrived && announced !== null) {
        M.arrived = false;
        announced = null;
      }
      if (M.arrived) {
        land(begin);
        M.arrived = false;
      }
      const next = upcoming(isInside);
      if (next === null || next === announced) return;
      land(time(next));
      announced = next;
    };
    const decide = (pat) => new Pattern((state) => {
      if (state.controls?.cyclist) decideIn(state.span.begin, state.span.end);
      return pat.query(state);
    });
    store.onArrive(() => {
      const s = scheduler();
      if (!s || announced !== null) return;
      audio.sync();
      const cycle = Math.ceil(soonest(s) / SMALL) * SMALL;
      playMissed(s, cycle, (hap) => !!hap.context?.perScene && hap.context.perScene === M.landings.at(-1));
    });
    const landingAt = (cycle) => {
      const landing = M.landings.filter(({ at }) => at.valueOf() <= cycle).at(-1);
      return landing && cycle < landing.at.add(LASTS2).valueOf() ? landing : null;
    };
    const split = (span) => {
      const { begin, end } = span;
      const edges = M.landings.flatMap(({ at }) => [at, at.add(LASTS2)]).filter((t) => t.valueOf() > begin.valueOf() && t.valueOf() < end.valueOf()).sort((a, b) => a.valueOf() - b.valueOf());
      return [begin, ...edges].map((from, i) => ({
        span: span.withTime((t) => t === begin ? from : edges[i] ?? end),
        landing: landingAt(from.valueOf())
      }));
    };
    let playing2 = null;
    const apply = (pat) => new Pattern((state) => {
      if (!state.controls?.cyclist) return pat.query(state);
      return split(state.span).flatMap(({ span, landing }) => {
        playing2 = { landing };
        try {
          return pat.query(state.setSpan(span));
        } finally {
          playing2 = null;
        }
      });
    });
    defineMethod(rt, "perScene", function() {
      return new Pattern(
        (state) => (playing2 ? [{ span: state.span, ...playing2 }] : split(state.span)).flatMap(({ span, landing }) => {
          if (!landing) return [];
          const late = landing.at.sub(landing.at.sam());
          return span.withTime((t) => t.sub(late)).spanCycles.flatMap((cycle) => {
            const by = cycle.begin.sam().sub(landing.n);
            const there = cycle.withTime((t) => t.sub(by));
            return this.query(state.setSpan(there)).map(
              (h) => Object.assign(
                h.withSpan((s) => s.withTime((t) => t.add(by).add(late))),
                { context: { ...h.context, perScene: landing } }
              )
            );
          });
        })
      );
    });
    return { decide, apply };
  }

  // src/mixer/session.ts
  function createSession({
    M,
    mixer,
    store,
    mutes,
    buttons,
    all: all3,
    scenes,
    morph,
    prefs,
    quantize
  }) {
    const queueing = () => M.preparing || M.mode === "immediate" && quantize.active();
    const launch = () => {
      if (store.queueChangesNothing()) store.cancel();
      else if (M.staged.over !== null) morph.launch();
      else if (!quantize.active()) store.apply();
      else if (M.staged.at === null) store.landOn(quantize.next());
    };
    const releaseAll = () => {
      mutes.releaseAll();
      buttons.releaseAll();
      all3.release();
      scenes.releaseAll();
    };
    Object.assign(mixer, {
      commit: () => M.staged && M.staged.over !== null ? morph.launch() : store.apply(),
      // applies whatever is queued, now
      revert: () => store.now(() => store.queueRevert()),
      restore: () => store.now(() => store.queueRestore()),
      prepareRevert: () => store.queueRevert(),
      prepareRestore: () => store.queueRestore(),
      setMode(mode) {
        if (mode === M.mode || !MODES.includes(mode)) return;
        releaseAll();
        M.mode = mode;
        prefs.save();
      },
      cycleMode() {
        mixer.setMode(MODES[(MODES.indexOf(M.mode) + 1) % MODES.length]);
      }
    });
    return { queueing, launch, releaseAll };
  }

  // src/mixer/pattern-store.ts
  var NO_ID = "default";
  function createPatternStore(key, what) {
    const read = () => {
      try {
        return JSON.parse(localStorage.getItem(key) || "{}") || {};
      } catch (e) {
        return {};
      }
    };
    const write = (all3) => {
      try {
        localStorage.setItem(key, JSON.stringify(all3));
      } catch (e) {
        console.warn(`mixer: could not save ${what}`, e);
      }
    };
    return {
      get: (id) => read()[id],
      set: (id, value) => write({ ...read(), [id]: value }),
      // forget the patterns that were deleted in the repl
      prune(current) {
        const patterns = userPatternIds();
        if (!patterns.length) return;
        const all3 = read();
        const left = Object.entries(all3).filter(([id]) => id === NO_ID || id === current || patterns.includes(id));
        if (left.length < Object.keys(all3).length) write(Object.fromEntries(left));
      }
    };
  }

  // src/mixer/keep.ts
  function createKeep({ rt, M, mixes, store }) {
    const EVERY_MS = 500;
    const kept = createPatternStore("mixer-kept", "what you hear");
    const { toSnap, fromSnap } = mixes;
    const now = () => ({
      scene: M.scene,
      live: toSnap(store.lasting()),
      saved: toSnap(M.saved),
      marks: { ...M.marks },
      chain: M.steps,
      isPlaying: !!M.chain
    });
    let last = "";
    const save = () => {
      if (M.bankId === null || M.bankId === NO_ID) return;
      const mix = now();
      const text = JSON.stringify(mix);
      if (text === last) return;
      last = text;
      kept.set(M.bankId, mix);
    };
    const bringBack = () => {
      const mix = M.bankId !== null && M.bankId !== NO_ID ? kept.get(M.bankId) : void 0;
      last = "";
      M.steps = mix?.chain ?? [];
      M.place = atStart();
      if (!mix) return false;
      M.scene = mix.scene;
      M.marks = { ...mix.marks };
      store.replace(fromSnap(mix.live), fromSnap(mix.saved));
      const [first2] = M.steps;
      if (first2 && mix.isPlaying) {
        const snap = M.scenes[first2.scene];
        if (snap) {
          M.scene = first2.scene;
          store.replace(fromSnap(snap), fromSnap(snap));
        }
        M.place = { index: 0, now: first2, left: first2.cycles, to: null };
        M.chain = { at: null, isResuming: false };
      }
      last = JSON.stringify(now());
      return true;
    };
    const startOver = () => {
      M.marks = {};
      store.replace(mixes.empty(), M.saved);
      last = JSON.stringify(now());
    };
    const timer = setInterval(save, EVERY_MS);
    rt.listen("pagehide", save);
    rt.onCleanup(() => {
      clearInterval(timer);
      save();
    });
    return { save, bringBack, startOver, prune: kept.prune };
  }

  // src/mixer/scene-file.ts
  var KIND = "strudel-scripts scenes";
  var toFile = (scenes, chain) => JSON.stringify({ kind: KIND, version: 1, scenes, chain }, null, 2) + "\n";
  var isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
  var isNames = (x) => Array.isArray(x) && x.every((name) => typeof name === "string");
  var isParams = (x) => isObject(x) && Object.values(x).every(Number.isFinite);
  var isWithin = (x, most) => Number.isInteger(x) && Number(x) >= 1 && Number(x) <= most;
  function readChain(chain) {
    if (!Array.isArray(chain) || chain.length > MOST_STEPS) throw new Error("damaged");
    return chain.map((step) => {
      if (!isObject(step)) throw new Error("damaged");
      const { scene, glide, cycles } = step;
      if (!isWithin(scene, 9) || !isWithin(cycles, LONGEST) || typeof glide !== "boolean") throw new Error("damaged");
      return { scene, glide, cycles };
    });
  }
  function fromFile(text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch (e) {
    }
    if (!isObject(file) || file.kind !== KIND || !isObject(file.scenes)) throw new Error("not a file with scenes");
    if (file.version !== 1) throw new Error("made by a newer version");
    const scenes = Object.entries(file.scenes).map(([slot, scene]) => {
      if (!/^[1-9]$/.test(slot) || !isObject(scene)) throw new Error("damaged");
      const { muted, soloed, params } = scene;
      if (!isNames(muted) || !isNames(soloed) || !isParams(params)) throw new Error("damaged");
      return [slot, { muted, soloed, params }];
    });
    if (!scenes.length) throw new Error("empty");
    return { scenes: Object.fromEntries(scenes), chain: readChain(file.chain ?? []) };
  }
  function unknownNames(scenes, tracks, knobs) {
    const all3 = Object.values(scenes);
    const missing = (names, known) => [...new Set(names)].filter((name) => !known.includes(name));
    return {
      tracks: missing(
        all3.flatMap((s) => [...s.muted, ...s.soloed]),
        tracks
      ),
      knobs: missing(
        all3.flatMap((s) => Object.keys(s.params)),
        knobs
      )
    };
  }

  // src/shared/files.ts
  function download(name, content) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 6e4);
  }
  var BETWEEN = 200;
  var downloadAll = (files) => files.forEach((file, i) => i ? setTimeout(() => download(...file), i * BETWEEN) : download(...file));
  var choose = (accept, multiple = false) => new Promise((resolve) => {
    const input = document.createElement("input");
    Object.assign(input, { type: "file", accept, multiple });
    input.onchange = () => resolve([...input.files ?? []]);
    input.click();
  });
  var today = () => (/* @__PURE__ */ new Date()).toLocaleDateString("en-CA");
  var littleEndian = (fields) => {
    const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
    let at = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    return view.buffer;
  };
  var number = (value) => [4, value];
  var tag = (text) => [4, [...text].reduce((sum, c, i) => sum + c.charCodeAt(0) * 2 ** (8 * i), 0)];
  function wav(samples, { channels, rate, cues }) {
    const data = new Blob(samples);
    const frame = channels * 4;
    const fact = cues ? [] : [tag("fact"), number(4), number(data.size / frame)];
    const markers = cues?.length ? littleEndian([
      tag("cue "),
      number(4 + 24 * cues.length),
      number(cues.length),
      ...cues.flatMap((at, i) => [number(i + 1), number(at), tag("data"), number(0), number(0), number(at)]),
      tag("LIST"),
      number(4 + 14 * cues.length),
      tag("adtl"),
      // their names, which are empty
      ...cues.flatMap((_, i) => [tag("labl"), number(5), number(i + 1), [2, 0]])
    ]) : new ArrayBuffer(0);
    const header = littleEndian([
      tag("RIFF"),
      number(36 + 4 * fact.length + data.size + markers.byteLength),
      tag("WAVE"),
      tag("fmt "),
      [4, 16],
      [2, 3],
      // floating point
      [2, channels],
      [4, rate],
      [4, rate * frame],
      [2, frame],
      [2, 32],
      // bits
      ...fact,
      tag("data"),
      number(data.size)
    ]);
    return new Blob([header, data, markers], { type: "audio/wav" });
  }

  // src/mixer/scenes.ts
  function createScenes({
    M,
    mixer,
    mixes,
    store,
    evaluation,
    keep
  }) {
    const { toSnap, fromSnap } = mixes;
    const banks = createPatternStore("mixer-scenes", "scenes");
    const persist = () => banks.set(M.bankId ?? NO_ID, M.scenes);
    const remember = (stored = null, steps = null) => {
      const scenes = JSON.parse(JSON.stringify(M.scenes));
      M.sceneUndo = { at: performance.now(), bank: M.bankId, scenes, stored, steps };
    };
    const canUndo = () => !!M.sceneUndo && M.sceneUndo.bank === M.bankId;
    const { say, latest } = createMessages();
    const message = () => latest()?.keys?.length && !canUndo() ? null : latest();
    const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
    const replaceChain = (steps) => {
      mixer.pauseChain();
      M.steps = steps;
      M.place = atStart();
    };
    const load = (text) => {
      const { scenes, chain } = fromFile(text);
      remember(null, M.steps);
      M.scenes = scenes;
      replaceChain(chain);
      if (scenes[M.scene]) store.setSaved(fromSnap(scenes[M.scene]));
      persist();
      const unknown = unknownNames(scenes, M.tracks, Object.keys(M.knobs));
      const names = [...unknown.tracks, ...unknown.knobs];
      if (names.length) console.warn("mixer: the code does not have these tracks and knobs of the scenes:", unknown);
      const rest = names.length ? `, ${count(names.length, "name")} not in the code, see the console` : "";
      say(`${count(Object.keys(scenes).length, "scene")}${chain.length ? " and a chain" : ""} imported${rest}`, UNDO);
    };
    const open2 = (id, otherwise) => {
      id ||= NO_ID;
      if (id === M.bankId) return;
      keep.save();
      M.bankId = id;
      M.scenes = banks.get(id) ?? {};
      M.scene = 1;
      store.forget();
      if (M.scenes[1]) store.setSaved(fromSnap(M.scenes[1]));
      if (!keep.bringBack()) otherwise();
    };
    open2(activePatternId(), keep.startOver);
    banks.prune(M.bankId);
    keep.prune(M.bankId);
    evaluation.onReady(() => open2(openPatternId(), keep.startOver));
    evaluation.onSettled(() => open2(openPatternId(), () => {
    }));
    let holds = [];
    const hold = (source, scene, enter = store.enter) => {
      if (!M.scenes[scene]) return;
      holds.push({ source, enter: () => enter(scene) });
      enter(scene);
    };
    const release = (source) => {
      if (!holds.some((h) => h.source === source)) return;
      const wasLast = holds.at(-1).source === source;
      holds = holds.filter((h) => h.source !== source);
      if (!M.held || !wasLast) return;
      const last = holds.at(-1);
      if (last) last.enter();
      else store.leave();
    };
    const releaseAll = () => holds.map((h) => h.source).forEach(release);
    Object.assign(mixer, {
      save: () => mixer.storeScene(M.scene),
      recallScene: (n) => store.now(() => store.queueScene(n)),
      prepareScene: store.queueScene,
      storeScene(n) {
        const before = { scene: M.scene, saved: M.saved };
        const old = M.scenes[n];
        store.save();
        M.scene = n;
        const snap = toSnap(M.saved);
        if (JSON.stringify(snap) === JSON.stringify(old)) return;
        remember({ scene: n, before });
        M.scenes[n] = snap;
        persist();
        say(`scene ${n} ${old ? "replaced" : "stored"}`, UNDO);
      },
      clearScene(n) {
        if (!M.scenes[n]) return;
        remember();
        delete M.scenes[n];
        say("scene " + n + " cleared", UNDO);
        persist();
      },
      clearScenes() {
        if (!Object.keys(M.scenes).length) return;
        remember();
        M.scenes = {};
        say("all scenes cleared", UNDO);
        persist();
      },
      undoClear() {
        const u = M.sceneUndo;
        if (!u || !canUndo()) return;
        M.scenes = u.scenes;
        if (u.steps) replaceChain(u.steps);
        M.sceneUndo = null;
        if (u.stored?.scene === M.scene) {
          M.scene = u.stored.before.scene;
          store.setSaved(u.stored.before.saved);
        } else if (M.scenes[M.scene]) store.setSaved(fromSnap(M.scenes[M.scene]));
        say("scenes are as before");
        persist();
      },
      exportScenes() {
        if (!Object.keys(M.scenes).length) return say("no scenes to export");
        download(`scenes-${today()}.json`, new Blob([toFile(M.scenes, M.steps)], { type: "application/json" }));
        say("scenes exported");
      },
      async importScenes() {
        const [file] = await choose(".json,application/json");
        if (!file) return;
        try {
          load(await file.text());
        } catch (err) {
          say("import failed: " + err.message);
        }
      }
    });
    const undo = () => M.sceneUndo && { at: M.sceneUndo.at, run: canUndo() ? mixer.undoClear : null };
    return { hold, release, releaseAll, message, undo };
  }

  // src/mixer/knob-keys.ts
  function createKnobKeys({ M, mixer, knobs }) {
    const stored = createPatternStore("mixer-knob-keys", "the numbers of knobs");
    stored.prune(M.bankId);
    let bank = null;
    let keys = {};
    const current = () => {
      const id = M.bankId ?? NO_ID;
      if (id !== bank) keys = stored.get(id) ?? {};
      bank = id;
      return keys;
    };
    const numberOf = (name) => {
      const key = Object.entries(current()).find(([, knob]) => knob === name);
      return key && +key[0];
    };
    const change = (to) => {
      keys = to;
      stored.set(M.bankId ?? NO_ID, keys);
    };
    const without = (isGone) => Object.fromEntries(Object.entries(current()).filter(([n, name]) => !isGone(+n, name)));
    Object.assign(mixer, {
      assignKnob(n) {
        const selected = knobs.selected();
        if (!selected || isFaderSelected(M) || !Number.isInteger(n) || n < 1 || n > 9) return;
        change({ ...without((_, name) => name === selected), [n]: selected });
      },
      clearKnobKey: (n) => change(without((other) => other === n)),
      clearKnobKeys: () => change({})
    });
    return { numberOf, knobAt: (n) => current()[n] };
  }

  // src/shared/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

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
  var GLIDE2 = 0.02;
  function createDrawing(param, begin) {
    let points = [];
    return (curve, now, at = now) => {
      const change = Math.max(now, at);
      const heard = points.length ? points : [[now, 0]];
      const before = heard.filter(([t]) => t > now && t < change);
      const start = change <= begin ? begin : change + GLIDE2;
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
  var between2 = (min, max) => (v) => Math.min(max, Math.max(min, v));
  var num2 = (v, otherwise) => v === void 0 ? otherwise : Number(v);
  var stages = (p) => ["attack", "decay", "sustain", "release"].map((stage) => p + stage);
  var has = (...controls) => (v) => controls.every((c) => v[c] !== void 0);
  var OSCILLATORS = ["triangle", "square", "sawtooth", "sine", "user", "tri", "sqr", "saw", "sin"];
  var PULSES = ["pulse", "dco"];
  var FM_SYNTHS = [...OSCILLATORS, "supersaw", ...PULSES, "complex"];
  var RESONATORS = ["modal", "string", "sympathetic"];
  var PITCHED_SYNTHS = [...FM_SYNTHS, "sbd", "goabd", ...RESONATORS];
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
  var hasWarp = (v) => isWavetable(v) || isSynth(v, ["dco", "complex"]);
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
  var tableTargets = (p, has2) => {
    const hasLfo = (v) => has2(v) && num2(v[p + "depth"], 1) !== 0;
    return {
      [p]: { scale: same, ready: has2 },
      [p + "rate"]: { scale: same, ready: (v) => hasLfo(v) && v[p + "sync"] == null },
      [p + "sync"]: { scale: same, times: cps, ready: hasLfo },
      [p + "skew"]: { scale: same, ready: hasLfo },
      [p + "depth"]: { scale: same, ready: hasLfo },
      [p + "dc"]: { scale: same, ready: hasLfo }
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
  var canVibrate = (v) => hasFm(v) || isSynth(v, RESONATORS) || isSample(v) || isSoundfont(v);
  var hasVibrato = (v) => Number(v.vib) > 0 && canVibrate(v);
  var hasDelay = (v) => Number(v.delay) > 0 && v.delaytime !== 0 && v.delayfeedback !== 0;
  var NOTE_TARGETS = {
    // level
    gain: { scale: curved, times: (v) => curved(num2(v.velocity, 1)) },
    velocity: { scale: curved, as: "gain", times: (v) => curved(num2(v.gain, 0.8)) },
    postgain: { scale: curved },
    pan: { scale: (v) => between2(-1, 1)(2 * v - 1) },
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
    compressor: { scale: between2(-100, 0) },
    compressorRatio: { scale: between2(1, 20), ready: has("compressor") },
    compressorKnee: { scale: between2(0, 40), ready: has("compressor") },
    compressorAttack: { scale: between2(0, 1), ready: has("compressor") },
    compressorRelease: { scale: between2(0, 1), ready: has("compressor") },
    tremolo: { scale: same, ready: (v) => v.tremolosync == null },
    tremolosync: { scale: same, times: cps },
    tremoloskew: { scale: same, ready: hasTremolo },
    phaserrate: { scale: same, ready: hasPhaser },
    phasersweep: { scale: same, times: () => 2, ready: hasPhaser },
    phasercenter: { scale: same, ready: hasPhaser },
    phaserdepth: { scale: (v) => 2 - between2(0, 1.9)(v * 2), ready: hasPhaser },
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
    spread: { scale: between2(0, 1), ready: (v) => (isSynth(v, ["supersaw"]) || isWavetable(v)) && num2(v.unison, 5) > 1 },
    ...Object.fromEntries(
      Object.entries({
        dco: ["dcoramp", "dcopulse", "dcosub"],
        complex: ["foldbias", "foldwidth", "cross", "crossratio", "crossback", "crossfold", "selfmod", "complexsub"]
      }).flatMap(
        ([sound, controls]) => controls.map((control) => [
          control,
          { scale: same, as: partName(control), ready: (v) => isSynth(v, [sound]) }
        ])
      )
    ),
    ...Object.fromEntries(
      ["structure", "brightness", "damping", "position"].map((control) => [
        control,
        { scale: between2(0, 1), as: partName(control), ready: (v) => isSynth(v, RESONATORS) }
      ])
    ),
    pw: { scale: same, ready: (v) => isSynth(v, PULSES) },
    pwrate: { scale: same, ready: (v) => isSynth(v, PULSES) && v.pwsweep !== 0 },
    pwsweep: { scale: same, ready: (v) => isSynth(v, PULSES) && v.pwsweep !== 0 },
    ...tableTargets("wt", isWavetable),
    ...tableTargets("warp", hasWarp),
    ...Object.assign({}, ...MODULATORS.map(fmTargets))
  };
  var lfosOf = (v) => {
    const lfos2 = v.lfo;
    return [...lfos2?.__ids ?? []].map((id) => ({ id: String(id), lfo: lfos2[id] }));
  };
  var settingOf = (v, name) => {
    const [lfo, id, setting] = name.split("/");
    return setting ? v[lfo]?.[id]?.[setting] : v[name];
  };
  var startOf2 = (v, { control = "", subControl }) => {
    if (subControl) return;
    if (["s", "note", "freq"].includes(control)) return hasFm(v) ? startHz(v) : void 0;
    const target = [NOTE_TARGETS[control] ?? []].flat().find(({ ready }) => ready?.(v) ?? true);
    if (typeof v[control] !== "number") return;
    if (!target) return orbitTargets()[control] && (orbitTargets()[control].scale(v[control]) || 1);
    if (target.as || target.parts) return;
    return target.scale(v[control]) * (target.times?.(v) ?? 1) || 1;
  };
  var lfoTargets = (v) => lfosOf(v).flatMap(({ id, lfo }) => {
    const synced = lfo.sync !== void 0;
    const times = {
      rate: synced ? void 0 : 1,
      sync: cps(),
      depth: lfo.depthabs == null ? startOf2(v, lfo) : void 0,
      depthabs: 1,
      skew: 1,
      dcoffset: 1
    };
    return Object.entries(times).flatMap(
      ([setting, times2]) => times2 === void 0 ? [] : [{ name: `lfo/${id}/${setting}`, as: "lfo_" + id, setting, times: times2 }]
    );
  });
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
    vib: { ready: canVibrate },
    pwsweep: { ready: (v) => isSynth(v, PULSES) },
    wtdepth: { ready: isWavetable },
    warpdepth: { ready: hasWarp },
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
  var heldFor = (v, seconds) => {
    if (isSynth(v, RESONATORS) && !isHeld(v)) return Infinity;
    return isWavetable(v) ? seconds * Math.min(1, num2(v.clip, 1)) : seconds;
  };
  var tableEnvelope = (p, has2) => {
    const own = [p + "env", ...stages(p)];
    return {
      controls: [p, ...own],
      as: p,
      ready: (v) => has2(v) && any(...own)(v),
      curve: (v, seconds) => tableCurve(v, p, heldFor(v, seconds))
    };
  };
  var pitchControls = ["penv", ...stages("p")];
  var isHeld = any("clip", "loop", "release");
  var pitchEnvelope = {
    controls: [...pitchControls, "panchor"],
    as: "note",
    curve: (v, seconds) => pitchCurve(v, isSample(v) && !isHeld(v) ? Infinity : heldFor(v, seconds))
  };
  var NOISES = ["pink", "blue", "white", "brown", "crackle"];
  var levelOf = (v) => {
    if (isSynth(v, ["supersaw"])) return [0.3 / Math.sqrt(between2(1, 100)(num2(v.unison, 5))), SYNTH_LEVEL];
    if (isSynth(v, [...OSCILLATORS, ...NOISES, ...PULSES, "complex", "bytebeat"])) return [1, SYNTH_LEVEL];
    if (isSynth(v, RESONATORS)) return [1, PLAIN_LEVEL];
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
    curve: (v, seconds, before) => levelCurve(v, before, ...levelOf(before), heldFor(before, seconds)),
    part: (handle, v, { inputOf }) => isSample(v) ? inputOf(handle.node) : handle.node
    // samples add a gain for cut
  };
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
    wtenv: tableEnvelope("wt", isWavetable),
    warpenv: tableEnvelope("warp", hasWarp),
    // it is in cents, but of a synth only the frequency can be reached
    penvHz: {
      ...pitchEnvelope,
      // it bends what FM makes of the note, but not the modulators, which one parameter can't do
      ready: (v) => hasHz(v) && !fmEdges(v).length && !isSynth(v, ["sbd", "goabd"]) && baseHz(v) > 0 && any(...pitchControls)(v),
      add: (now, before, v) => baseHz(v) * octaves(v) * (2 ** ((now - before) / 1200) - 1)
    },
    penvCents: { ...pitchEnvelope, ready: (v) => hasCents(v) && any(...pitchControls)(v) }
  };
  var resets = (v) => Number(v.delay) > 0;
  var ORBIT_TARGETS = {
    djf: { scale: same, params: (o) => [o.djfNode?.parameters.get("value")] },
    delaytime: { scale: same, params: (o) => [o.delayNode?.delayTime], ready: hasDelay, resets },
    delaysync: {
      scale: (v) => v / cps(),
      params: (o) => [o.delayNode?.delayTime],
      ready: (v) => hasDelay(v) && v.delaytime === void 0,
      resets
    },
    delayfeedback: { scale: between2(0, 0.98), params: (o) => [o.delayNode?.feedback], ready: hasDelay, resets }
  };
  var orbitTargets = () => Object.assign({}, ORBIT_TARGETS, ...extensions().map((x) => x.live));

  // src/mixer/ask-again.ts
  function createAskAgain({ M, quantize }) {
    let playing2;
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
      playing2 = pat;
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
          const value = found?.length === same2.length ? settingOf(found[i], control) : void 0;
          return typeof value === "number" ? value : void 0;
        };
        let last = settingOf(same2[i], control);
        const other = pick(moved);
        if (other === void 0 || other === last) return;
        return (mix) => {
          if (pat === playing2) last = pick(notesAt(h.whole.begin, mix)) ?? last;
          return last;
        };
      };
    };
    return { start, about };
  }

  // src/mixer/live-knobs.ts
  var DRAG = 0.015;
  var LAND = 5e-3;
  var FADE_IN = 0.01;
  var UNIT = 0.3;
  var OWN = /* @__PURE__ */ new Set([...Object.keys(NOTE_TARGETS), ...Object.values(ENVELOPE_TARGETS).flatMap((t) => t.controls)]);
  var marks = {};
  var SPRINGS = /* @__PURE__ */ new Set();
  var markOf = (control) => {
    if (!marks[control]) {
      const target = orbitTargets()[control];
      if (OWN.has(control) || target) marks[control] = Symbol(control);
      if (target?.springs) SPRINGS.add(control);
    }
    return marks[control];
  };
  var markIn = (v, control) => {
    const mark = markOf(control);
    return mark && v[mark];
  };
  var knobOf = (v, control, mix) => {
    const from = markIn(v, control);
    const value = v[control];
    return from && typeof value === "number" && value === from.read(mix) ? { ...from, value } : null;
  };
  function createLiveKnobs({
    rt,
    M,
    quantize,
    audio,
    buttons
  }) {
    const sources = globalThis.__mixerKnobSources ??= /* @__PURE__ */ new Map();
    const mark = (pat, key, read) => {
      const withValue = pat.withValue;
      pat.withValue = function(fn) {
        return withValue.call(this, (v) => {
          const result = fn(v);
          if (!isControls(result)) return result;
          const controls = Object.keys(result).filter((c) => result[c] === v);
          const symbols = controls.flatMap((c) => markOf(c) ?? []);
          if (controls.some((c) => SPRINGS.has(c))) buttons.spring(key);
          return Object.assign(result, Object.fromEntries(symbols.map((mark2) => [mark2, { key, read }])));
        });
      };
      return pat;
    };
    const arriving = /* @__PURE__ */ new WeakSet();
    const held = /* @__PURE__ */ new WeakMap();
    audio.onConnect((node, dest) => {
      if (dest instanceof AudioParam) watchLfo(node);
      if (arriving.delete(node) && dest instanceof GainNode) {
        held.set(dest, dest.gain.value);
        dest.gain.value = 0;
      } else if (held.has(node) && node instanceof GainNode && dest instanceof AudioParam) {
        const { currentTime } = node.context;
        node.gain.setValueAtTime(0, currentTime);
        node.gain.linearRampToValueAtTime(held.get(node), currentTime + FADE_IN);
        held.delete(node);
        freeLfo(dest);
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
          try {
            disconnect.call(node, dest);
          } catch (e) {
          }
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
      const undo = watchSound(v.bank ? v.bank + "_" + name : name, "live knobs", (value, handle) => {
        const { bmod } = value;
        Object.values(bmod ?? {}).forEach((m) => m.see?.(handle));
      });
      if (undo) unwatch.push(undo);
    };
    rt.onCleanup(() => unwatch.forEach((undo) => undo()));
    const start = (v, find2) => {
      const starts = Object.entries(STARTS).filter(
        ([control, { ready, unless }]) => v[control] === 0 && ready(v) && find2(control) && !unless?.some(find2)
      );
      return starts.length ? { ...v, ...Object.fromEntries(starts.map(([c]) => [c, TOO_LITTLE_TO_HEAR])) } : v;
    };
    const modulate = (v, find2, note) => {
      const modulators = {};
      const done = /* @__PURE__ */ new Set();
      for (const [name, { controls, as, ready }] of Object.entries(ENVELOPE_TARGETS)) {
        if (!ready(v)) continue;
        const reads = controls.flatMap((control) => {
          const from = find2(control);
          return from ? [[control, from.read]] : [];
        });
        const envelope = reads.length && envelopeBus(name, v, reads, note);
        if (!envelope) continue;
        if (envelope.see) watch(v);
        modulators["knob_" + name] = { control: as, ...envelope, dc: 0, depthabs: UNIT };
        reads.forEach(([control]) => done.add(control));
      }
      for (const [control, targets] of Object.entries(NOTE_TARGETS)) {
        const from = done.has(control) ? null : find2(control);
        if (!from) continue;
        const variants = [targets].flat();
        const i = variants.findIndex(({ ready }) => ready?.(v) ?? true);
        if (i < 0) continue;
        const { scale, as = control, times, parts } = variants[i];
        const bus = busFor(control + (i || ""), scale, from);
        if (!bus) return v;
        const all3 = parts?.(v) ?? [{ as, times: times?.(v) ?? 1 }];
        if (all3.some(({ find: find3 }) => find3)) watch(v);
        all3.forEach(({ as: as2, times: times2, find: find3 }, n) => {
          const see = find3 && ((handle) => nameNodes(handle, as2, find3(handle, audio.links)));
          const modulator = { control: as2, bus, dc: -scale(from.value), depthabs: UNIT * times2, ...see && { see } };
          modulators["knob_" + control + (n || "")] = modulator;
        });
      }
      for (const { name, as, setting, times } of lfoTargets(v)) {
        const from = find2(name);
        const bus = from && busFor(name, (x) => x, from);
        if (!bus) continue;
        modulators["knob_" + name] = { control: as, subControl: setting, bus, dc: -from.value, depthabs: UNIT * times };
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
    const follow = (v, find2, begin, starts) => {
      if (v.orbit === void 0) return;
      for (const [control, { ready, each, resets: resets2 }] of Object.entries(orbitTargets())) {
        const id = v.orbit + ":" + control;
        if (each?.(v) && differs(id, begin, v[control], starts)) {
          following.delete(id);
          continue;
        }
        const from = ready?.(v) === false ? null : find2(control);
        if (from) {
          const last = (from.note ? void 0 : following.get(id)?.last) ?? from.read(M.live);
          following.set(id, { orbit: v.orbit, control, read: from.read, last });
        } else if (v[control] !== void 0 || resets2?.(v)) {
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
          const find2 = (control) => {
            const direct = knobOf(v, control, mix) ?? knobOf(v, control, quantize.mixAt(h.part.begin, controls));
            if (direct) return direct;
            const value = settingOf(v, control);
            const read = typeof value === "number" && again(h, control);
            return read ? { key, read, value, note: true } : null;
          };
          const started = start(v, find2);
          const starts = +h.part.begin === +h.whole.begin;
          follow(started, find2, h.whole.begin.valueOf(), starts);
          if (!starts && !h.context?.processParts) return h.withValue(() => started);
          const early = v.stretch === void 0 ? 0 : 0.04;
          const begin = startOf(h.whole.begin.valueOf());
          const note = {
            key,
            begin: begin === void 0 ? void 0 : begin - early,
            seconds: h.duration.valueOf() / cps()
          };
          return h.withValue(() => modulate(started, find2, note));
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
        const target = orbitTargets()[f.control];
        const orbit = ctrl?.nodes[f.orbit];
        if (!orbit || !target) return;
        target.params(orbit, f.orbit).forEach((param) => {
          const [to, now] = [target.scale(value), ctrl.audioContext.currentTime];
          if (param && target.jumps) param.cancelScheduledValues(now).setValueAtTime(to, Math.max(now, at ?? 0));
          else if (param) glide(param, to, now, at);
        });
      });
    };
    const timer = setInterval(() => sync(), 15);
    quantize.onLand((time) => sync(time - 4 * LAND));
    rt.onCleanup(nameWorkletParams());
    rt.onCleanup(() => clearInterval(timer));
    const nameOf = (v, control) => markIn(v, control)?.key;
    return { mark, apply, nameOf };
  }

  // src/mixer/fills.ts
  var GRIDS = [
    ["cycle", 1],
    ["step", 4],
    ["step", 8],
    ["step", 16]
  ];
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
    const count = globalThis.__mixerFillCount ??= {
      used: false,
      steps: 1,
      bySlot: /* @__PURE__ */ new Map(),
      next: 0,
      press: null,
      at: 0,
      t: 0
    };
    const ALL = "";
    const controlsOf = /* @__PURE__ */ new Map();
    let hasOther = false;
    let counted = null;
    let pending = false;
    const wantsFill = () => KS.held && performance.now() - KS.at >= TAP_MS;
    const fireShot = () => {
      const t = performance.now();
      M.tracks.forEach((k) => fillSeen.has(k) && KS.shots.set(k, t));
      KS.shots.set(ALL, t);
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
    const stepsNow = () => M.fillQuant === "step" ? M.fillSteps : 1;
    const slotAt = (cycle, steps) => Math.floor(cycle * steps + 1e-9);
    const fillOn = (key, time, scheduling) => {
      const steps = stepsNow();
      const slot = slotAt(time, steps);
      if (!scheduling) return fillState.get(key)?.hist.get(slot) ?? wantsFill();
      const now = performance.now();
      let st = fillState.get(key);
      if (!st || now - st.t > 1e3) fillState.set(key, st = { steps, last: null, hist: /* @__PURE__ */ new Map(), t: now });
      if (st.steps !== steps) {
        if (st.last !== null) {
          const on = st.hist.get(st.last);
          st.last = slotAt(st.last / st.steps, steps);
          st.hist = /* @__PURE__ */ new Map([[st.last, on]]);
        }
        st.steps = steps;
      }
      st.t = now;
      const known = st.hist.get(slot);
      if (known !== void 0) return known;
      let want = wantsFill();
      if (st.last !== null && slot < st.last) return want;
      const shot = KS.shots.get(key);
      if (shot !== void 0) {
        if (now - shot < SHOT_TTL_MS) want = true;
        KS.shots.delete(key);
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
    const mark = (pat, when) => asPattern(pat).withContext((context) => ({ ...context, [when]: true }));
    const from = (pat, x) => typeof x === "function" ? x(pat) : x;
    const strip = (v) => {
      if (!isControls(v) || !("_fillSet" in v)) return v;
      const { _fillSet, ...rest } = v;
      return rest;
    };
    const pass = (key, h, scheduling) => {
      const { inFills, betweenFills } = h.context ?? {};
      if (!inFills && !betweenFills) return true;
      fillSeen.add(key);
      return fillOn(key, (h.whole?.begin ?? h.part.begin).valueOf(), scheduling) ? !betweenFills : !inFills;
    };
    const locks = (key, h, scheduling) => {
      const event = h.value;
      if (!isControls(event) || !isControls(event._fillSet)) return h;
      const locked = { ...event, ...event._fillSet };
      if (!fillOn(key, (h.whole?.begin ?? h.part.begin).valueOf(), scheduling)) return h;
      return h.withValue(() => locked);
    };
    const countIn = (begin, slot, steps) => {
      const now = performance.now();
      if (begin < count.at - 1) Object.assign(count, { next: 0, press: null });
      if (begin < count.at - 1 || now - count.t > 1e3 || count.steps !== steps) count.bySlot.clear();
      Object.assign(count, { steps, at: begin, t: now });
      const known = count.bySlot.get(slot);
      if (known !== void 0) return known;
      const on = fillOn(ALL, slot / steps, true);
      if (on && (count.press !== KS.at || slot % steps === 0)) count.next++;
      count.press = on ? KS.at : null;
      const n = on ? count.next - 1 : count.next;
      count.bySlot.set(slot, n);
      count.bySlot.delete(slot - FILL_HISTORY);
      return n;
    };
    const withCount = (pat) => new Pattern((state) => {
      if (!count.used || !state.controls?.cyclist) return pat.query(state);
      const { begin, end } = state.span;
      const steps = stepsNow();
      const parts = [];
      const first2 = slotAt(begin.valueOf(), steps);
      for (let slot = first2; slot === first2 || slot < end.valueOf() * steps - 1e-9; slot++) {
        const n = countIn(begin.valueOf(), slot, steps);
        if (parts.at(-1)?.n === n) continue;
        parts.push({ n, from: slot === first2 ? begin : begin.sub(begin).add(slot).div(steps) });
      }
      return parts.flatMap(({ from: from2, n }, i) => {
        const to = parts[i + 1]?.from ?? end;
        counted = n;
        try {
          return pat.query(state.withSpan((span) => span.withTime((t) => t === begin ? from2 : to)));
        } finally {
          counted = null;
        }
      });
    });
    const decide = (pat) => new Pattern((state) => {
      if (state.controls?.cyclist) {
        const [begin, end] = [state.span.begin.valueOf(), state.span.end.valueOf()];
        const steps = stepsNow();
        const first2 = slotAt(begin, steps);
        for (let slot = first2; slot === first2 || slot < end * steps - 1e-9; slot++)
          if (count.used) countIn(begin, slot, steps);
          else fillOn(ALL, slot / steps, true);
      }
      return pat.query(state);
    });
    const bySlot = (pat) => new Pattern((state) => {
      const { begin, end } = state.span;
      const steps = stepsNow();
      const cuts = [begin];
      for (let slot = slotAt(begin.valueOf(), steps) + 1; slot < end.valueOf() * steps - 1e-9; slot++)
        cuts.push(begin.sub(begin).add(slot).div(steps));
      return cuts.flatMap(
        (from2, i) => pat.query(state.withSpan((span) => span.withTime((t) => t === begin ? from2 : cuts[i + 1] ?? end)))
      );
    });
    const countAt = (cycle) => counted ?? count.bySlot.get(slotAt(cycle, count.steps)) ?? count.next;
    const apply = (pat, key) => {
      const controls = /* @__PURE__ */ new Set();
      controlsOf.set(key, controls);
      return withCount(applyFills(pat, key, controls));
    };
    const applyFills = (pat, key, controls) => pat.withHaps((haps, state) => {
      const scheduling = !!state.controls?.cyclist;
      for (const { value, context } of haps) {
        if (!isControls(value)) continue;
        for (const from2 of [context?.inFills && value, value._fillSet])
          if (isControls(from2)) Object.keys(from2).forEach((name) => controls.add(name));
      }
      return haps.filter((h) => pass(key, h, scheduling)).map((h) => locks(key, h, scheduling));
    }).withValue(strip);
    defineMethod(rt, "fill", function(alt) {
      pending = true;
      return stack(mark(this, "betweenFills"), mark(from(this, alt), "inFills"));
    });
    defineMethod(rt, "fillAdd", function(extra) {
      pending = true;
      return stack(this, mark(from(this, extra), "inFills"));
    });
    defineMethod(rt, "fillSet", function(locks2) {
      pending = true;
      return this.set(asPattern(locks2).withValue((v) => ({ _fillSet: v })));
    });
    defineMethod(rt, "perFill", function() {
      count.used = true;
      return new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const cycle = span.begin.sam();
          const by = cycle.sub(countAt(span.begin.valueOf()));
          const there = span.withTime((t) => t.sub(by));
          return this.query(state.setSpan(there)).map((h) => h.withSpan((s) => s.withTime((t) => t.add(by))));
        })
      );
    });
    const applyOther = (make, controls = /* @__PURE__ */ new Set()) => {
      const before = pending;
      pending = false;
      try {
        const pat = make();
        if (pending) {
          hasOther = true;
          fillSeen.add(ALL);
        }
        return applyFills(bySlot(pat), ALL, controls);
      } finally {
        pending = before;
      }
    };
    const stateOf = (k) => {
      const st = fillState.get(k);
      const on = !!st && st.last !== null && performance.now() - st.t < 1e3 && !!st.hist.get(st.last);
      const want = wantsFill() || KS.shots.has(k);
      return want ? on ? "on" : "waiting" : on ? "ending" : "off";
    };
    const label = (k) => {
      if (!fillSeen.has(k)) return "&nbsp;";
      return {
        on: '<b style="outline:1px solid;padding:0 3px;border-radius:2px">FILL</b>',
        waiting: "… fill",
        ending: "FILL …",
        off: "fill"
      }[stateOf(k)];
    };
    const otherLabel = () => ({
      on: '<b style="color:var(--mx-fg);outline:1px solid;outline-offset:2px;border-radius:1px">FILL</b>',
      waiting: '<span style="color:var(--mx-changed)">fill</span>',
      ending: '<span style="color:var(--mx-changed)">FILL</span>',
      off: "fill"
    })[fillSeen.has(ALL) ? stateOf(ALL) : "off"];
    evaluation.onStart(() => {
      fillSeen.clear();
      pending = hasOther = false;
    });
    evaluation.onSettled(() => {
      if (!hasOther) fillSeen.delete(ALL);
      if (!M.tracks.length) return;
      fillState.forEach((_, k) => k !== ALL && !M.tracks.includes(k) && fillState.delete(k));
      controlsOf.forEach((_, k) => !M.tracks.includes(k) && controlsOf.delete(k));
    });
    const followingGrid = ([quant, steps]) => {
      const i = GRIDS.findIndex(([q, n]) => q === quant && (q === "cycle" || n === steps));
      return GRIDS[(i + 1) % GRIDS.length];
    };
    Object.assign(mixer, {
      setFillQuant(mode, steps) {
        M.fillQuant = mode === "step" ? "step" : "cycle";
        if (steps && steps > 0) M.fillSteps = steps;
        prefs.save();
      },
      cycleFillGrid() {
        const [quant, steps] = followingGrid([M.fillQuant, M.fillSteps]);
        mixer.setFillQuant(quant, quant === "step" ? steps : void 0);
      }
    });
    return {
      followingGrid,
      press,
      release,
      cancel,
      label,
      otherLabel,
      apply,
      applyOther,
      decide,
      fillSeen,
      controlsOf: (key) => controlsOf.get(key) ?? [],
      isUsed: () => fillSeen.has(ALL) || M.tracks.some((k) => fillSeen.has(k)),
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
    const LEAD2 = 4 * RAMP;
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
    const tag2 = (pat, key) => pat.withValue((v) => {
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
    const isSilent = (o) => tracksOn(o).length > 0 && tracksOn(o).every((k) => isMuted(k, M.live));
    const syncOrbits = (at) => {
      refreshGates();
      const s = M.live;
      const hears = extensions().filter((x) => x.muted);
      const tc = s.soloed.size > 0 && at === void 0 ? SOLO_RAMP : RAMP;
      gates.forEach((e, node) => {
        const live = ctrl?.nodes?.[e.orbit];
        if (!live || live.summingNode !== node && live.reverbNode !== node && live.delayNode !== node) {
          return gates.delete(node);
        }
        if (!e.gate) return;
        const keys = users.get(e.orbit);
        if (!keys?.size) return;
        const g = isSilent(e.orbit) ? 0 : 1;
        if (e.dry) hears.forEach((x) => x.muted(e.orbit, !g, at));
        if (e.g !== g) {
          const now = ctrl.audioContext.currentTime;
          e.gate.gain.cancelScheduledValues(now);
          e.gate.gain.setTargetAtTime(g, Math.max(now, at ?? 0), tc);
          e.g = g;
        }
      });
    };
    const timer = setInterval(syncOrbits, 15);
    quantize.onLand((time) => syncOrbits(time - LEAD2));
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
      isSilent,
      sync: () => syncOrbits(),
      gates,
      nativeConnect,
      links: { inputOf, inputsOf },
      onConnect: (fn) => connectFns.push(fn),
      tag: tag2,
      trackOf,
      uses,
      tracksOn,
      orbitsFor: (key) => [...orbitsOf.get(key) ?? []],
      covered,
      forget
    };
  }

  // src/mixer/tracks.ts
  function createTracks({
    M,
    mixer,
    store,
    mutes,
    audio,
    fills,
    perScene,
    evaluation,
    quantize
  }) {
    const { isMuted, flip } = mutes;
    const DUCK_KEYS = ["duckorbit", "duckattack", "duckdepth"];
    let anon = 0;
    let declared = [];
    let marks2 = [];
    evaluation.onStart(() => {
      anon = 0;
      declared = [];
      marks2 = [];
    });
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
    evaluation.onReady(() => {
      M.tracks.splice(0, Infinity, ...declared);
      marks2.splice(0).forEach(([key, mark]) => applyMark(key, mark));
    });
    const wrap = (register) => function(id) {
      const { name, mark } = parseId(id);
      const anonymous = name === void 0 || name === "" || name === "$";
      const key = anonymous ? "$" + anon++ : String(name);
      audio.forget(key);
      fills.declare(key);
      if (!declared.includes(key)) declared.push(key);
      marks2.push([key, mark]);
      return register.call(
        quantize.track(audio.tag(fills.apply(perScene.apply(this), key), key)),
        anonymous ? "$" : name
      );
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
    buttons,
    scenes,
    morph,
    session,
    knobs,
    knobKeys,
    all: all3,
    fills,
    quantize
  }) {
    const { queueing, launch, releaseAll } = session;
    const momentary = () => M.mode === "momentary" && !M.preparing;
    const change = (now, queue) => {
      quantize.land();
      if (!queueing()) return now();
      queue();
      if (!M.preparing) launch();
    };
    const edit = (fn) => change(
      () => store.edit(fn),
      () => store.queue(fn)
    );
    const switchTo = (name, value, source) => {
      if (momentary()) return buttons.springs(name) ? mixer.set(name, value) : buttons.hold(source, name, value);
      change(
        () => mixer.set(name, value),
        () => store.queue((s) => s.presses[name] = value)
      );
    };
    const press = (name, source) => {
      quantize.land();
      const { params, presses } = !momentary() && M.staged || { params: null, presses: {} };
      switchTo(name, buttons.other(name, { ...params ?? M.live.params, ...presses }), source);
    };
    const moveFader = (pos) => {
      quantize.land();
      if (!M.fader) store.takeOver(pos);
      const land = store.moveFader(clamp01(pos));
      if (land)
        change(
          () => land(store.lasting()),
          () => store.queue(land)
        );
    };
    mixer.setFader = moveFader;
    const goTo = (queue) => change(() => store.now(queue), queue);
    const settle = () => {
      const { launchQuant = M.launchQuant, fillGrid, view = M.view } = M.picked;
      M.picked = {};
      if (launchQuant !== M.launchQuant) mixer.setLaunchQuant(launchQuant);
      if (fillGrid) mixer.setFillQuant(fillGrid[0], fillGrid[0] === "step" ? fillGrid[1] : void 0);
      if (view !== M.view) mixer.setView(view);
    };
    const settleOthers = (menu) => {
      if (Object.keys(M.picked).some((other) => other !== menu)) settle();
    };
    return {
      settle,
      // with the mouse: a menu opens at what is set, and a choice applies at once
      openMenu(menu) {
        settleOthers(menu);
        M.picked = menu === "fillGrid" ? { fillGrid: [M.fillQuant, M.fillSteps] } : { launchQuant: M.launchQuant };
      },
      choose(picked) {
        M.picked = picked;
        settle();
      },
      pickLaunchQuant() {
        settleOthers("launchQuant");
        M.picked.launchQuant = quantize.following(M.picked.launchQuant ?? M.launchQuant);
      },
      pickFillGrid() {
        settleOthers("fillGrid");
        M.picked.fillGrid = fills.followingGrid(M.picked.fillGrid ?? [M.fillQuant, M.fillSteps]);
      },
      pickView() {
        settleOthers("view");
        M.picked.view = followingView(M.picked.view ?? M.view);
      },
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
      recallScene(n, source) {
        if (momentary()) scenes.hold(source, n);
        else goTo(() => store.queueScene(n));
      },
      // a morph has its own boundaries
      morphScene(n, source) {
        quantize.land();
        if (momentary() && M.morphLen)
          scenes.hold(source, n, morph.enter);
        else if (M.preparing) store.queueScene(n, M.morphLen);
        else mixer.morphScene(n);
      },
      morphBack() {
        quantize.land();
        if (M.preparing) store.queueRevert(M.morphLen);
        else mixer.morphBack();
      },
      revert: () => goTo(() => store.queueRevert()),
      morphRestore() {
        quantize.land();
        if (M.preparing) store.queueRestore(M.morphLen);
        else mixer.morphRestore();
      },
      restore: () => goTo(() => store.queueRestore()),
      cancel() {
        M.picked = {};
        quantize.land();
        store.cancel();
        if (!M.chain) morph.stop();
      },
      fill: { press: fills.press, release: fills.release, cancel: fills.cancel },
      press,
      // the knob that has this number. A button has nothing to turn, so that is pressed.
      pickKnob(n, source) {
        const name = knobKeys.knobAt(n);
        if (!name || !M.knobs[name]) return;
        if (buttons.is(name)) press(name, source);
        else M.selected = name;
      },
      moveFader,
      turnKnob(by, source) {
        if (isFaderSelected(M)) return moveFader(faderView(M).pos + by);
        const name = knobs.selected();
        if (!name) return;
        if (buttons.is(name)) switchTo(name, knobs.fromPos(name, by > 0 ? 1 : 0), source);
        else if (all3.isOn()) {
          const { min, max, step = 0 } = M.knobs[name];
          all3.turn(name, Math.sign(by) * Math.max(Math.abs(by), step / (max - min)), momentary());
        } else mixer.nudgePos(name, by);
      },
      // by a drag of one of them
      turnAll: (name, by) => all3.turn(name, by, momentary()),
      snapKnob(source) {
        if (isFaderSelected(M)) return moveFader(0);
        const name = knobs.selected();
        if (!name) return;
        if (buttons.is(name)) switchTo(name, knobs.saved(name), source);
        else if (all3.isOn()) all3.snap(name, momentary());
        else mixer.set(name, knobs.saved(name));
      },
      // a key or pad was let go
      release(source) {
        mutes.release(source);
        buttons.release(source);
        scenes.release(source);
      },
      // what comes next in this gesture lands together at its end
      prepare() {
        releaseAll();
        M.preparing = true;
      },
      // the end of a gesture, such as letting go of alt: prepared changes are complete
      finish() {
        M.preparing = false;
        releaseAll();
        settle();
        launch();
      },
      // the gesture was interrupted: drop what it prepared, but what waits for a boundary still lands
      abandon() {
        M.preparing = false;
        M.picked = {};
        releaseAll();
        if (M.staged?.at === null) store.cancel();
      }
    };
  }

  // src/shared/accents.ts
  var isAccent = (e) => e.key === "Dead" || e.keyCode === 229;
  function createFocusKeeper() {
    let unfocused = null;
    return {
      unfocus(code) {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement) || el === document.body) return;
        unfocused = { el, code };
        el.blur();
      },
      refocus() {
        if (unfocused && document.activeElement === document.body) unfocused.el.focus({ preventScroll: true });
        unfocused = null;
      },
      isFor: (code) => unfocused?.code === code,
      // the key that took the focus away
      moveTo(code) {
        if (unfocused) unfocused.code = code;
      }
    };
  }

  // src/mixer/keyboard.ts
  function createKeyboard({
    rt,
    M,
    mixer,
    actions,
    quantize,
    morph,
    scenes,
    chain,
    all: all3,
    recorder
  }) {
    const down = /* @__PURE__ */ new Set();
    const TAP_MS = 400;
    let tap = null;
    let tapped = null;
    let held = 0;
    let isShiftTap = false;
    let pressedAt = -Infinity;
    let shiftNow = false;
    const createClearing = (clear, clearAll) => {
      let isArmed = false;
      const reset = () => {
        isArmed = false;
      };
      const step = () => {
        if (isArmed) clearAll();
        isArmed = !isArmed;
      };
      return {
        hint: (all4) => isArmed ? clearHint(all4) : null,
        // whether the digit was for this
        digit(n) {
          if (!isArmed) return false;
          reset();
          clear(n);
          return true;
        },
        keys: { Backspace: step, Delete: step },
        hooks: { up: reset, reset, stray: reset }
        // any other key cancels it
      };
    };
    const clearing = {
      scenes: createClearing(
        (n) => mixer.clearScene(n),
        () => mixer.clearScenes()
      ),
      knobs: createClearing(
        (n) => mixer.clearKnobKey(n),
        () => mixer.clearKnobKeys()
      )
    };
    const focus = createFocusKeeper();
    const disarm = (code) => {
      if (down.delete(code))
        arms().find((a) => a.code === code)?.up?.();
      if (tapped === code) tapped = null;
    };
    const disarmAll = () => {
      down.clear();
      tap = tapped = null;
      arms().forEach((a) => a.reset?.());
    };
    const arm = (a) => {
      const stays = () => a.stays?.() ?? true;
      if (tapped === a.code) {
        tapped = null;
        if (stays()) return;
      }
      down.add(a.code);
      a.down?.();
      if (!stays()) return;
      if (tapped && focus.isFor(tapped)) focus.moveTo(a.code);
      if (tapped) disarm(tapped);
      tap = { code: a.code, at: performance.now() };
    };
    const holds = () => M.mode === "momentary" && !M.preparing;
    const go = () => holds() ? "hold" : "go";
    const kindOf = (e) => e.shiftKey ? "soloed" : "muted";
    const DIGIT = {
      label: "1-9",
      doc: "mute a track",
      more: [
        ["+Shift", "solo"],
        ["0", "clear"]
      ],
      run: (n, e) => n === 0 ? actions.clear(kindOf(e)) : actions.track(n, kindOf(e), e.code)
    };
    const OWN_ARMS = [
      {
        code: "KeyQ",
        label: "Q",
        doc: "scenes",
        more: [
          ["+1-9", "recall"],
          ["+Shift+1-9", "store"],
          ["+Delete", "clear (twice = all)"],
          ["+E", "export"],
          ["+I", "import"]
        ],
        hint: () => clearing.scenes.hint("scenes") ?? (shiftNow ? { title: "STORE", keys: [["1-9", "store"]] } : {
          title: "RECALL",
          keys: [
            ["1-9", go()],
            [SHIFT, "store"],
            [DELETE, "clear"],
            ["E", "export"],
            ["I", "import"]
          ]
        }),
        digit(n, e) {
          if (clearing.scenes.digit(n) || n === 0) return;
          if (e.shiftKey) mixer.storeScene(n);
          else actions.recallScene(n, e.code);
        },
        keys: {
          ...clearing.scenes.keys,
          KeyE: () => mixer.exportScenes(),
          KeyI: () => mixer.importScenes()
        },
        queued: () => M.staged?.scene ? (M.staged.over !== null ? "morph to " : "") + "scene " + M.staged.scene : null,
        ...clearing.scenes.hooks,
        message: scenes.message
      },
      {
        code: "KeyW",
        label: "W",
        doc: "morph",
        more: [
          ["+1-9", "glide to a scene"],
          ["+R", "back to the active one"],
          ["+Shift+R", "restore"],
          ["- =", "how many cycles, or by hand"]
        ],
        hint: () => ({
          title: "MORPH",
          keys: [
            ["1-9", M.morphLen ? go() : "go"],
            ["R", shiftNow ? "restore" : "back"],
            ["- =", M.morphLen ? inCycles(M.morphLen) : "by hand"]
          ]
        }),
        digit(n, e) {
          if (n > 0) actions.morphScene(n, e.code);
        },
        keys: {
          KeyR: (e) => e.shiftKey ? actions.morphRestore() : actions.morphBack(),
          Minus: () => mixer.setMorphLen(M.morphLen > 1 ? M.morphLen / 2 : 0),
          Equal: () => mixer.setMorphLen(M.morphLen * 2 || 1)
        },
        repeats: ["Minus", "Equal"]
      },
      {
        code: "KeyN",
        label: "N",
        doc: "next: a chain of scenes",
        more: [
          ["+1-9", "its scenes, in order"],
          ["+Shift+1-9", "glide into it"],
          ["- =", "how many cycles the next one lasts, or the selected one"],
          ["+Delete", "take the last one out (hold = all)"],
          ["+[ ]", "select one, or 0 the first"],
          ["+Enter", "play, from the selected one or where it was"],
          ["+.", "pause"],
          ["+Shift", "whether to glide into the selected one"]
        ],
        hint: chain.arm.hint,
        digit(n, e) {
          if (n > 0) chain.arm.add(n, e.shiftKey);
          else chain.arm.select(0);
        },
        keys: {
          Minus: () => chain.arm.changeLength(1 / 2),
          Equal: () => chain.arm.changeLength(2),
          Enter: chain.arm.play,
          Period: chain.arm.pause,
          BracketLeft: () => chain.arm.move(-1),
          BracketRight: () => chain.arm.move(1),
          Backspace: chain.arm.takeOut,
          Delete: chain.arm.takeOut
        },
        repeats: ["Minus", "Equal", "BracketLeft", "BracketRight", "Backspace", "Delete"],
        down: chain.arm.down,
        up: chain.arm.up,
        reset: chain.arm.reset,
        tapShift: chain.arm.toggleGlide
      },
      {
        code: "KeyX",
        label: "X",
        doc: "tracks 10-18",
        more: [
          ["+1-9", "mute"],
          ["+Shift+1-9", "solo"]
        ],
        hint: () => ({
          title: "TRACKS 10-18",
          keys: [
            ["1-9", shiftNow ? "solo" : "mute"],
            [SHIFT, "solo"]
          ]
        }),
        digit(n, e) {
          if (n > 0) actions.track(n + 9, kindOf(e), e.code);
        }
      },
      {
        code: "KeyF",
        label: "F",
        doc: "fill: tap = one-shot, hold = continuous",
        stays: () => false,
        hint: () => ({
          title: "FILL",
          keys: [
            ["tap", "once"],
            ["hold", "go on"]
          ]
        }),
        down: actions.fill.press,
        up: actions.fill.release,
        reset: actions.fill.cancel
      },
      {
        code: "KeyK",
        label: "K",
        doc: "knobs",
        more: [
          ["+1-9", "select, or press a button"],
          ["+Shift+1-9", "give the selected one that number"],
          ["+Delete", "clear a number (twice = all)"]
        ],
        hint: () => clearing.knobs.hint("numbers") ?? (shiftNow ? { title: "ASSIGN", keys: [["1-9", "to this knob"]] } : {
          title: "KNOB",
          keys: [
            ["1-9", "select"],
            [SHIFT, "assign"],
            [DELETE, "clear"]
          ]
        }),
        digit(n, e) {
          if (clearing.knobs.digit(n)) return;
          if (e.shiftKey) mixer.assignKnob(n);
          else actions.pickKnob(n, e.code);
        },
        keys: clearing.knobs.keys,
        ...clearing.knobs.hooks
      },
      {
        code: "KeyA",
        label: "A",
        doc: "all: turn the same knob of every track",
        more: [
          ["- =", "or drag one"],
          ["+[ ]", "another knob"],
          ["+Backspace", "back to their saved values"]
        ],
        hint: () => ({
          title: "ALL",
          keys: [
            ["- =", "or drag"],
            ["[ ]", "other knob"],
            [DELETE, "back to saved"]
          ]
        }),
        keys: {
          BracketLeft: () => all3.select(-1),
          BracketRight: () => all3.select(1)
        },
        repeats: ["BracketLeft", "BracketRight"],
        down: all3.down,
        up: all3.up,
        reset: all3.up
      },
      {
        code: "KeyC",
        label: "C",
        doc: "capture: start or stop recording",
        more: [
          ["+Shift", "a file for each track too"],
          ["+Delete", "stop without saving"]
        ],
        stays: recorder.isEnding,
        // to delete it
        hint: () => recorder.isEnding() ? { title: "RELEASE to save", keys: [[DELETE, "do not save"]] } : null,
        down: () => recorder.press(shiftNow),
        up: recorder.release,
        reset: recorder.release,
        // it is never lost
        keys: {
          Backspace: () => mixer.deleteRecording(),
          Delete: () => mixer.deleteRecording()
        },
        message: recorder.message
      },
      { code: "Slash", label: "/", doc: "show this help", hint: () => ({ title: "HELP" }) }
    ];
    const KEYS = {
      KeyR: {
        label: "R",
        doc: "revert to the active scene",
        more: [["+Shift", "restore"]],
        run: (e) => e.shiftKey ? actions.restore() : actions.revert(),
        queued() {
          const s = M.staged;
          return s?.params && !s.scene ? (s.over !== null ? "morph " : "") + (s.restore ? "restore" : s.over !== null ? "back" : "revert") : null;
        }
      },
      KeyS: {
        label: "S",
        doc: "save into the active scene",
        run: () => mixer.save()
        // never queued: it saves what you hear
      },
      KeyG: { label: "G", doc: "cycle the fill grid", picks: true, run: actions.pickFillGrid },
      Tab: { label: "Tab", doc: "switch between immediate and momentary mode", run: () => mixer.cycleMode() },
      KeyP: {
        label: "P",
        doc: "prepare: what you press next lands together, when you release alt",
        run: actions.prepare
      },
      KeyZ: {
        label: "Z",
        doc: "undo the last change to scenes, the chain, takes or splices, or save a deleted recording",
        run() {
          const all4 = [scenes.undo(), chain.undo(), recorder.undo(), ...extensions().map((x) => x.undo?.())].filter(
            (u) => !!u
          );
          const last = all4.sort((a, b) => b.at - a.at)[0];
          if (!last?.run || last.at <= M.undoneAt) return;
          M.undoneAt = performance.now();
          last.run();
        }
      },
      Escape: {
        label: "Esc",
        doc: "cancel queued changes, and stop a morph",
        picks: true,
        run: actions.cancel
      },
      Backspace: {
        label: "Backspace",
        doc: "snap the selected knob to its saved value",
        run: (e) => actions.snapKnob(e.code)
      },
      Period: {
        label: ".",
        doc: "mute everything",
        run: (e) => actions.muteAll(e.code)
      },
      KeyB: {
        label: "B",
        doc: "launch quantization: land every 1, 2, 4 or 8 cycles, or at once",
        picks: true,
        run: actions.pickLaunchQuant
      },
      KeyH: {
        label: "H",
        doc: "show only the tracks, hide the dock, or show all of it",
        picks: true,
        run: actions.pickView
      }
    };
    const bracketKey = {
      label: "[ ]",
      doc: "previous / next knob, or the fader",
      repeat: true,
      run: (e) => mixer.selectKnob(e.code === "BracketRight" ? 1 : -1)
    };
    KEYS.BracketLeft = KEYS.BracketRight = bracketKey;
    const nudgeKey = {
      label: "- =",
      doc: "nudge the selected knob, or the fader",
      more: [["+Ctrl", "fine"]],
      repeat: true,
      run: (e) => {
        held = e.repeat ? held + 1 : 0;
        const accel = 1 + Math.min(held / 8, 5);
        const step = (e.ctrlKey ? 2e-3 : 0.02) * accel;
        actions.turnKnob(e.code === "Equal" ? step : -step, e.code);
      }
    };
    KEYS.Minus = KEYS.Equal = nudgeKey;
    const OWN2 = [...OWN_ARMS, ...new Set(Object.values(KEYS))];
    const arms = () => [...OWN_ARMS, ...extensions().flatMap((x) => x.arms ?? [])];
    const bindings = () => [
      ...OWN2,
      ...extensions().flatMap((x) => [...x.arms ?? [], ...Object.values(x.keys ?? {})])
    ];
    const armedKeys = () => [...down].reverse().flatMap((code) => arms().find((a) => a.code === code) ?? []);
    const isPicking = () => Object.keys(M.picked).length > 0;
    const isActive = (code) => !isPicking() && armedKeys().find((a) => a.digit)?.code === code;
    const resolveKey = (e) => {
      const digit = /^Digit(\d)$/.exec(e.code);
      const armed = armedKeys();
      if (digit) {
        const n = +digit[1];
        const owner2 = armed.find((a) => a.digit);
        return { owner: owner2, fn: () => owner2 ? owner2.digit(n, e) : DIGIT.run(n, e) };
      }
      const owner = arms().find((a) => a.code === e.code);
      if (owner) return { owner, fn: () => arm(owner) };
      for (const a of armed)
        if (a.keys?.[e.code]) return { owner: a, fn: () => a.keys[e.code](e), repeat: a.repeats?.includes(e.code) };
      const k = KEYS[e.code] ?? extensions().find((x) => x.keys?.[e.code])?.keys?.[e.code];
      return k && { fn: () => k.run(e), repeat: k.repeat, picks: k.picks };
    };
    const MODIFIERS = /* @__PURE__ */ new Set(["Alt", "Shift", "Control", "Meta"]);
    const onKeyDown = (e) => {
      shiftNow = e.shiftKey;
      isShiftTap = e.key === "Shift";
      if (!e.altKey) {
        focus.refocus();
        if (M.preparing || isPicking()) actions.finish();
        disarmAll();
        return;
      }
      if (e.metaKey) return;
      if (e.code !== tap?.code) tap = null;
      const hit = resolveKey(e);
      if (!MODIFIERS.has(e.key)) armedKeys().forEach((a) => a !== hit?.owner && a.stray?.());
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      if (isAccent(e)) focus.unfocus(e.code);
      if (e.repeat && !hit.repeat) return;
      pressedAt = performance.now();
      if (!hit.picks) actions.settle();
      hit.fn();
    };
    const onKeyUp = (e) => {
      shiftNow = e.shiftKey;
      if (e.key === "Shift" && isShiftTap)
        armedKeys().find((a) => a.digit)?.tapShift?.();
      isShiftTap = false;
      if (tap?.code === e.code && performance.now() - tap.at < TAP_MS) tapped = e.code;
      else disarm(e.code);
      tap = null;
      if (e.key === "Alt" || focus.isFor(e.code) && !down.has(e.code)) focus.refocus();
      actions.release(e.code);
      if (e.key === "Alt") {
        ;
        [...down].forEach(disarm);
        disarmAll();
        actions.finish();
      }
    };
    const onBlur = () => {
      focus.refocus();
      disarmAll();
      shiftNow = false;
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
    const onPointerDown = (e) => {
      tap = null;
      if (isPicking() && !(e.target instanceof Element && e.target.closest("[data-choice]"))) actions.settle();
    };
    rt.listen("pointerdown", onPointerDown, true);
    rt.listen("blur", onBlur, false);
    const state = () => {
      const text = OWN2.flatMap((b) => b.queued?.() ?? []).join(", ");
      const wait = quantize.remaining();
      if (M.staged && wait === null) return [{ title: "RELEASE to apply", text }];
      const left = morph.remaining();
      return [
        ...wait === null ? [] : [{ title: `LANDS in ${wait.toFixed(1)}`, text }],
        ...left ? [{ title: `${left.restore ? "RESTORED" : "SCENE " + left.scene} in ${left.cycles.toFixed(1)}` }] : []
      ];
    };
    const hints = () => {
      const messages = bindings().flatMap((b) => b.message?.() ?? []);
      const latest = messages.filter(({ at }) => at >= pressedAt).sort((a, b) => b.at - a.at)[0];
      const armed = isPicking() ? null : armedKeys()[0]?.hint();
      const first2 = latest ?? armed;
      const waiting2 = state();
      if (!first2 && !waiting2.length && M.preparing) return [{ title: "PREPARE", text: "press what lands together" }];
      const lasting = extensions().flatMap((x) => Object.values(x.keys ?? {}).flatMap((k) => k.hint?.() ?? []));
      return [...first2 ? [first2] : lasting, ...waiting2];
    };
    return { bindings, DIGIT, hints, isShiftDown: () => shiftNow, isActive, helpShown: () => down.has("Slash") };
  }

  // src/shared/worklet.ts
  function defineModule(title, code) {
    const name = title + "-" + [...code].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7).toString(36);
    const add = async (context) => {
      try {
        new AudioWorkletNode(context, name, { processorOptions: {} }).port.postMessage(0);
      } catch (_) {
        const text = `const NAME = '${name}'
const register = (name, processor) => {
  try {
    registerProcessor(name, processor)
  } catch (_) {
    // another feature was adding it at the same time
  }
}
${code}`;
        const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
        await context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
      }
    };
    const ready = /* @__PURE__ */ new WeakMap();
    const prepare = (context) => {
      if (!ready.has(context)) ready.set(context, add(context));
      return ready.get(context);
    };
    return { name, prepare };
  }

  // src/shared/capture.ts
  function createTape(channels, start, send) {
    const SIZE = 4096 * channels;
    let block = new Float32Array(SIZE);
    let used = 0;
    let late = -1;
    let end = Infinity;
    const flush = () => {
      if (used) send(block.slice(0, used), Math.max(0, late));
      block = new Float32Array(SIZE);
      used = late = 0;
    };
    return {
      stopAt: (frame) => void (end = frame),
      // a block of input, of which the first sample is at `frame`. Returns whether it goes on.
      hear(input, frame, length) {
        for (let i = 0; i < length; i++) {
          const at = frame + i;
          if (at >= end) {
            flush();
            send(null, 0);
            return false;
          }
          if (at < start) continue;
          if (late < 0) late = at - start;
          for (let c = 0; c < channels; c++) block[used++] = (input[c] ?? input[0])?.[i] ?? 0;
          if (used === SIZE) flush();
        }
        return true;
      }
    };
  }
  var worklet = defineModule(
    "capture",
    `const createTape = ${createTape.toString()}
register(NAME, class extends AudioWorkletProcessor {
  constructor({ processorOptions: { channels = 1, start = 0 } }) {
    super()
    this.tape = createTape(channels, start, (samples, late) =>
      this.port.postMessage({ samples, late }, samples ? [samples.buffer] : []))
    this.port.onmessage = ({ data }) => this.tape.stopAt(data)
  }
  process([input], [output]) {
    return this.tape.hear(input, currentFrame, output[0].length)
  }
})`
  );
  var prepareCapture = worklet.prepare;
  function capture(source, { channels, start, onSamples }) {
    const { context } = source;
    const frame = (time) => Math.round(time * context.sampleRate);
    const node = new AudioWorkletNode(context, worklet.name, {
      channelCount: channels,
      channelCountMode: "explicit",
      processorOptions: { channels, start: frame(start) }
    });
    let finish = () => {
    };
    const finished = new Promise((resolve) => finish = resolve);
    let heard = 0;
    let end = Infinity;
    const add = (samples) => {
      const part = samples.subarray(0, Math.max(0, end - heard));
      heard += part.length;
      if (part.length) onSamples(part);
    };
    node.port.onmessage = ({ data }) => {
      if (data.late) add(new Float32Array(data.late * channels));
      if (data.samples) return add(data.samples);
      try {
        source.disconnect(node);
      } catch (_) {
      }
      node.port.onmessage = null;
      finish();
    };
    source.connect(node);
    return {
      stopAt(time) {
        end = Math.max(0, frame(time) - frame(start)) * channels;
        node.port.postMessage(frame(time));
        return finished;
      }
    };
  }

  // src/shared/database.ts
  var open = (name, store) => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  var database = (name, store) => async (mode, fn) => {
    const db = await open(name, store);
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const result = fn(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(result());
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  };

  // src/mixer/recording-store.ts
  var SECONDS = 2;
  var KEEP = 6e4;
  var use = database("mixer-recording", "parts");
  var lockOf = (id) => "mixer-recording-" + id;
  var all2 = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);
  var partsOf = (id) => use("readonly", (store) => {
    const request = store.getAll(all2(id));
    return () => request.result;
  });
  var silence = (bytes) => {
    const block = new Blob([new ArrayBuffer(Math.min(bytes, 2 ** 20))]);
    const count = Math.floor(bytes / 2 ** 20);
    return bytes ? [...Array(count).fill(block), block.slice(0, bytes - count * 2 ** 20)] : [];
  };
  var SAVED2 = -1;
  var removeAll = (id) => use("readwrite", (store) => {
    store.delete(IDBKeyRange.bound([id, SAVED2], [id, Infinity]));
    return () => {
    };
  }).catch(() => {
  });
  var waiting = /* @__PURE__ */ new Map();
  var removeLater = (id, then) => {
    const mark = use("readwrite", (store) => {
      store.put(true, [id, SAVED2]);
      return () => {
      };
    });
    mark.catch(() => {
    });
    clearTimeout(waiting.get(id));
    waiting.set(
      id,
      setTimeout(() => {
        waiting.delete(id);
        void removeAll(id).then(then);
      }, KEEP)
    );
  };
  function createSafe(rate, channels) {
    const id = Date.now();
    const day = today();
    const frame = 4 * channels;
    const tapes = [];
    let unlock = () => {
    };
    void navigator.locks?.request(lockOf(id), () => new Promise((resolve) => unlock = resolve));
    return {
      // `late` is how many frames after the others it starts
      tape(tracks, late = 0) {
        const tape = tapes.length;
        let from = late;
        let held = [];
        let frames = 0;
        const written = [];
        const about = () => ({ tracks: tracks && [...tracks], from });
        const write = () => {
          if (!held.length) return;
          const samples = new Blob(held);
          const key = [id, written.length, ...tape ? [tape] : []];
          const part = { rate, day, samples, ...tape ? { tape } : {}, ...about() };
          held = [];
          frames = 0;
          const done = use("readwrite", (store) => {
            store.put(part, key);
            return () => null;
          });
          written.push(done.catch(() => samples));
        };
        const sound = async (onDisk) => {
          if (tracks && !written.length) return null;
          const kept = await Promise.all(written);
          const saved = kept.includes(null) ? (await onDisk()).filter((part) => (part.tape ?? 0) === tape) : [];
          const parts = kept.map((part) => part ?? saved.shift().samples);
          return { tracks: about().tracks, parts: [...silence(from * frame), ...parts] };
        };
        tapes.push({ written, write, sound });
        return (samples) => {
          if (!held.length && !written.length && samples.every((x) => x === 0)) from += samples.length / channels;
          else {
            held.push(samples);
            frames += samples.length / channels;
            if (frames >= SECONDS * rate) write();
          }
        };
      },
      async sounds() {
        const sounds = [];
        let parts;
        tapes.forEach(({ write }) => write());
        await Promise.all(tapes.flatMap(({ written }) => written));
        for (const { sound } of tapes) sounds.push(await sound(() => parts ??= partsOf(id)));
        return sounds.filter((x) => !!x);
      },
      remove: () => removeLater(id, unlock)
    };
  }
  async function findUnsaved(channels) {
    const keys = await use("readonly", (store) => {
      const request = store.getAllKeys();
      return () => request.result;
    });
    const { held = [] } = await navigator.locks?.query() ?? {};
    const going = new Set(held.map(({ name }) => name));
    const lost = keys.filter(([id2]) => !going.has(lockOf(id2)));
    const saved = new Set(lost.filter(([, n]) => n === SAVED2).map(([id2]) => id2));
    saved.forEach((id2) => void removeAll(id2));
    const id = Math.max(...lost.map(([id2]) => id2).filter((id2) => !saved.has(id2)));
    if (id === -Infinity) return;
    const found = await partsOf(id);
    const { rate, day } = found[0];
    const frame = 4 * channels;
    const tapes = /* @__PURE__ */ new Map();
    found.forEach((part) => tapes.set(part.tape ?? 0, [...tapes.get(part.tape ?? 0) ?? [], part]));
    const sounds = [...tapes].sort(([a], [b]) => a - b).map(([, parts]) => {
      const { tracks, from = 0 } = parts.at(-1);
      return { tracks, parts: [...silence(from * frame), ...parts.map(({ samples }) => samples)] };
    });
    const seconds = sounds[0].parts.reduce((sum, { size }) => sum + size, 0) / frame / rate;
    return { rate, day, seconds, sounds, remove: () => removeLater(id) };
  }

  // src/mixer/recorder.ts
  var CHANNELS = 2;
  var LARGEST = 39e8;
  var LEAD = 0.1;
  function createRecorder({ rt, mixer, audio }) {
    let now = null;
    let unsaved = null;
    let ended = null;
    let deleted = null;
    const { say, latest } = createMessages();
    const createTap = (context) => new GainNode(context, { channelCount: CHANNELS, channelCountMode: "explicit" });
    const createTape2 = ({ context, start: start2, safe }) => {
      const tracks = /* @__PURE__ */ new Set();
      const tap = createTap(context);
      const [first2, from] = [start2, Math.max(start2, context.currentTime)].map((x) => Math.round(x * context.sampleRate));
      const onSamples = safe.tape(tracks, from - first2);
      return { tracks, tap, capture: capture(tap, { channels: CHANNELS, start: from / context.sampleRate, onSamples }) };
    };
    const listenToTracks = (r, tapes) => {
      for (const [orbit, { output }] of Object.entries(audioController()?.nodes ?? {})) {
        const names = audio.tracksOn(+orbit);
        if (!output || !names.length) continue;
        const before = r.heard.get(output);
        const isOn = ({ tracks }) => names.some((name) => tracks.has(name));
        let tape = before && isOn(before) ? before : tapes.find(isOn);
        if (!tape) tapes.push(tape = createTape2(r));
        names.forEach((name) => tape.tracks.add(name));
        if (tape === before) continue;
        if (before) output.disconnect(before.tap);
        output.connect(tape.tap);
        r.heard.set(output, tape);
      }
    };
    const listen = (r) => {
      const ctrl = audioController();
      const output = ctrl?.output?.destinationGain;
      if (ctrl?.audioContext !== r.context || !output) return;
      if (r.tapes && r.safe && r.end === Infinity) listenToTracks(r, r.tapes);
      if (output === r.output) return;
      output.connect(r.tap);
      r.output = output;
    };
    const timer = setInterval(() => now && listen(now), 15);
    const start = async (withTracks) => {
      const context = audioController()?.audioContext;
      if (!context) return;
      const tap = createTap(context);
      const recording = { context, start: Infinity, end: Infinity, size: 0, tap, heard: /* @__PURE__ */ new Map() };
      if (withTracks) recording.tapes = [];
      now = recording;
      try {
        listen(recording);
        await prepareCapture(context);
        if (now !== recording || recording.end < Infinity) return;
        recording.start = context.currentTime + LEAD;
        recording.safe = createSafe(context.sampleRate, CHANNELS);
        const keep = recording.safe.tape();
        const onSamples = (samples) => {
          keep(samples);
          recording.size += samples.byteLength;
          if (recording.size > LARGEST && recording.end === Infinity) {
            void end().then((full) => full && save(full));
            say("recording is full");
          }
        };
        recording.capture = capture(tap, { channels: CHANNELS, start: recording.start, onSamples });
        listen(recording);
      } catch (err) {
        now = null;
        console.warn("mixer: could not record:", err);
        say("could not record, see the console");
      }
    };
    const save = ({ rate, sounds, day, remove: remove2 }) => {
      const nameOf = (tracks = []) => ["recording-" + day, tracks.join(" + ").replace(/[\\/:*?"<>|]/g, "-")].join(" ").trim() + ".wav";
      downloadAll(sounds.map(({ tracks, parts }) => [nameOf(tracks), wav(parts, { channels: CHANNELS, rate })]));
      const count = sounds.length - 1;
      say("recording saved" + (count ? `, and ${count} track${count > 1 ? "s" : ""}` : ""));
      remove2();
    };
    const remove = (recording) => {
      recording.remove();
      const one = { at: performance.now(), recording };
      deleted = one;
      setTimeout(() => one.recording = null, KEEP - 1e4);
      say("recording deleted", ["alt+z", "save it after all"]);
    };
    const undo = () => {
      if (deleted?.recording) save(deleted.recording);
      else say("the recording is gone");
      deleted = null;
    };
    const end = async () => {
      const recording = now;
      if (!recording || recording.end < Infinity) return null;
      const { safe, context, tap, tapes = [], heard } = recording;
      const at = recording.end = context.currentTime;
      await Promise.all([recording.capture, ...tapes.map(({ capture: capture2 }) => capture2)].map((one) => one?.stopAt(at)));
      const ways = [...heard].map(([output, tape]) => [output, tape.tap]);
      for (const [output, to] of [[recording.output, tap], ...ways])
        try {
          output?.disconnect(to);
        } catch (_) {
        }
      if (now === recording) now = null;
      if (!safe) return null;
      return { rate: context.sampleRate, sounds: await safe.sounds(), day: today(), remove: safe.remove };
    };
    findUnsaved(CHANNELS).then((found) => unsaved = found ?? null).catch(() => {
    });
    const stop = () => {
      if (now) ended = end();
      else if (unsaved) ended = Promise.resolve(unsaved);
      unsaved = null;
    };
    const finish = async (then) => {
      const ending = ended;
      ended = null;
      const recording = await ending;
      if (recording) then(recording);
    };
    const press = (withTracks = false) => now || unsaved ? stop() : void start(withTracks);
    const release = () => void finish(save);
    const stopAndSave = () => {
      stop();
      release();
    };
    mixer.toggleRecording = (withTracks) => {
      press(withTracks);
      release();
    };
    mixer.deleteRecording = () => {
      if (!ended) stop();
      if (!ended) return say("no recording to delete");
      void finish(remove);
    };
    rt.onCleanup(() => {
      clearInterval(timer);
      if (now) ended ??= end();
      release();
    });
    const clock = (seconds) => {
      const [h, m, s] = [seconds / 3600, seconds / 60 % 60, seconds % 60].map((x) => String(Math.floor(x)));
      return h === "0" ? `${m}:${s.padStart(2, "0")}` : `${h}:${m.padStart(2, "0")}:${s.padStart(2, "0")}`;
    };
    return {
      press,
      release,
      isEnding: () => !!ended,
      // for the mode line
      status() {
        if (!now && !unsaved) return [];
        const rec = (now ? now.tapes : unsaved.sounds.length > 1) ? "rec tracks " : "rec ";
        const text = now ? rec + clock(Math.max(0, Math.min(now.context.currentTime, now.end) - now.start)) : `${rec}${clock(unsaved.seconds)} cut short, alt+c saves it`;
        return [{ text, stop: stopAndSave }];
      },
      undo: () => deleted && { at: deleted.at, run: undo },
      message: latest
    };
  }

  // src/mixer/ui/shared.ts
  var viewOf = (M) => M.picked.view ?? M.view;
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
    const onPress = (el, press, release) => {
      let isDown = false;
      const end = () => {
        if (isDown) release();
        isDown = false;
      };
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        isDown = true;
        press(e);
      });
      el.addEventListener("pointermove", (e) => !(e.buttons & 1) && end());
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
    };
    const mix = (hue, pct) => `color-mix(in srgb, ${hue} ${pct}%, var(--mx-bg))`;
    const CHANGED2 = "var(--mx-changed)";
    const STATUS = {
      on: { bg: "var(--mx-on)", fg: "var(--mx-on-text)" },
      mute: { bg: "var(--mx-mute)", fg: "var(--mx-mute-text)" },
      solo: { bg: "var(--mx-solo)", fg: "var(--mx-solo-text)" },
      off: { bg: mix("var(--mx-fg)", 12), fg: "var(--mx-dim)" }
    };
    const ON_CODE = "background:var(--mx-bg); border-radius:4px;";
    return { esc, box, setText, htmlSetter, refs, onPress, mix, CHANGED: CHANGED2, STATUS, ON_CODE };
  }

  // src/mixer/ui/contrast.ts
  var blend = (color, onto, amount) => color.map((x, i) => x * amount + onto[i] * (1 - amount));
  var luminance = (color) => {
    const [r, g, b] = color.map((x) => x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  var contrast = (a, b) => {
    const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (light + 0.05) / (dark + 0.05);
  };
  var READABLE = 4.6;
  function readable(color, on) {
    const worst = (c) => Math.min(...on(c).map((back) => contrast(c, back)));
    const ends = [
      [0, 0, 0],
      [255, 255, 255]
    ];
    const end = worst(ends[0]) > worst(ends[1]) ? ends[0] : ends[1];
    for (let amount = 0; amount < 1; amount += 0.05) {
      const moved = blend(end, color, amount);
      if (worst(moved) >= READABLE) return moved;
    }
    return end;
  }

  // src/mixer/ui/theme-sync.ts
  var HUES = { on: ["#2ecc71", 0.45], mute: ["#e74c3c", 0.45], solo: ["#f1c40f", 0.7] };
  var CHANGED = "#e0b030";
  var ALERT = "#e74c3c";
  function createThemeSync(el) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const parse = (css, under = [0, 0, 0]) => {
      if (!context) return under;
      for (const color of [`rgb(${under.join(" ")})`, css]) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };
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
        font: getComputedStyle(document.querySelector(".cm-content") || ed || document.body).fontFamily || "monospace"
      };
    };
    const colorsOf = (theme) => {
      const bg = parse(theme.bg);
      const fg = readable(parse(theme.fg, bg), (c) => [bg, blend(c, bg, 0.12)]);
      const plain = [bg, blend(fg, bg, 0.12)];
      const stored = blend(fg, bg, 0.3);
      const colors = {
        stored,
        "stored-text": readable(fg, () => [stored]),
        bg,
        fg,
        dim: readable(parse(theme.dim, bg), () => plain),
        changed: readable(parse(CHANGED), () => plain),
        alert: readable(parse(ALERT), () => plain)
      };
      for (const [status, [hue, amount]] of Object.entries(HUES)) {
        const back = blend(parse(hue), bg, amount);
        colors[status] = back;
        colors[status + "-text"] = readable(fg, () => [back]);
      }
      return colors;
    };
    let last = "";
    return () => {
      const theme = readTheme();
      const sig = Object.values(theme).join("|");
      if (sig === last) return;
      last = sig;
      el.style.setProperty("--mx-font", theme.font);
      for (const [name, color] of Object.entries(colorsOf(theme)))
        el.style.setProperty("--mx-" + name, `rgb(${color.map(Math.round).join(" ")})`);
    };
  }

  // src/mixer/ui/scene-slots.ts
  function createSceneSlots({ ui, M, actions }) {
    const el = ui.box(`
    display:flex; gap:4px; align-items:center; flex:none; color:var(--mx-dim); padding:4px 0;
    pointer-events:auto; user-select:none;
  `);
    const setHtml = ui.htmlSetter(el);
    const MOUSE = "scene slot";
    el.addEventListener("mousedown", (e) => e.preventDefault());
    const press = ({ target }) => {
      const slot2 = target instanceof Element && target.closest("[data-scene]");
      if (slot2) actions.recallScene(Number(slot2.dataset.scene), MOUSE);
    };
    ui.onPress(el, press, () => actions.release(MOUSE));
    const slot = (i) => {
      const otherEnd = M.fader && (M.fader.at === 0 ? M.fader.scene : M.fader.active.scene);
      const filled = !!M.scenes[i];
      const outline = (M.staged?.restore?.scene ?? M.staged?.scene) === i || M.morph?.scene === i && !M.morph.landed || otherEnd === i ? "2px dashed var(--mx-fg)" : i === M.scene ? "2px solid var(--mx-fg)" : "2px solid transparent";
      const held = M.held?.scene === i;
      return `
      <span data-scene="${i}" style="
        ${filled ? "cursor:pointer;" : ""} width:18px; padding:2px 0; border-radius:3px; text-align:center;
        background:${held ? "var(--mx-fg)" : filled ? "var(--mx-stored)" : "transparent"};
        color:${held ? "var(--mx-bg)" : filled ? "var(--mx-stored-text)" : "var(--mx-dim)"};
        outline:${outline}; ${i === 1 ? "margin-left:5px;" : ""}
      ">${i}</span>`;
    };
    const render = () => {
      const used = Object.keys(M.scenes).map(Number);
      const n = Math.min(9, Math.max(4, M.scene, ...used));
      setHtml(`scene ${Array.from({ length: n }, (_, i) => slot(i + 1)).join("")}`);
    };
    return { el, render };
  }

  // src/mixer/ui/chain-steps.ts
  var NARROWEST = 20;
  var PER_CYCLE = 1.5;
  var WIDEST = 280;
  function createChainSteps({ ui, chain, keyboard }) {
    const el = ui.box(
      "display:none; gap:3px; align-items:center; flex:none; color:var(--mx-dim); pointer-events:auto; user-select:none;"
    );
    el.dataset.r = "chain";
    const setHtml = ui.htmlSetter(el);
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const step = e.target.closest("[data-step]");
      if (step) chain.pick(Number(step.dataset.step));
      else if (e.target.closest("[data-r=toggle]")) chain.toggle();
    });
    el.addEventListener("mousedown", (e) => e.preventDefault());
    const length = (cycles, isSelected) => `<span>${isSelected ? "" : keyboard.isShiftDown() ? "↗_" : "_"}<span style="margin-left:3px; font-size:.8em; opacity:.75">${cycles}</span></span>`;
    const render = () => {
      const view = chain.view(keyboard.isActive("KeyN"));
      el.style.display = view ? "flex" : "none";
      if (!view) return;
      const { steps, now, target, selected, isEmpty, done, cursor, isOn: isPlaying } = view;
      const total = steps.reduce((sum, { cycles }) => sum + cycles, 0);
      const perCycle = Math.min(PER_CYCLE, (WIDEST - NARROWEST * steps.length) / total);
      const step = (it, i) => {
        const { scene, glide, cycles } = it;
        const isOn = it === now;
        const isNext = it === target;
        const isSelected = it === selected;
        const line = isOn || isNext || isSelected ? "var(--mx-fg)" : "var(--mx-dim)";
        const back = isSelected ? "var(--mx-fg)" : "transparent";
        const fill = ui.mix("var(--mx-fg)", isSelected ? 65 : 35);
        const filled = `${isOn ? Math.round(done * 100) : 0}%`;
        return `
        <span data-step="${i}" style="
          ${isEmpty(it) ? "opacity:.4;" : "cursor:pointer;"} width:${Math.round(NARROWEST + cycles * perCycle)}px; padding:1px 0; white-space:nowrap; border-radius:3px; text-align:center; box-sizing:border-box;
          border:1px ${isNext && !isSelected ? "dashed" : "solid"} ${line}; color:${isSelected ? "var(--mx-bg)" : line};
          ${isNext && isSelected ? "outline:1px dashed var(--mx-fg); outline-offset:1px;" : ""}
          background:linear-gradient(to right, ${fill} ${filled}, ${back} ${filled});
        ">${glide ? "↗" : ""}${scene}</span>${cursor?.after === i ? length(cursor.cycles, !!selected) : ""}`;
      };
      el.style.opacity = isPlaying ? "1" : ".5";
      setHtml(`
      <span data-r="toggle" style="cursor:pointer; margin-right:1px; padding:3px 3px 3px 0">chain</span>
      ${cursor?.after === -1 ? length(cursor.cycles, false) : ""}${steps.map(step).join("")}`);
    };
    return { el, render };
  }

  // src/mixer/ui/fader.ts
  var WIDTH = 100;
  function createFaderSlot({
    ui,
    M,
    actions,
    chain,
    keyboard
  }) {
    const el = ui.box(`
    display:none; gap:8px; align-items:center; flex:none; padding:3px 6px; border-radius:4px;
    color:var(--mx-fg); font-weight:bold; pointer-events:auto; user-select:none;
  `);
    el.dataset.r = "fader";
    const LINE = "position:absolute; left:0; top:8px; height:2px; border-radius:1px;";
    el.innerHTML = `
    <span data-r="left"></span>
    <div data-r="rail" style="position:relative; width:${WIDTH}px; height:18px; cursor:ew-resize; touch-action:none">
      <div style="${LINE} width:100%; background:var(--mx-dim)"></div>
      <div data-r="done" style="${LINE} background:var(--mx-fg)"></div>
      <div data-r="handle" style="
        position:absolute; top:2px; width:8px; height:14px; margin-left:-4px; border-radius:2px; background:var(--mx-fg);
      "></div>
    </div>
    <span data-r="right"></span>`;
    const r = ui.refs(el, "left", "rail", "done", "handle", "right");
    let drag = null;
    const end = () => {
      drag = null;
    };
    r.rail.addEventListener("pointerdown", (e) => {
      const view = faderView(M);
      if (e.button !== 0 || !view) return;
      r.rail.setPointerCapture(e.pointerId);
      selectFader(M);
      drag = { x: e.clientX, pos: view.pos };
      actions.moveFader(view.pos);
    });
    r.rail.addEventListener("pointermove", (e) => {
      if (!(e.buttons & 1)) end();
      if (!drag || !M.fader) return;
      const width = e.shiftKey ? WIDTH * 10 : WIDTH;
      actions.moveFader(clamp01(drag.pos + (e.clientX - drag.x) / width));
    });
    r.rail.addEventListener("pointerup", end);
    r.rail.addEventListener("pointercancel", end);
    r.rail.addEventListener("dblclick", () => actions.moveFader(0));
    const render = () => {
      const view = chain.view(keyboard.isActive("KeyN")) ? null : faderView(M);
      el.style.display = view ? "flex" : "none";
      if (!view) return;
      el.style.outline = isFaderSelected(M) ? "1px solid var(--mx-fg)" : "1px solid transparent";
      ui.setText(r.left, view.left === view.right ? "now" : String(view.left));
      ui.setText(r.right, String(view.right));
      r.done.style.width = r.handle.style.left = `${view.pos * 100}%`;
    };
    return { el, render };
  }

  // src/mixer/ui/mode-line.ts
  var ROW = "display:flex; flex-wrap:wrap; column-gap:12px; min-width:0; height:22px; line-height:22px; overflow:hidden;";
  var FIRST = '<span style="height:22px; margin-left:-12px"></span>';
  var CUT = "max-width:100%; overflow:hidden; text-overflow:ellipsis;";
  var CLICK = "pointer-events:auto; cursor:pointer; user-select:none; padding:0 4px; margin:0 -4px;";
  function createModeLine({
    ui,
    M,
    mixer,
    fills,
    keyboard,
    audio,
    recorder,
    actions
  }) {
    const el = ui.box("display:flex; gap:12px; flex:1; min-width:0; white-space:nowrap; color:var(--mx-dim);");
    el.dataset.r = "mode";
    const setHtml = ui.htmlSetter(el);
    el.addEventListener("mousedown", (e) => e.preventDefault());
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const on = (selector) => e.target.closest(selector);
      const choice = Number(on("[data-choice]")?.dataset.choice ?? NaN);
      const stop = on("[data-stop]")?.dataset.stop;
      if (stop) statuses[+stop]?.stop?.();
      else if (on("[data-r=restore]")) actions.restore();
      else if (on("[data-r=launch]")) actions.openMenu("launchQuant");
      else if (on("[data-r=fill]")) actions.openMenu("fillGrid");
      else if (on("[data-r=switch]")) mixer.cycleMode();
      else if (choice >= 0) {
        const { view, fillGrid } = M.picked;
        if (view) actions.choose({ view: VIEWS[choice] });
        else if (fillGrid) actions.choose({ fillGrid: GRIDS[choice] });
        else actions.choose({ launchQuant: CYCLES[choice] });
      }
    });
    let statuses = [];
    const launchText = (cycles) => String(cycles || "off");
    const gridText = ([quant, steps]) => quant === "step" ? `1/${steps}` : "cycle";
    const menu = (choices, picked) => choices.map((x, i) => {
      const css = x === picked ? "background:var(--mx-fg); color:var(--mx-bg);" : "color:var(--mx-dim);";
      return `<span data-choice="${i}" style="cursor:pointer; padding:1px 4px; border-radius:3px; ${css}">${x}</span>`;
    }).join(" ");
    const render = () => {
      const { launchQuant, fillGrid, view } = M.picked;
      const fill = fills.isUsed() && `${fills.otherLabel()} ${gridText([M.fillQuant, M.fillSteps])}`;
      const launch = `launch ${launchText(M.launchQuant)}`;
      const picking = view && `view ${menu([...VIEWS], view)}` || fillGrid && `${fills.otherLabel()} ${menu(GRIDS.map(gridText), gridText(fillGrid))}` || launchQuant !== void 0 && `launch ${menu(CYCLES.map(launchText), launchText(launchQuant))}`;
      statuses = [...extensions().map((x) => x.status?.(audio.isSilent) ?? []), recorder.status()].flat().map((x) => typeof x === "string" ? { text: x } : x).reverse();
      const status = ({ text, faint }) => ui.esc(text) + (faint ? ` <span style="color:var(--mx-dim)">${ui.esc(faint)}</span>` : "");
      const restore = M.prev ? "⟲" : "";
      const modeCss = M.mode === "immediate" ? "" : "color:var(--mx-fg); font-weight:500;";
      const item = (text, css = "", attributes = "") => text && `<span style="${css}" ${attributes}>${text}</span>`;
      const key = ([key2, does]) => item(`${ui.esc(key2)} <span style="color:var(--mx-dim)">${ui.esc(does)}</span>`);
      const hint = ({ title = "", text = "", keys = [] }) => item([title && `<b>${ui.esc(title)}</b>`, ui.esc(text)].filter(Boolean).join(" "), CUT) + " " + keys.map(key).join(" ");
      const mode = item(`-- ${M.mode.toUpperCase()} --`, CLICK + modeCss, 'data-r="switch" title="Alt+Tab switches"');
      const settings = [
        mode,
        ...picking ? [item(picking, "pointer-events:auto; user-select:none; color:var(--mx-fg)")] : [
          item(restore, CLICK, 'data-r="restore" title="Alt+Shift+R restores"'),
          item(launch, CLICK + (M.launchQuant ? "color:var(--mx-fg)" : ""), 'data-r="launch" title="Alt+B chooses"'),
          item(fill || "", CLICK, 'data-r="fill" title="Alt+G chooses"')
        ],
        ...statuses.map(
          (x, i) => item(
            `<span style="color:var(--mx-alert)">●</span> ${status(x)}`,
            (x.stop ? CLICK : "") + "color:var(--mx-fg)",
            x.stop && `data-stop="${i}"`
          )
        )
      ].join("");
      setHtml(`
      <span data-r="hints" style="${ROW} color:var(--mx-fg)">${keyboard.hints().map(hint).join(" ")}</span>
      <span data-r="settings" style="${ROW} flex-shrink:${picking ? 0 : 1e9}; flex-direction:row-reverse; max-width:100%; margin-left:auto">${FIRST}${settings}</span>`);
    };
    return { el, render };
  }

  // src/mixer/ui/help-panel.ts
  function createHelpPanel({ ui, keyboard }) {
    const { esc, mix } = ui;
    const el = ui.box(`
    display:none; box-sizing:border-box; text-align:left; padding:8px 12px;
    border-radius:8px; color:var(--mx-fg);
    background:${mix("var(--mx-fg)", 12)}; border:1px solid ${mix("var(--mx-fg)", 22)};
  `);
    const key = (label) => `<b style="font-weight:500">${esc(label)}</b>`;
    const more = ([label, doc]) => `<span>${key(label)} <span style="color:var(--mx-dim)">${esc(doc)}</span></span>`;
    const row = (b) => `
    <div style="display:grid; grid-template-columns:70px 1fr; gap:14px; padding:2px 0; break-inside:avoid">
      ${key(b.label)}
      <div style="display:flex; flex-wrap:wrap; gap:2px 14px">
        <span>${esc(b.doc)}</span>${(b.more ?? []).map(more).join("")}
      </div>
    </div>`;
    const list = () => `
    <div style="color:var(--mx-dim); margin-bottom:4px">every shortcut is alt + … · hold a letter, or tap it to keep it on · in momentary mode, hold the last key · ${SHIFT} shift · ${DELETE} delete · ${ENTER} enter</div>
    <div style="columns:2 340px; column-gap:28px">${[keyboard.DIGIT, ...keyboard.bindings()].map(row).join("")}</div>`;
    let shown = false;
    const render = () => {
      const on = keyboard.helpShown();
      if (on === shown) return;
      shown = on;
      if (on) el.innerHTML = list();
      el.style.display = on ? "block" : "none";
    };
    return { el, render };
  }

  // src/mixer/ui/track-status.ts
  var trackLabel = (i) => i < 9 ? String(i + 1) : i < 18 ? `X${i - 8}` : "·";
  function afterFader(M) {
    const goal = faderGoal(M);
    if (!goal) return null;
    const mix = { muted: new Set(M.live.muted), soloed: new Set(M.live.soloed) };
    carry(goal.from, goal.mix, mix);
    return mix;
  }
  function trackStatus(M, mutes, track) {
    const target = M.staged ?? morphOf(M)?.to ?? afterFader(M) ?? M.live;
    const heard = mutes.status(track, M.live);
    const queued = mutes.status(track, target);
    const dirty = target.muted.has(track) !== M.saved.muted.has(track) || target.soloed.has(track) !== M.saved.soloed.has(track);
    return { heard, queued, pending: heard !== queued, dirty };
  }

  // src/mixer/ui/dials.ts
  var DIAL_WIDTH = 58;
  function createDials({
    ui,
    M,
    mixer,
    buttons,
    actions,
    knobs,
    all: all3
  }) {
    const { short, def, live, saved, toPos, fromPos, valIn: valIn2, clamp01: clamp012 } = knobs;
    const { box, refs, setText, esc, mix, CHANGED: CHANGED2 } = ui;
    const CELL = `
    display:flex; flex-direction:column; align-items:center; gap:1px;
    padding:3px 2px 1px; width:${DIAL_WIDTH}px; box-sizing:border-box;`;
    const LABEL = "font-size:10px; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;";
    const DIAL = "position:relative; width:36px; height:36px; border-radius:50%; box-sizing:border-box; opacity:var(--mx-dial, 1);";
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
        drag = { y: e.clientY, p: toPos(name, live(name)), by: 0, isAll: false };
      });
      dial.addEventListener("pointermove", (e) => {
        if (!(e.buttons & 1)) end();
        if (!drag || !M.knobs[name]) return;
        const sens = e.shiftKey ? 1500 : 150;
        const by = (drag.y - e.clientY) / sens;
        if (all3.isOn()) {
          actions.turnAll(name, by - drag.by);
          drag.isAll = true;
        } else if (drag.isAll)
          return end();
        else mixer.set(name, fromPos(name, clamp012(drag.p + by)));
        drag.by = by;
      });
      dial.addEventListener("pointerup", end);
      dial.addEventListener("pointercancel", end);
      dial.addEventListener("dblclick", () => actions.snapKnob(name));
    };
    const changeOf = (name) => {
      const now = live(name);
      const was = saved(name);
      const next = M.staged?.params ?? morphOf(M)?.to.params ?? faderGoal(M)?.mix.params;
      const target = M.staged?.presses[name] ?? (next ? next[name] ?? def(name) : now);
      return { now, was, target, pending: target !== now, dirty: now !== was };
    };
    const isChanged = (name) => {
      const { pending, dirty } = changeOf(name);
      return pending || dirty;
    };
    const cell = (name, control) => {
      const el = box(`${CELL} color:var(--mx-fg); border-radius:4px;`);
      el.innerHTML = `
      <div data-r="label" title="${esc(name)}" style="${LABEL} color:var(--mx-dim)">${esc(name)}</div>
      ${control}
      <div data-r="val" style="font-weight:var(--mx-value, bold)"></div>
      <div data-r="was" style="
        font-size:10px; color:${CHANGED2}; height:12px;
        width:100%; text-align:center;
        white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
      "></div>`;
      const r = refs(el, "label", "val", "was");
      const render = (control2, { number: number2, selected }, text) => {
        const { now, was, target, pending, dirty } = changeOf(name);
        el.style.outline = selected ? "1px solid var(--mx-fg)" : "1px solid transparent";
        control2.style.borderColor = dirty || pending ? CHANGED2 : "var(--mx-dim)";
        control2.style.borderStyle = pending ? "dashed" : "solid";
        setText(r.label, number2 ? `${number2} ${short(name)}` : short(name));
        setText(r.val, text(now));
        setText(r.was, pending ? `→ ${text(target)}` : dirty ? `was ${text(was)}` : "");
      };
      return { el, render };
    };
    const knob = (name) => {
      const { el, render: renderCell } = cell(
        name,
        `
      <div data-r="dial" style="
        ${DIAL} background:${mix("var(--mx-fg)", 8)}; border:2px solid var(--mx-dim);
        cursor:ns-resize; touch-action:none;
      ">
        <div data-r="ghost" style="${NEEDLE} background:var(--mx-dim); opacity:0"></div>
        <div data-r="needle" style="${NEEDLE} background:var(--mx-fg)"></div>
      </div>`
      );
      const r = refs(el, "dial", "ghost", "needle");
      makeDraggable(r.dial, name);
      const render = (props) => {
        const { now, was, target, pending, dirty } = changeOf(name);
        renderCell(r.dial, props, fmt);
        point(r.needle, toPos(name, now));
        point(r.ghost, toPos(name, pending ? target : was));
        r.ghost.style.opacity = dirty || pending ? "0.9" : "0";
      };
      return { el, render };
    };
    const button = (name) => {
      const { el, render: renderCell } = cell(
        name,
        `<div data-r="button" style="
        width:36px; height:36px; border-radius:6px; box-sizing:border-box; opacity:var(--mx-dial, 1);
        border:2px solid var(--mx-dim); cursor:pointer; touch-action:none;
      "></div>`
      );
      const { button: button2 } = refs(el, "button");
      const press = () => {
        if (!M.knobs[name]) return;
        M.selected = name;
        actions.press(name, name);
      };
      ui.onPress(button2, press, () => actions.release(name));
      const render = (props) => {
        const { min, max } = M.knobs[name];
        renderCell(
          button2,
          props,
          (value) => min === 0 && max === 1 ? buttons.isOn(name, value) ? "on" : "off" : fmt(value)
        );
        button2.style.background = buttons.isOn(name, live(name)) ? "var(--mx-fg)" : mix("var(--mx-fg)", 8);
      };
      return { el, render };
    };
    const follower = () => {
      const el = box(`${CELL} color:var(--mx-dim); pointer-events:none;`);
      el.innerHTML = `
      <div data-r="label" style="${LABEL}"></div>
      <div style="${DIAL} border:2px dashed var(--mx-dim)">
        <div data-r="needle" style="${NEEDLE} background:var(--mx-dim)"></div>
      </div>
      <div data-r="val" style="font-weight:var(--mx-value, bold)"></div>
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
    return { knob, button, follower, isChanged };
  }

  // src/mixer/ui/knob-group.ts
  var ROWS = 2;
  function createKnobGroup({
    ui,
    M,
    mutes,
    knobs,
    fills,
    actions,
    group
  }) {
    const { box, mix, esc, htmlSetter, STATUS } = ui;
    const CLIP = "overflow:hidden; white-space:nowrap; text-overflow:ellipsis;";
    const el = box("border-radius:8px; box-sizing:border-box; flex:none;");
    const head = box(`
    text-align:center; padding:4px; border-radius:4px; outline-offset:-2px;
    box-sizing:border-box; width:0; min-width:100%; /* a long name doesn't make the group wider */
  `);
    const setHead = htmlSetter(head);
    const MOUSE = `track ${group}`;
    const press = ({ shiftKey }) => {
      const track = knobs.trackOf(group);
      if (track !== null) actions.track(M.tracks.indexOf(track) + 1, shiftKey ? "soloed" : "muted", MOUSE);
    };
    ui.onPress(head, press, () => actions.release(MOUSE));
    const inner = box("gap:2px; margin-top:2px; justify-content:center;");
    el.append(head, inner);
    const render = ({ isFull }) => {
      const track = knobs.trackOf(group);
      const status = track === null ? null : trackStatus(M, mutes, track);
      const name = track === null ? group ?? "global" : `${trackLabel(M.tracks.indexOf(track))} ${track}`;
      const line2 = track !== null && status?.pending ? `${status.heard} → ${status.queued}` : track === null ? "" : fills.label(track);
      setHead(`
      <div style="${CLIP} font-weight:bold">${esc(name)}${status?.dirty ? " •" : ""}</div>
      <div style="${CLIP} font-size:10px">${line2 || "&nbsp;"}</div>`);
      head.dataset.r = track === null ? "" : "track";
      head.title = group ?? "";
      head.style.cursor = track === null ? "" : "pointer";
      head.style.background = status ? STATUS[status.heard].bg : "transparent";
      head.style.color = status ? STATUS[status.heard].fg : "var(--mx-dim)";
      head.style.outline = status?.pending ? "2px dashed var(--mx-fg)" : "none";
      el.style.display = isFull || track !== null ? "" : "none";
      el.style.padding = isFull ? "4px" : "0";
      el.style.minWidth = isFull ? "80px" : "0";
      inner.style.display = isFull ? "grid" : "none";
      const isSilent = status?.heard === "mute" || status?.heard === "off";
      el.style.background = !isFull ? "none" : isSilent ? "var(--mx-bg)" : mix("var(--mx-fg)", 12);
      el.style.border = isFull ? `1px solid ${mix("var(--mx-fg)", 22)}` : "none";
      inner.style.setProperty("--mx-fg", isSilent ? "var(--mx-dim)" : "");
      inner.style.setProperty("--mx-dial", isSilent ? "0.35" : "");
      inner.style.setProperty("--mx-value", isSilent ? "normal" : "");
    };
    return {
      el,
      render,
      place(els) {
        els.forEach((n) => inner.appendChild(n));
        inner.style.gridTemplateColumns = `repeat(${Math.ceil(inner.children.length / ROWS)}, ${DIAL_WIDTH}px)`;
      }
    };
  }

  // src/mixer/ui/knob-panel.ts
  var AWAY = 4;
  var EDGE = 5;
  function createKnobPanel({
    ui,
    M,
    mixer,
    mutes,
    buttons,
    actions,
    knobs,
    knobKeys,
    all: all3,
    fills
  }) {
    const dials = createDials({ ui, M, mixer, buttons, actions, knobs, all: all3 });
    const el = ui.box("display:flex; gap:4px; max-width:100%; pointer-events:auto; user-select:none;");
    const strip = ui.box(`
    position:relative; min-width:0;
    overflow-x:auto; overflow-y:hidden; scrollbar-width:none; overscroll-behavior-x:contain;
  `);
    strip.dataset.r = "groups";
    el.addEventListener("mousedown", (e) => e.preventDefault());
    const createEdge = (text, direction) => {
      const edge = ui.box(`
      ${ui.ON_CODE} display:none; align-items:center; padding:0 3px; flex:none; font-size:26px; line-height:1; cursor:pointer;
    `);
      edge.textContent = text;
      edge.addEventListener("click", () => strip.scrollLeft += direction * 0.8 * strip.clientWidth);
      const show = (isNeeded, hidden) => {
        const isChanged = hidden.some(dials.isChanged);
        edge.style.display = isNeeded ? "flex" : "none";
        edge.style.visibility = hidden.length ? "visible" : "hidden";
        edge.style.color = isChanged ? ui.CHANGED : "var(--mx-fg)";
        edge.style.fontWeight = isChanged ? "bold" : "";
      };
      return { edge, show };
    };
    const [before, after] = [createEdge("‹", -1), createEdge("›", 1)];
    const away = ui.box(`
    display:none; grid-auto-flow:column; gap:2px; min-width:20px;
    font-size:10px; font-weight:bold; text-align:center;
  `);
    away.dataset.r = "away";
    const setAway = ui.htmlSetter(away);
    const awayTrack = (track) => {
      const { heard, pending } = trackStatus(M, mutes, track);
      const { bg, fg } = ui.STATUS[heard];
      return `<div style="
      width:20px; padding:2px 0; border-radius:3px; background:${bg}; color:${fg};
      outline:${pending ? "1px dashed var(--mx-fg)" : "none"}; outline-offset:-1px;
    ">${trackLabel(M.tracks.indexOf(track))}</div>`;
    };
    const edges = ui.box(
      "display:flex; flex-direction:column; justify-content:center; align-items:center; gap:2px; flex:none;"
    );
    edges.append(before.edge, away, after.edge);
    el.append(strip, edges);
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
    const keyOf = (name) => buttons.is(name) ? `b:${name}` : `k:${name}`;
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
      const selected = isFaderSelected(M) ? null : knobs.selected();
      const outlined = selected !== null && all3.isOn() ? all3.sameAs(selected) : [selected];
      const knob = (name) => {
        const key = keyOf(name);
        return {
          key,
          draw() {
            const dial = ensure(knobDials, key, () => buttons.is(name) ? dials.button(name) : dials.knob(name));
            dial.render({ number: knobKeys.numberOf(name), selected: outlined.includes(name) });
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
      M.tracks.forEach((track, i) => {
        if (layout[i]?.group !== track) layout.splice(i, 0, { group: track, items: [] });
      });
      return layout;
    };
    let places = [];
    let headers = /* @__PURE__ */ new Map();
    const isAway = (track) => {
      const middle = headers.get(track) ?? 0;
      return middle < strip.scrollLeft || middle > strip.scrollLeft + strip.clientWidth;
    };
    let lastWidth = 0;
    const measure = () => {
      lastWidth = strip.scrollWidth;
      places = knobs.order().flatMap((name) => {
        const dial = knobDials.get(keyOf(name))?.el;
        return dial ? [{ name, left: dial.offsetLeft, right: dial.offsetLeft + dial.offsetWidth }] : [];
      });
      headers = new Map([...knobGroups].map(([group, { el: el2 }]) => [group, el2.offsetLeft + el2.offsetWidth / 2]));
    };
    let lastSelected = null;
    const follow = () => {
      const selected = knobs.selected();
      if (selected === lastSelected) return;
      lastSelected = selected;
      const place = places.find(({ name }) => name === selected);
      if (!place) return;
      if (place.left < strip.scrollLeft) strip.scrollLeft = place.left - EDGE;
      else if (place.right > strip.scrollLeft + strip.clientWidth)
        strip.scrollLeft = place.right + EDGE - strip.clientWidth;
    };
    let lastSig = "";
    const render = () => {
      const layout = layoutNow();
      const isFull = viewOf(M) === "full" && layout.some(({ items }) => items.length);
      const rows = layout.some(({ items }) => items.length > 1) ? 2 : 1;
      const keys = new Set(layout.flatMap((x) => x.items.map((it) => it.key)));
      prune(knobDials, keys);
      prune(followerDials, keys);
      prune(knobGroups, new Set(layout.map((x) => x.group)));
      const drawn = layout.map(({ group, items }) => {
        const frame = ensure(knobGroups, group, () => createKnobGroup({ ui, M, mutes, knobs, fills, actions, group }));
        frame.render({ isFull });
        return { frame, els: items.map((it) => it.draw()) };
      });
      const sig = JSON.stringify(layout.map((x) => [x.group, x.items.map((it) => it.key)]));
      const isNew = sig !== lastSig;
      lastSig = sig;
      if (isNew)
        drawn.forEach(({ frame, els }) => {
          frame.place(els);
          strip.appendChild(frame.el);
        });
      strip.style.display = isFull ? "flex" : "grid";
      strip.style.gap = isFull ? "8px" : "6px";
      strip.style.gridTemplateColumns = `repeat(${M.tracks.length}, minmax(0, 72px))`;
      if (!isFull) {
        lastWidth = 0;
        lastSelected = null;
        away.style.display = "none";
        before.show(false, []);
        after.show(false, []);
        return;
      }
      if (isNew || strip.scrollWidth !== lastWidth) measure();
      follow();
      const [from, to] = [strip.scrollLeft, strip.scrollLeft + strip.clientWidth];
      const isNeeded = lastWidth > el.clientWidth;
      away.style.display = isNeeded ? "grid" : "none";
      if (isNeeded) {
        const tracks = M.tracks.filter(isAway);
        away.style.gridTemplateRows = `repeat(${Math.min(AWAY * rows, tracks.length)}, auto)`;
        setAway(tracks.map(awayTrack).join(""));
      }
      const namesOf = (hidden) => hidden.map(({ name }) => name);
      before.show(isNeeded, namesOf(places.filter((place) => place.left < from - 1)));
      after.show(isNeeded, namesOf(places.filter((place) => place.right > to + 1)));
    };
    return { el, render };
  }

  // src/mixer/ui/dock.ts
  function createDock({
    rt,
    M,
    mixer,
    prefs,
    mutes,
    buttons,
    knobs,
    knobKeys,
    all: all3,
    actions,
    keyboard,
    chain,
    fills,
    audio,
    recorder
  }) {
    const ui = createUi();
    const components = {
      help: createHelpPanel({ ui, keyboard }),
      knobs: createKnobPanel({ ui, M, mixer, mutes, buttons, actions, knobs, knobKeys, all: all3, fills }),
      scenes: createSceneSlots({ ui, M, actions }),
      chain: createChainSteps({ ui, chain, keyboard }),
      fader: createFaderSlot({ ui, M, actions, chain, keyboard }),
      mode: createModeLine({ ui, M, mixer, fills, keyboard, audio, recorder, actions })
    };
    const dock = ui.box(`
    position:absolute; z-index:11; left:0; right:0; bottom:0;
    display:flex; flex-direction:column; gap:8px; align-items:flex-start; pointer-events:none;
    font-size:12px; line-height:1.2; font-family:var(--mx-font,monospace);
  `);
    dock.id = "mixer-dock";
    const panels = ui.box("position:relative; align-self:stretch; padding:8px 12px 0;");
    Object.assign(components.help.el.style, { position: "absolute", left: "12px", right: "12px", bottom: "0" });
    panels.append(components.knobs.el, components.help.el);
    const bar = ui.box(`
    display:flex; gap:16px; align-items:center; align-self:stretch; padding:2px 12px;
    background:${ui.mix("var(--mx-fg)", 12)}; border-top:1px solid ${ui.mix("var(--mx-fg)", 22)};
  `);
    bar.append(components.scenes.el, components.chain.el, components.fader.el, components.mode.el);
    dock.append(panels, bar);
    const host = codePane() ?? document.body;
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
      rt.onCleanup(() => host.style.position = "");
    }
    host.appendChild(dock);
    rt.onCleanup(() => dock.remove());
    let room = 0;
    const makeRoom = (height) => {
      if (height === room || host === document.body) return;
      room = height;
      keepCursorInView(() => host.style.paddingBottom = height ? `${height}px` : "");
    };
    rt.onCleanup(() => makeRoom(0));
    mixer.setView = (view) => {
      if (!VIEWS.includes(view)) return;
      M.view = view;
      prefs.save();
    };
    mixer.cycleView = () => mixer.setView(followingView(M.view));
    const warned = /* @__PURE__ */ new Set();
    const attempt = (name, fn) => {
      try {
        fn();
      } catch (err) {
        if (!warned.has(name)) console.warn(`mixer dock, ${name}:`, err);
        warned.add(name);
      }
    };
    const syncTheme = createThemeSync(dock);
    let raf = 0;
    let frame = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const isHidden = viewOf(M) === "hidden";
      panels.style.display = isHidden ? "none" : "";
      dock.style.display = isHidden && !M.picked.view ? "none" : "flex";
      if (dock.style.display === "none") return makeRoom(0);
      if (frame++ % 30 === 0) attempt("theme", syncTheme);
      const isHelp = keyboard.helpShown();
      components.knobs.el.style.display = isHelp ? "none" : "flex";
      for (const name in components) if (name !== "knobs" || !isHelp) attempt(name, components[name].render);
      makeRoom(dock.offsetHeight);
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
    M,
    audio,
    output,
    evaluation,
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
        baseLatency: ctx?.baseLatency,
        outputLatency: ctx?.outputLatency,
        speed: output.speed(),
        // of the audio clock, normally 1
        underruns: ctx?.playbackStats?.underrunEvents,
        underrunSeconds: ctx?.playbackStats?.underrunDuration,
        connectPatched: AudioNode.prototype.connect !== audio.nativeConnect,
        ...Object.assign({}, ...extensions().map((x) => x.diag?.()))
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
        "__mixerFillCount",
        "__mixerFillKeys",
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
    let isChecked = false;
    evaluation.onSettled(() => {
      if (!isChecked) mixer.check();
      isChecked = true;
    });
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
    const mutes = createMutes({ M, mixer, store });
    const buttons = createButtons({ rt, M, mixer, evaluation, quantize });
    const keep = createKeep({ rt, M, mixes, store });
    const scenes = createScenes({ M, mixer, mixes, store, evaluation, keep });
    const morph = createMorph({ rt, M, mixer, mixes, store, prefs, quantize });
    const chain = createChain({ rt, M, mixer, mixes, store, morph, quantize });
    const audio = createAudio({ rt, M, mutes, evaluation, quantize });
    const liveKnobs = createLiveKnobs({ rt, M, quantize, audio, buttons });
    const knobs = createKnobs({ M, mixer, store, evaluation, quantize, liveKnobs });
    const knobKeys = createKnobKeys({ M, mixer, knobs });
    const all3 = createAll({ M, mixer, store, buttons, knobs, quantize });
    const session = createSession({ M, mixer, store, mutes, buttons, all: all3, scenes, morph, prefs, quantize });
    const fills = createFills({ rt, M, mixer, prefs, evaluation });
    rt.onCleanup(
      extend("mixer", {
        follow: liveKnobs.mark,
        fills: fills.applyOther,
        orbitsOf(track) {
          const name = mutes.resolve(track);
          return { name: name ?? `track ${track}`, orbits: name ? audio.orbitsFor(name) : [] };
        },
        tracksOn: audio.tracksOn,
        sendBack(v, control) {
          const name = liveKnobs.nameOf(v, control);
          if (name !== void 0) buttons.sendBack(name);
        },
        soloed: () => M.tracks.filter((key) => mutes.status(key, M.live) === "solo"),
        inFills: (orbit) => new Set(audio.tracksOn(orbit).flatMap((key) => [...fills.controlsOf(key)]))
      })
    );
    const perScene = createPerScene({ rt, M, store, audio });
    const tracks = createTracks({ M, mixer, store, mutes, audio, fills, perScene, evaluation, quantize });
    evaluation.hookPlaying((pat) => perScene.decide(fills.decide(liveKnobs.apply(tracks.mute(pat)))));
    const actions = createActions({
      M,
      mixer,
      store,
      mutes,
      buttons,
      scenes,
      morph,
      session,
      knobs,
      knobKeys,
      all: all3,
      fills,
      quantize
    });
    const recorder = createRecorder({ rt, mixer, audio });
    const keyboard = createKeyboard({ rt, M, mixer, actions, quantize, morph, scenes, chain, all: all3, recorder });
    createDock({
      rt,
      M,
      mixer,
      prefs,
      mutes,
      buttons,
      knobs,
      knobKeys,
      all: all3,
      actions,
      keyboard,
      chain,
      fills,
      audio,
      recorder
    });
    const output = createOutputWatch({ rt });
    createDiagnostics({ M, audio, output, evaluation, mixer });
    addToReference(rt, MIXER_DOCS);
  }

  // src/entries/mixer.ts
  installFeature("mixer", installPerformanceMixer);
})();
// mini-on
