// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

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
      },
      every: (ms, fn) => {
        const timer = setInterval(fn, ms);
        cleanups.push(() => clearInterval(timer));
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

  // src/synths/reference.ts
  var SYNTH_DOCS = {
    dcoramp: {
      text: "Level of the ramp in the sound `dco`.",
      args: { level: ["0 is silent", 1] },
      example: 'note("c2 c2 eb2 g1").s("dco").dcoramp("<1 0>").dcopulse(.8)'
    },
    dcopulse: {
      text: "Level of the pulse in the sound `dco`. `pw`, `pwrate` and `pwsweep` are for its width.",
      args: { level: ["0 is silent", 0] },
      example: 'note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("dco").dcoramp(.5).dcopulse(.8).pwrate(.4).pwsweep(.6)'
    },
    dcosub: {
      text: "Level of the sub in the sound `dco`, a square an octave lower.",
      args: { level: ["0 is silent", 0] },
      example: 'note("c2 c2 eb2 g1").s("dco").dcosub(.6).lpf(900)'
    },
    foldbias: {
      text: "How uneven the folds are in the sound `complex`, which `warp` folds: odd harmonics at 0, even ones at 1, and both in between.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c3 eb3 g3 bb3").s("complex").warp(.45).foldbias("<0 .3 1>")'
    },
    foldwidth: {
      text: "Folds the left less and the right more in the sound `complex`.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("<c3 ab2>").s("complex").warp(.4).foldwidth(.8)'
    },
    cross: {
      text: "How much the second oscillator of the sound `complex` modulates the first.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c4 g4 eb5 bb4").s("complex").cross(.6).crossratio(3.5).decay(1.5).sustain(0)'
    },
    crossratio: {
      text: "The pitch of the second oscillator of the sound `complex`. Whole numbers are in harmony, and others sound like metal.",
      args: { ratio: ["a multiple of the note", 1] },
      example: 'note("c4 g4 eb5 bb4").s("complex").cross(.5).crossratio("<1 2 3.5>")'
    },
    crossback: {
      text: "How much the first oscillator of the sound `complex` modulates the second back. It gets rough, and wild near 1. It needs some `cross`.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c1*4").s("complex").cross(.5).crossback("<0 .3 .5 .7>").warp(.3)'
    },
    crossfold: {
      text: "How much the second oscillator of the sound `complex` moves the folds of the first: from a growl to a snarl.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c2 c2 eb2 g1").s("complex").warp(.3).crossfold("<.2 .5>").crossratio(2)'
    },
    selfmod: {
      text: "How much the first oscillator of the sound `complex` modulates itself: from a sine to a ramp around 0.6, and to noise above 0.9.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c2 c2 eb2 g1").s("complex").selfmod("<0 .3 .6 .95>")'
    },
    complexsub: {
      text: "Level of a sine an octave lower in the sound `complex`, which skips everything else.",
      args: { level: ["0 is silent", 0] },
      example: 'note("c2 c2 eb2 g1").s("complex").warp(.3).complexsub(.6)'
    },
    structure: {
      text: "What the sounds `modal`, `string` and `sympathetic` are made of. `modal` goes from a bowl to a metal bar, `string` from slack to tight, and `sympathetic` moves the other strings up.",
      args: { amount: ["from 0 to 1. Unless you set it, .78 for modal, .5 for string and .4 for sympathetic."] },
      example: 'note("c4 g4 eb5 bb4").s("modal").structure("<.1 .28 .6 .78>")'
    },
    brightness: {
      text: "How bright the sounds `modal`, `string` and `sympathetic` are: from wood and nylon to glass and steel.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 'note("c3 eb3 g3 c4").s("modal").brightness("<.3 .8>")'
    },
    damping: {
      text: "How long the sounds `modal`, `string` and `sympathetic` ring, and higher is longer: from about 0.2 to 15 seconds.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 'note("c3 g3 eb3 bb3").s("string").damping("<.25 .6>")'
    },
    position: {
      text: "Where the sounds `modal`, `string` and `sympathetic` are struck: hollow in the middle, at 0.5, and thin near the ends. Unless you set it, it is what suits the sound.",
      args: { place: ["from 0 to 1"] },
      example: 'note("c3 g3 eb3 bb3").s("string").position("<.1 .5>")'
    },
    glide: {
      text: "Makes a note slide from the one before it, on `dco`, `complex`, `modal`, `string` and `sympathetic`. It never takes longer than the note.",
      args: { seconds: ["how long that takes"] },
      example: 'note("c2 c2 c3 g2").s("dco").glide("0 0 0 .1").lpf(400).lpq(12).lpenv(4)'
    }
  };

  // src/shared/strudel.ts
  var strudel_exports = {};
  __export(strudel_exports, {
    SOON: () => SOON,
    activePatternId: () => activePatternId,
    audioController: () => audioController,
    codePane: () => codePane,
    cps: () => cps,
    cycleAt: () => cycleAt,
    dependencies: () => dependencies,
    evaluationState: () => evaluationState,
    freeLfo: () => freeLfo,
    heardAt: () => heardAt,
    heardNow: () => heardNow,
    helpers: () => helpers,
    hookRegister: () => hookRegister,
    hookScheduler: () => hookScheduler,
    isEvaluated: () => isEvaluated,
    isInCode: () => isInCode,
    keepCursorInView: () => keepCursorInView,
    makeOrbit: () => makeOrbit,
    nameWorkletParams: () => nameWorkletParams,
    onLoad: () => onLoad,
    openPatternId: () => openPatternId,
    partName: () => partName,
    partOf: () => partOf,
    pitchPartName: () => pitchPartName,
    playMissed: () => playMissed,
    playing: () => playing,
    registerSound: () => registerSound,
    replaceInCode: () => replaceInCode,
    scheduler: () => scheduler,
    soonest: () => soonest,
    soundData: () => soundData,
    startOf: () => startOf,
    stoppedOrNot: () => stoppedOrNot,
    userPatternIds: () => userPatternIds,
    watchLfo: () => watchLfo,
    watchNotes: () => watchNotes,
    watchSound: () => watchSound
  });
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  var registerSound = (name, trigger, data) => globalThis.registerSound?.(name, trigger, data);
  function watchNotes(see) {
    const register = globalThis.registerChainEffect;
    register?.("duration", ({ value, audioContext, start }) => void see(value, audioContext, start));
    return () => register?.("duration", () => void 0);
  }
  function makeOrbit({ orbit, channels }) {
    const now = audioController()?.audioContext.currentTime ?? 0;
    void globalThis.superdough?.({ s: "~", orbit, channels }, now + 0.1, 0);
  }
  var helpers = () => globalThis;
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
  var partOf = (name, param) => ({ parameters: /* @__PURE__ */ new Map([[name, param]]) });
  var watched = /* @__PURE__ */ new WeakMap();
  function watchSound(name, by, see) {
    const sound = globalThis.getSound?.(name);
    if (!sound?.onTrigger || watched.get(sound)?.all.has(by)) return;
    const { onTrigger } = sound;
    const all = watched.get(sound)?.all ?? /* @__PURE__ */ new Map();
    if (!watched.has(sound)) {
      const done = (value, handle) => {
        if (handle) all.forEach((see2) => see2(value, handle));
        return handle;
      };
      sound.onTrigger = (time, value, ...rest) => {
        const handle = onTrigger(time, value, ...rest);
        return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle);
      };
      watched.set(sound, { all, undo: () => sound.onTrigger = onTrigger });
    }
    all.set(by, see);
    return () => {
      all.delete(by);
      if (all.size) return;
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
  var stoppedOrNot = () => repl()?.scheduler;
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
      const open = JSON.parse(sessionStorage.getItem("viewingPatternData") || "null");
      return open ? open.id || null : activePatternId();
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
  function onLoad(then) {
    const mirror = globalThis.strudelMirror;
    if (!mirror?.setCode) return () => {
    };
    const { setCode } = mirror;
    mirror.setCode = (code) => {
      setCode.call(mirror, code);
      then();
    };
    return () => void Reflect.deleteProperty(mirror, "setCode");
  }
  var openCode = () => globalThis.strudelMirror?.editor?.state.doc.toString() ?? "";
  var placesOf = (what, code = openCode()) => {
    return [...code.matchAll(what)].filter(
      ({ index }) => !/(^|\s)\/\//.test(code.slice(code.lastIndexOf("\n", index) + 1, index))
    );
  };
  var isInCode = (what) => placesOf(what).length > 0;
  var isEvaluated = (what) => placesOf(what, repl()?.state?.activeCode ?? "").length > 0;
  function replaceInCode(what, insert) {
    const changes = placesOf(what).map(({ index, 0: { length } }) => ({ from: index, to: index + length, insert }));
    if (changes.length) globalThis.strudelMirror?.editor?.dispatch({ changes });
    return changes.length > 0;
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

  // src/shared/worklet.ts
  var LOUDEST = 20;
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
const clean = (input) => {
  for (const side of input) for (let i = 0; i < side.length; i++) if (!(Math.abs(side[i]) < ${LOUDEST})) side[i] = 0
}
const createClock = () => {
  let [last, again] = [-1, 0]
  return (length) => {
    again = currentFrame === last ? again + 1 : 0
    last = currentFrame
    return last + again * length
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
  var TAIL = 0.03;
  function defineWorklet(title, params, functions, make) {
    const descriptors = Object.entries(params).map(([name2, [defaultValue, minValue, maxValue, each]]) => {
      return { name: name2, defaultValue, minValue, maxValue, automationRate: each ? "a-rate" : "k-rate" };
    });
    const code = `
${Object.entries(functions).map(([name2, fn]) => `const ${name2} = ${fn}`).join("\n")}
const EACH = new Set(${JSON.stringify(Object.keys(params).filter((name2) => params[name2][3]))})
register(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(descriptors)}
  constructor({ processorOptions: options }) {
    super()
    this.run = ${make}
    this.clock = createClock()
    this.values = {}
    this.waiting = true // until it is connected, which may be a moment after it was made
    this.left = 0
    this.port.onmessage = ({ data }) => {
      if (data && this.run.receive) return this.run.receive(data)
      this.waiting = false
      this.port.close() // or all this would stay in memory when its node listens, even after it ended
    }
  }
  process([input = []], [output], parameters) {
    if (input.length) {
      this.waiting = false
      this.left = ${TAIL} * sampleRate
    } else this.left -= output[0].length
    clean(input)
    for (const name in parameters) this.values[name] = EACH.has(name) ? parameters[name] : parameters[name][0]
    if (this.run(input, output, this.values, this.clock(output[0].length)) === false) return false
    return this.waiting || this.left > 0 // false ends it for good
  }
})`;
    const { name, prepare } = defineModule(title, code);
    const create = (context, options = {}) => new AudioWorkletNode(context, name, { ...options, processorOptions: options.processorOptions ?? {} });
    return { create, prepare };
  }
  function preload(rt, feature, worklets) {
    const loaded = /* @__PURE__ */ new WeakMap();
    const isReady = (context) => {
      if (!loaded.has(context)) {
        loaded.set(context, "loading");
        Promise.all(worklets.map((worklet) => worklet.prepare(context))).then(
          () => loaded.set(context, "ready"),
          (err) => console.warn(feature + ":", err)
        );
      }
      return loaded.get(context) === "ready";
    };
    const timer = setTimeout(() => {
      const context = audioController()?.audioContext;
      if (context?.audioWorklet) isReady(context);
    });
    rt.onCleanup(() => clearTimeout(timer));
    return isReady;
  }

  // src/synths/complex.ts
  function createComplex(rate, start) {
    const LEVEL = 0.17;
    const MOST = 12;
    const TURN = 2 * Math.PI;
    const SIZE = 2048;
    const table = Float32Array.from({ length: SIZE + 2 }, (_, i) => Math.sin(TURN * i / SIZE));
    const sine = (turns) => {
      const at = (turns - Math.floor(turns)) * SIZE;
      const i = at | 0;
      return table[i] + (table[i + 1] - table[i]) * (at - i);
    };
    const CORNERS = -1 / 9;
    const FINE = 16;
    const TOP = MOST * 1.5;
    const bessel = [0, 1].map(
      (n) => Float32Array.from({ length: 6 * TOP * FINE + 2 }, (_, i) => {
        const x = i / FINE;
        if (x > 8) {
          const [p, q] = n ? [1 + 15 / 128 / x ** 2, 3 / 8 / x] : [1 - 9 / 128 / x ** 2, -1 / 8 / x];
          const angle = x - (n / 2 + 0.25) * Math.PI;
          return Math.sqrt(2 / Math.PI / x) * (p * Math.cos(angle) - q * Math.sin(angle));
        }
        let term = n ? x / 2 : 1;
        let all = term;
        for (let k = 1; k < 24; k++) all += term *= -(x * x) / 4 / k / (k + n);
        return all;
      })
    );
    const j = (n, x) => {
      const at = x * FINE;
      const i = at | 0;
      return bessel[n][i] + (bessel[n][i + 1] - bessel[n][i]) * (at - i);
    };
    const TIMES = 4;
    const TAPS = 48;
    const taps = Float32Array.from({ length: TAPS }, (_, i) => {
      const x = i - (TAPS - 1) / 2;
      const window2 = 0.42 - 0.5 * Math.cos(TURN * (i + 0.5) / TAPS) + 0.08 * Math.cos(2 * TURN * (i + 0.5) / TAPS);
      return Math.sin(Math.PI * x / TIMES) / (Math.PI * x) * window2;
    });
    const sum = taps.reduce((all, x) => all + x, 0);
    taps.forEach((x, i) => taps[i] = x / sum);
    const LOWS = 1 - Math.exp(-TURN * 8 / rate);
    const createSide = () => ({
      gain: 0,
      // how far it is folded
      folds: 0,
      // how loud that is, next to the note
      note: 0,
      // what the folds have of the note, and how far they are off the middle
      middle: 0,
      heard: new Float32Array(2 * TAPS),
      // twice, so that it can always be read in one go
      low: 0
    });
    const sides = [createSide(), createSide()];
    let place = 0;
    const down = (side) => {
      let all = 0;
      for (let i = 0; i < TAPS; i++) all += side.heard[place + i] * taps[i];
      side.low += (all - side.low) * LOWS;
      return all - side.low;
    };
    let [first, second] = [0, 0];
    let [last, before] = [0, 0];
    let [level, offset] = [0, 0];
    let [fold, uneven, wide, moved] = [NaN, NaN, NaN, NaN];
    let half = 0;
    const gainOf = (side) => MOST * (Math.min(1, Math.max(0, fold)) || 0) ** 1.5 * (1 + (side ? 0.5 : -0.5) * (Math.min(1, Math.max(0, wide)) || 0));
    let [levelled, wait] = [true, 0];
    const setLevels = () => {
      offset = (Math.min(1, Math.max(0, uneven)) || 0) / 4;
      const cos = (n) => sine(n * offset + 0.25);
      const powers = sides.map((side) => {
        const x = side.gain;
        const places = moved > 0 ? [-0.98, -0.83, -0.56, -0.2, 0.2, 0.56, 0.83, 0.98] : [0];
        side.note = side.middle = 0;
        let all = 0;
        for (const place2 of places) {
          const y = Math.min(TOP, Math.abs(x + place2 * moved));
          const sign = x + place2 * moved < 0 ? -1 : 1;
          side.note += 2 * sign * (j(1, y) * cos(1) + CORNERS * j(1, 3 * y) * cos(3)) / places.length;
          side.middle += (j(0, y) * sine(offset) + CORNERS * j(0, 3 * y) * sine(3 * offset)) / places.length;
          const [two, four, six] = [2, 4, 6].map((n) => j(0, n * y) * cos(n));
          all += ((1 - two) / 2 + CORNERS ** 2 * (1 - six) / 2 + CORNERS * (two - four)) / places.length;
        }
        return Math.max(1e-9, all - side.middle ** 2 - side.note ** 2 / 2);
      });
      const power = (powers[0] + powers[1]) / 2;
      sides.forEach((side, i) => side.folds = FOLDS * Math.min(2, Math.sqrt(power / powers[i])));
      level = LEVEL / Math.sqrt(0.5 + FOLDS * FOLDS * power);
    };
    const FOLDS = 1.4;
    return function play2(_, output, params, frame) {
      const { frequency, detune, glide, warp, bias, width, cross, ratio, back, self, across, sub } = params;
      const each = (values) => values.length > 1 ? 1 : 0;
      const [f, d, g, w, b, s] = [frequency, detune, glide, warp, bias, width].map(each);
      const [c, r, k, m, a, o] = [cross, ratio, back, self, across, sub].map(each);
      const amount = (x, most) => (Math.min(1, Math.max(0, x)) || 0) * most / TURN;
      let [cents, bend] = [NaN, 1];
      for (let i = 0; i < output[0].length; i++) {
        if (frame + i < start) {
          output.forEach((side) => side[i] = 0);
          continue;
        }
        const off = detune[i * d] + glide[i * g];
        if (off !== cents) bend = 2 ** ((cents = off) / 1200);
        const move = 7 * (Math.min(1, Math.max(0, across[i * a])) || 0) ** 1.5;
        if (warp[i * w] !== fold || bias[i * b] !== uneven || width[i * s] !== wide || move !== moved) {
          ;
          [fold, uneven, wide, moved] = [warp[i * w], bias[i * b], width[i * s], move];
          sides.forEach((side, n) => side.gain = gainOf(n));
          levelled = false;
        }
        if (wait > 0) wait--;
        if (!levelled && wait === 0) {
          setLevels();
          [levelled, wait] = [true, 8];
        }
        const step = Math.min(0.45, Math.max(-0.45, frequency[i * f] * bend / rate || 0)) / TIMES;
        const other = Math.min(0.45, Math.max(-0.45, step * ratio[i * r] || 0));
        const swing = Math.min(move, 0.12 / Math.abs(other || 1e-9));
        const room = (0.45 / (1 + sides[1].gain + swing) - Math.abs(step)) / Math.abs(other || 1e-9);
        const to = Math.min(amount(cross[i * c] * Math.abs(cross[i * c]), 6), Math.max(0, room) / TURN);
        const from = amount(back[i * k] * Math.abs(back[i * k]), 4);
        const x = Math.min(1, Math.max(0, self[i * m])) || 0;
        const own = (1.7 * x + 2.3 * x ** 10) / TURN;
        const isWide = wide > 0;
        for (let n = 0; n < TIMES; n++) {
          first += step;
          first -= Math.floor(first);
          second += other;
          second -= Math.floor(second);
          const mean = (last + before) / 2;
          const mover = sine(second + from * mean);
          const now = sine(first + to * mover + own * mean);
          before = last;
          last = now;
          place = (place + 1) % TAPS;
          for (let x2 = 0; x2 < (isWide ? 2 : 1); x2++) {
            const side = sides[x2];
            const plain = sine((side.gain + swing * mover) * now / TURN + offset);
            const folded = plain + CORNERS * plain * (3 - 4 * plain * plain);
            const rest = folded - side.note * now - side.middle;
            side.heard[place] = side.heard[place + TAPS] = level * (now + side.folds * rest);
          }
          if (!isWide) sides[1].heard[place] = sides[1].heard[place + TAPS] = sides[0].heard[place];
        }
        place = (place + 1) % TAPS;
        const left = down(sides[0]);
        if (!isWide) sides[1].low = sides[0].low;
        const right = isWide ? down(sides[1]) : left;
        place = (place + TAPS - 1) % TAPS;
        half += step * TIMES / 2;
        half -= Math.floor(half);
        const low = LEVEL * Math.SQRT2 * (sub[i * o] || 0) * sine(half);
        output[0][i] = left + low;
        if (output[1]) output[1][i] = right + low;
      }
    };
  }
  var complex = defineWorklet(
    "complex",
    {
      frequency: [440, -1e5, 1e5, "each"],
      // FM can take it anywhere
      detune: [0, -1e5, 1e5, "each"],
      glide: [0, -1e5, 1e5, "each"],
      warp: [0, -10, 10, "each"],
      bias: [0, -10, 10, "each"],
      width: [0, -10, 10, "each"],
      cross: [0, -10, 10, "each"],
      ratio: [1, 0, 1e3, "each"],
      back: [0, -10, 10, "each"],
      self: [0, -10, 10, "each"],
      across: [0, -10, 10, "each"],
      sub: [0, 0, 4, "each"]
    },
    { createComplex },
    `createComplex(sampleRate, options.start * sampleRate)`
  );

  // src/synths/dco.ts
  function createDco(rate, start) {
    const LEVEL = 0.255;
    let note = 0;
    let phase = 0;
    let high = false;
    let below = 1;
    let flipped = false;
    const smooth = (t) => {
      if (t > 0) return 1 - smooth(-t);
      if (t < -1) return Math.max(0, t + 2) ** 4 / 24;
      const u = t + 1;
      return 1 / 24 + u / 6 + u * u / 4 + u ** 3 / 6 - u ** 4 / 8;
    };
    const next = [0, 0, 0, 0];
    const jump = (height, ago) => {
      next[0] += height * smooth(ago - 2);
      next[1] += height * smooth(ago - 1);
      next[2] += height * (smooth(ago) - 1);
      next[3] += height * (smooth(ago + 1) - 1);
    };
    let [last, before] = [0, 0];
    let [ramp, pulse, sub] = [0, 0, 0];
    let width = 0.5;
    let speed = 0;
    const run = (part, ago) => {
      let left = part;
      while (left > 0) {
        const edge = Math.min(high ? 1 : 1 - width, flipped ? 1 : 0.5);
        const time = Math.max(0, (edge - phase) / speed);
        if (!(time <= left)) {
          phase += left * speed;
          return;
        }
        left -= time;
        phase = Math.max(phase, edge);
        if (!high && edge === 1 - width) {
          jump(2 * pulse, ago + left);
          high = true;
        } else if (!flipped) {
          jump(-2 * below * sub, ago + left);
          below = -below;
          flipped = true;
        } else {
          jump(-2 * ramp, ago + left);
          jump(-2 * pulse, ago + left);
          phase = 0;
          high = false;
          flipped = false;
        }
      }
    };
    return function play2(_, [output], params, frame) {
      const { frequency, detune, glide, pulsewidth, warp } = params;
      const each = (values) => values.length > 1 ? 1 : 0;
      const [f, d, g, w, s] = [frequency, detune, glide, pulsewidth, warp].map(each);
      const [r, p, b] = [params.ramp, params.pulse, params.sub].map(each);
      let [cents, bend] = [NaN, 1];
      let [sync, faster] = [NaN, 1];
      for (let i = 0; i < output.length; i++) {
        if (frame + i < start) {
          output[i] = 0;
          continue;
        }
        const off = detune[i * d] + glide[i * g];
        if (off !== cents) bend = 2 ** ((cents = off) / 1200);
        if (warp[i * s] !== sync) faster = 16 ** Math.min(1, (sync = warp[i * s]) ** 2 || 0);
        const step = Math.min(0.45, Math.max(0, frequency[i * f] * bend / rate || 0));
        speed = step * faster;
        width = (1 - Math.min(0.96, Math.max(-0.96, pulsewidth[i * w] || 0))) / 2;
        ramp = params.ramp[i * r];
        pulse = params.pulse[i * p];
        sub = params.sub[i * b];
        const time = (1 - note) / step;
        if (time <= 1) {
          run(time, 1 - time);
          jump(-2 * phase * ramp, 1 - time);
          if (high) jump(-2 * pulse, 1 - time);
          phase = 0;
          high = false;
          flipped = false;
          run(1 - time, 0);
          note = (1 - time) * step;
        } else {
          run(1, 0);
          note += step;
        }
        next[2] += (2 * phase - 1) * ramp + ((high ? 1 : -1) - (2 * width - 1)) * pulse + below * sub;
        const now = next[0];
        next[0] = next[1];
        next[1] = next[2];
        next[2] = next[3];
        next[3] = 0;
        output[i] = LEVEL * (1.45 * last - 0.225 * (before + now));
        before = last;
        last = now;
      }
    };
  }
  var dco = defineWorklet(
    "dco",
    {
      frequency: [440, -1e5, 1e5, "each"],
      // FM can take it anywhere
      detune: [0, -1e5, 1e5, "each"],
      glide: [0, -1e5, 1e5, "each"],
      pulsewidth: [0.5, -10, 10, "each"],
      warp: [0, -10, 10, "each"],
      ramp: [1, 0, 4, "each"],
      pulse: [0, 0, 4, "each"],
      sub: [0, 0, 4, "each"]
    },
    { createDco },
    `createDco(sampleRate, options.start * sampleRate)`
  );

  // src/synths/glide.ts
  function createGlide() {
    const REMEMBERED = 8;
    const orbits = /* @__PURE__ */ new Map();
    return (param, v, hz, time, length) => {
      let chords = orbits.get(v.orbit) ?? [];
      if ((chords.at(-1)?.time ?? 0) > time + 10) chords = [];
      orbits.set(v.orbit, chords);
      let chord = chords.find((c) => Math.abs(c.time - time) < 1e-3);
      if (!chord) {
        chords.push(chord = { time, notes: [] });
        chords.sort((a, b) => a.time - b.time);
        if (chords.length > REMEMBERED) chords.shift();
      }
      const last = chords[chords.indexOf(chord) - 1];
      const from = last?.notes[Math.min(chord.notes.length, last.notes.length - 1)];
      const seconds = Math.min(Number(v.glide) || 0, length);
      const note = { hz, cents: 0, speed: seconds / 5 };
      if (from && seconds > 0 && hz > 0) {
        const left = from.cents ? from.cents * Math.exp(-(time - last.time) / from.speed) : 0;
        note.cents = 1200 * Math.log2(from.hz / hz) + left;
        param.setValueAtTime(note.cents, time);
        param.setTargetAtTime(0, time, note.speed);
      }
      chord.notes.push(note);
    };
  }

  // src/synths/oscillators.ts
  var OSCILLATORS = {
    dco: {
      worklet: dco,
      sides: 1,
      controls: { dcoramp: ["ramp", 1], dcopulse: ["pulse", 0], dcosub: ["sub", 0] },
      hasPulse: true
    },
    complex: {
      worklet: complex,
      sides: 2,
      controls: {
        foldbias: ["bias", 0],
        foldwidth: ["width", 0],
        cross: ["cross", 0],
        crossratio: ["ratio", 1],
        crossback: ["back", 0],
        selfmod: ["self", 0],
        crossfold: ["across", 0],
        complexsub: ["sub", 0]
      }
    }
  };
  var number = (v, otherwise) => v === void 0 ? otherwise : Number(v);
  function installOscillators(rt, glide) {
    Object.entries(OSCILLATORS).forEach(([name, oscillator]) => install(rt, glide, name, oscillator));
  }
  function install(rt, glide, name, { worklet, sides, controls, hasPulse }) {
    const { helpers: helpers2 } = strudel_exports;
    Object.keys(controls).forEach((control) => globalThis.registerControl(control));
    const trigger = async (time, value, onended) => {
      const context = audioController()?.audioContext;
      if (!context) return;
      await worklet.prepare(context);
      if (context.currentTime > time) return;
      const v = value;
      const {
        applyFM,
        applyParameterModulators,
        getADSRValues,
        getFrequencyFromValue,
        getParamADSR,
        getPitchEnvelope,
        getVibratoOscillator,
        webAudioTimeout
      } = helpers2();
      const [attack, decay, sustain, release] = getADSRValues(
        [v.attack, v.decay, v.sustain, v.release],
        "linear",
        [1e-3, 0.05, 0.6, 0.01]
      );
      const held = time + v.duration;
      const end = held + release + 0.01;
      const hz = getFrequencyFromValue(v);
      const source = worklet.create(context, {
        numberOfInputs: 0,
        outputChannelCount: [sides],
        processorOptions: { start: time },
        parameterData: {
          frequency: hz,
          ...hasPulse && { pulsewidth: number(v.pw, 0.5) },
          warp: number(v.warp, 0),
          ...Object.fromEntries(
            Object.entries(controls).map(([control, [param2, otherwise]]) => [param2, number(v[control], otherwise)])
          )
        }
      });
      const param = (name2) => source.parameters.get(name2);
      const level = new GainNode(context, { gain: 0 });
      source.connect(level);
      getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, "linear");
      getPitchEnvelope(param("detune"), v, time, held);
      glide(param("glide"), v, hz, time, v.duration);
      const vibrato = getVibratoOscillator(param("detune"), v, time);
      const fm = applyFM(param("frequency"), v, time);
      const lfos2 = {
        pw_lfo: hasPulse && applyParameterModulators(
          context,
          param("pulsewidth"),
          time,
          end,
          { offset: number(v.pw, 0.5), values: [], holdEnd: held, defaultValues: [] },
          { frequency: v.pwrate, depth: v.pwsweep, defaultDepth: 0.3 }
        ),
        warp_lfo: applyParameterModulators(
          context,
          param("warp"),
          time,
          end,
          {
            offset: v.warp,
            amount: v.warpenv,
            defaultAmount: 0.5,
            shape: "linear",
            values: [v.warpattack, v.warpdecay, v.warpsustain, v.warprelease],
            holdEnd: held,
            defaultValues: [0, 0.5, 0, 0.1]
          },
          {
            frequency: v.warpsync == null ? v.warprate : cps() * Number(v.warpsync),
            depth: v.warpdepth,
            defaultDepth: 0.5,
            shape: v.warpshape,
            skew: v.warpskew,
            dcoffset: v.warpdc ?? 0
          }
        )
      };
      const timer = webAudioTimeout(
        context,
        () => {
          source.port.postMessage(0);
          [source, level, ...Object.values(lfos2)].forEach((node) => node && node.disconnect());
          vibrato?.stop();
          fm?.stop();
          onended?.();
        },
        time,
        end
      );
      const parts = Object.entries(controls).map(([control, [name2]]) => [
        partName(control),
        [partOf("gain", param(name2))]
      ]);
      return {
        node: level,
        nodes: {
          source: [source],
          ...Object.fromEntries(
            Object.entries(lfos2).filter(([, lfo]) => lfo).map(([name2, lfo]) => [name2, [lfo]])
          ),
          ...Object.fromEntries(parts),
          ...fm?.nodes,
          ...vibrato?.nodes
        },
        stop: (at) => timer.stop(at)
      };
    };
    registerSound(name, trigger, { type: "synth", prebake: true });
    rt.onCleanup(() => {
      Object.keys(controls).forEach((control) => Reflect.deleteProperty(Pattern.prototype, control));
      globalThis.soundMap?.setKey(name, void 0);
    });
  }

  // src/synths/resonator.ts
  function createFilter() {
    let [g, r, h] = [0, 1, 1];
    const held = new Float64Array(4);
    return {
      tune(f, q) {
        const before = g;
        g = Math.tan(Math.PI * Math.min(0.497, f));
        r = 1 / q;
        h = 1 / (1 + r * g + g * g);
        if (g < before) for (let i = 0; i < 2; i++) held[i] = held[i + 2] + g / before * (held[i] - held[i + 2]);
      },
      lowpass(x) {
        const a = held[0];
        const b = held[1];
        const high = (x - r * a - g * a - b) * h;
        const band = g * high + a;
        const low = g * band + b;
        held[0] = g * high + band;
        held[1] = g * band + low;
        held[2] = band;
        held[3] = low;
        return low;
      }
    };
  }
  function createModes(rate) {
    const COUNT = 60;
    const [g, r, h, a, b, gain] = Array.from({ length: 6 }, () => new Float64Array(COUNT));
    let count = COUNT;
    let [was, at] = ["", NaN];
    const stretch = (structure) => {
      if (structure < 0.25) return (structure - 0.25) * 0.25;
      if (structure < 0.3) return 0;
      if (structure < 0.9) return 0.01 * 10 ** ((structure - 0.3) / 0.6 * 2.005) - 0.01;
      return 1.5 - Math.cos(Math.min(1, (structure - 0.9) / 0.1) ** 2 * Math.PI) / 2;
    };
    const tune = (f, structure, light, seconds) => {
      let stiffness = stretch(structure);
      let factor = 1;
      let q = seconds * rate / 2.2;
      const brightness = light * light * (1 - 0.2 * (1 - structure) ** 8);
      let loss = brightness * (2 - brightness) * 0.85 + 0.15;
      const less = structure * (2 - structure) * 0.1;
      for (let i = 0; i < count; i++) {
        const partial = f * (i + 1) * factor;
        if (partial >= 0.49) {
          gain[i] = a[i] = b[i] = 0;
          g[i] = 0;
        } else {
          g[i] = Math.tan(Math.PI * partial);
          r[i] = 1 / (1 + partial * q);
          h[i] = 1 / (1 + r[i] * g[i] + g[i] * g[i]);
        }
        factor += stiffness;
        stiffness *= stiffness < 0 ? 0.93 : 0.98;
        loss += less * (1 - loss);
        q *= loss;
      }
    };
    return {
      set(f, structure, brightness, seconds, position) {
        const now = [f, structure, brightness, seconds].join();
        if (now !== was || position !== at) {
          for (let i = 0; i < count; i++) gain[i] = (i % 2 ? -0.5 : 0.5) * (1 + Math.cos(2 * Math.PI * position * i));
          at = position;
        }
        if (now !== was) tune(f, structure, brightness, seconds);
        was = now;
      },
      add(input, output, length, isStruck) {
        for (let i = 0; i < count; i++) {
          if (!g[i]) continue;
          const [gi, ri, hi, level] = [g[i], r[i], h[i], gain[i]];
          let [x, y] = [a[i], b[i]];
          for (let j = 0; j < length; j++) {
            const high = (0.125 * input[j] - ri * x - gi * x - y) * hi;
            const band = gi * high + x;
            x = gi * high + band;
            y += 2 * gi * band;
            output[j] += level * band;
          }
          a[i] = x;
          b[i] = y;
        }
        if (!isStruck) while (count && Math.abs(a[count - 1]) + Math.abs(b[count - 1]) < 1e-7) count--;
      }
    };
  }
  function createString(rate, filter) {
    const size = 2 ** Math.ceil(Math.log2(rate / 11));
    const line = new Float32Array(size);
    const total = new Float64Array(size);
    const last = size - 1;
    const KICK = 0.04;
    let now = 0;
    const from = [NaN, 0, 0, 0, 0, 0];
    const by = [0, 0, 0, 0, 0, 0];
    const state = { added: 0, x1: 0, x2: 0, loud: 0, most: 0, touch: 0, level: 0, limit: 0 };
    const PARTS = [0.17, 0.22];
    const passes = PARTS.map(() => new Float32Array(0));
    let lengths = [0, 0];
    const read = (delay) => {
      const whole = Math.floor(delay);
      const f = delay - whole;
      const at = now - whole;
      const y0 = line[at + 1 & last];
      const y1 = line[at & last];
      const y2 = line[at - 1 & last];
      const y3 = line[at - 2 & last];
      const c = (y2 - y0) * 0.5;
      const v = y1 - y2;
      const w = c + v;
      const d = w + v + (y3 - y1) * 0.5;
      return ((d * f - w - d) * f + c) * f + y1;
    };
    const around = (delay, wide) => {
      const from2 = Math.min(last - 1, Math.round(delay + wide));
      const to = Math.max(1, Math.round(delay - wide));
      return (total[now - to & last] - total[now - from2 - 1 & last]) / (from2 - to + 1);
    };
    return function add(input, output, length, [f, buzz, brightness, damping, position, clang = 0], sum) {
      const delay = Math.min(size - 4, Math.max(4, 1 / f));
      const seconds = 0.07 * 2 ** (8 * damping * (2 - damping));
      const cutoff = Math.min(24 + 48 * damping * damping + 24 * brightness * brightness, 96);
      const edge = Math.min(0.497, f * 2 ** (cutoff / 12));
      filter.tune(edge, 0.5);
      const late = f + Math.atan(Math.tan(Math.PI * f) / Math.tan(Math.PI * edge)) / Math.PI;
      const amounts = [clang, -clang];
      const wanted = PARTS.map((part) => clang ? Math.max(1, Math.round(part * delay)) : 0);
      const isOther = wanted.some((length2, i) => Math.abs(length2 - lengths[i]) > 0.15 * length2 || !length2 !== !lengths[i]);
      if (isOther) lengths = wanted;
      const passed = lengths.reduce((sum2, length2, i) => {
        const least = (1 + amounts[i]) / (1 - amounts[i]);
        return sum2 + (length2 && Math.atan(least * Math.tan(Math.PI * f * length2)) / (Math.PI * f));
      }, 0);
      const to = [
        Math.max(3, delay * (1 - late) - passed),
        0.5 - 0.9 * Math.abs(position - 0.5),
        // not all the way to the end, where it would hardly sound
        buzz,
        delay,
        10 ** (-3 * delay / (seconds * rate)),
        Math.min(1, brightness) ** 2
      ];
      const isNew = isNaN(from[0]);
      if (isOther && !isNew) from[0] = to[0];
      if (isOther && clang) {
        passes.forEach((pass, n) => {
          if (!pass.length) passes[n] = new Float32Array(size);
          for (let i = 1; i <= lengths[n]; i++) passes[n][now - i & last] = read(to[0] + i + (n ? lengths[0] : 0));
        });
      }
      for (let i = 0; i < to.length; i++) {
        if (isNew) from[i] = to[i];
        by[i] = (to[i] - from[i]) / length;
      }
      let [time, pluck, buzzing, cycle, loss, light] = from;
      let { added, x1, x2, loud, most, touch, level, limit } = state;
      const [time1, pluck1, buzzing1, cycle1, loss1, light1] = by;
      for (let j = 0; j < length; j++) {
        time += time1;
        pluck += pluck1;
        buzzing += buzzing1;
        cycle += cycle1;
        loss += loss1;
        light += light1;
        let s = read(time);
        if (buzzing > 1e-3) {
          const swing = around(time, cycle / 12) - around(time, cycle / 2);
          loud = Math.max(Math.abs(swing), loud * (1 - 0.05 / cycle));
          most = Math.max(loud, most);
          const calm = loud / (most + 1e-9);
          const edge2 = 0.8 + 0.15 * calm;
          const now2 = Math.max(0, swing - edge2 * loud) / (1 - edge2);
          level = Math.max(Math.abs(s), level * (1 - 0.3 / cycle));
          if (Math.abs(input[j]) > 1e-4) limit = Math.max(limit, level);
          limit *= loss ** (1 / cycle);
          s += (now2 - touch) * cycle * KICK * buzzing * Math.sqrt(calm) * Math.max(0, 1 - level / (limit + 1e-9));
          touch = now2;
        }
        if (lengths[0])
          for (let i2 = 0; i2 < 2; i2++) {
            const old = passes[i2][now - lengths[i2] & last];
            const back2 = s + amounts[i2] * old;
            passes[i2][now & last] = back2;
            s = old - amounts[i2] * back2;
          }
        s += input[j];
        const y = loss * ((1 + light) * 0.5 * x1 + (1 - light) * 0.25 * (s + x2));
        x2 = x1;
        x1 = s;
        s = filter.lowpass(y);
        line[now & last] = s;
        total[now & last] = added += s;
        now++;
        const back = cycle * pluck;
        const i = Math.floor(back);
        const p = line[now - i & last];
        const q = line[now - i - 1 & last];
        const heard = s - (p + (q - p) * (back - i));
        output[j] += heard;
        if (sum) sum[j] = heard;
      }
      for (let i = 0; i < to.length; i++) from[i] = to[i];
      Object.assign(state, { added, x1, x2, loud, most, touch, level, limit });
    };
  }
  function tightenString(structure) {
    const slack = Math.max(0, 1 - 2 * structure);
    const tight = Math.max(0, 2 * structure - 1);
    return { sag: 4 * slack ** 2, buzz: slack, clang: 0.5 * tight };
  }
  function tuneStrings(structure) {
    const NOTES = [-24, -12, -7.01955, 0, 7.01955, 12, 19.01955, 24, 24];
    const strings = [0];
    for (let x = structure; strings.length < 5; x += (1 - x) * 0.2) {
      const i = Math.min(7, Math.floor(x * 7));
      const f = x * 7 - i;
      const near = f < 0.5 ? 0.5 * (2 * f) ** 16 : 1 - 0.5 * (2 - 2 * f) ** 16;
      strings.push(NOTES[i] + (NOTES[i + 1] - NOTES[i]) * near);
    }
    return [...strings, strings[0] + 0.013, strings[1] + 0.011, strings[2] + 7e-3];
  }
  var STRUCTURE = { modal: 0.78, string: 0.5, sympathetic: 0.4 };
  var POSITION = { modal: 0.3, string: 0.2, sympathetic: 0.3 };
  function createBody(rate, model, parts) {
    const isModal = model === "modal";
    const modes = parts.createModes(isModal ? rate : 1);
    const strings = Array.from(
      { length: isModal ? 0 : model === "string" ? 1 : 8 },
      () => parts.createString(rate, parts.createFilter())
    );
    const SPEEDS = [0.5, 0.4, 0.35, 0.23, 0.211, 0.2, 0.171, 0.171];
    const DRIFT = 0.3;
    const burst = parts.createFilter();
    let along = new Float64Array(0);
    let time = 0;
    return {
      // Makes what strikes it softer or harder. `force` makes up for that, or dark notes are hard to hear.
      soften(f, brightness) {
        const cutoff = Math.min(0.499, f * 2 ** (8 * (brightness * (2 - brightness) - 0.5)));
        burst.tune(isModal ? cutoff : cutoff * 8, isModal ? 1.5 : 1);
        return { cutoff, force: 1 + 7 * (1 - brightness) ** 3 };
      },
      burst: burst.lowpass,
      // Adds to the output. `pull` is how far a slack string is pulled from its pitch, from 0 to 1. With `isStruck`, all of its
      // partials stay, as it can be struck again.
      ring(input, output, length, f, { structure, brightness, damping, position }, pull, isStruck) {
        if (isModal) {
          modes.set(f, structure, brightness, 0.07 * 2 ** (8 * damping * (2 - damping)), position);
          modes.add(input, output, length, isStruck);
        } else if (model === "string") {
          const { sag, buzz, clang } = parts.tightenString(structure);
          const rattle = buzz * Math.min(1, Math.sqrt(300 / (f * rate)));
          const own = Math.min(0.45, f * 2 ** (sag * pull / 12));
          const light = 1 - (1 - brightness) ** 2.5;
          const moved = position + 0.3 * (0.5 - position) * (0.5 - 0.5 * Math.cos(2 * Math.PI * DRIFT * time / rate));
          strings[0](input, output, length, [own, rattle, light, 0.95 * damping, moved, clang]);
        } else {
          if (along.length < length) along = new Float64Array(length);
          const light = 1 - (1 - brightness) ** 4;
          const long = 0.4 + 0.55 * damping;
          parts.tuneStrings(structure).forEach((note, n) => {
            const own = f * 2 ** (note / 12);
            if (!n) return void strings[0](input, output, length, [own, 0, brightness, 0.95 * damping, position], along);
            if (n === 1) for (let j = 0; j < length; j++) along[j] *= 0.2 / 8;
            const moved = 0.5 + 0.5 * Math.cos(2 * Math.PI * SPEEDS[n] * time / rate);
            const plucked = position + moved * (0.5 - Math.abs(0.5 - position)) * 0.9;
            strings[n](along, output, length, [own, 0, light, long + n / 8 * damping * (0.95 - long), plucked]);
          });
        }
        time += length;
      }
    };
  }
  function createLeveler() {
    const LOUDNESS = 0.6;
    let loudest = 0.5;
    return (sample) => {
      const now = Math.abs(sample);
      loudest += (now > loudest ? 0.05 : 2e-5) * (now - loudest);
      const x = 0.8 * sample / Math.max(1, loudest);
      return LOUDNESS * x * (27 + x * x) / (27 + 9 * x * x);
    };
  }
  function createResonator(rate, start, model, parts) {
    const BLOCK = 32;
    const PICK = 0.8;
    const isModal = model === "modal";
    const body = parts.createBody(rate, model, parts);
    const limit = parts.createLeveler();
    const SAG = 0.09 * rate;
    const [input, output] = Array.from({ length: 2 }, () => new Float64Array(BLOCK));
    let level = 1;
    let time = -1;
    let quiet = 0;
    let isOver = false;
    let [click, repeat] = [0, 0];
    let noise = new Float64Array(0);
    let [pick, release] = [0, 1];
    let [dcIn, dcOut] = [0, 0];
    const echo = new Float64Array(256);
    let wait = 1;
    const strike = (f, brightness, position) => {
      const { cutoff, force } = body.soften(f, brightness);
      if (isModal) {
        click = 0.175 * force * 2 ** (2 * cutoff * cutoff) / cutoff;
        return;
      }
      wait = (position * 0.9 + 0.05) / f;
      noise = new Float64Array(Math.max(1, Math.floor(wait))).map(() => 2 * Math.random() - 1);
      const strength = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length);
      noise = noise.map((x) => 0.577 * force * x / (strength || 1));
      while (wait >= 255) wait /= 2;
      repeat = (1 - position) * 0.8;
      if (model !== "string") return;
      pick = PICK;
      release = 0.08 / f * 2 ** (3 * (0.5 - brightness));
      noise = noise.map((x) => x * (220 / (f * rate)) ** 0.25);
    };
    const excite = (length) => {
      for (let i = 0; i < length; i++) {
        let x = click;
        click = 0;
        if (!isModal) {
          x = noise[time + i] ?? 0;
          const whole = Math.floor(wait);
          const [p, q] = [echo[time + i - whole & 255], echo[time + i - whole - 1 & 255]];
          x += repeat * (p + (q - p) * (wait - whole));
          echo[time + i & 255] = x;
        }
        x = body.burst(x) * Math.sqrt(1 - pick);
        if (pick) x += pick * Math.exp(-(time + i) / release);
        if (!isModal) {
          dcOut = dcOut * (1 - 10 / rate) + x - dcIn;
          dcIn = x;
          x = dcOut;
        }
        input[i] = x;
      }
    };
    return function play2(_, [out], params, frame) {
      const between = (x) => Math.min(1, Math.max(0, x || 0));
      const [structure, brightness, damping, position] = [
        params.structure,
        params.brightness,
        params.damping,
        params.position
      ].map((x) => 0.9995 * between(x));
      const step = (between(params.level) - level) / out.length;
      out.fill(0);
      if (isOver) return;
      let i = time < 0 ? Math.max(0, Math.ceil(start - frame)) : 0;
      let peak = 0;
      while (i < out.length) {
        const length = Math.min(BLOCK, out.length - i);
        const at = (values) => values[values.length > 1 ? i : 0];
        const hz = at(params.frequency) * 2 ** ((at(params.detune) + at(params.glide)) / 1200);
        const f = Math.min(0.45, Math.max(8 / rate, hz / rate || 0));
        if (time < 0) {
          strike(f, brightness, position);
          time = 0;
        }
        excite(length);
        output.fill(0);
        const settings = { structure, brightness, damping, position };
        body.ring(input, output, length, f, settings, Math.exp(-time / SAG), time < rate / 10);
        for (let j = 0; j < length; j++) {
          level += step;
          const y = level * limit(output[j]);
          peak = Math.max(peak, Math.abs(y));
          out[i + j] = y;
        }
        time += length;
        i += length;
      }
      quiet = time < 0 || peak > 4e-5 ? 0 : quiet + out.length;
      if (quiet > 0.1 * rate) {
        isOver = true;
        this?.port?.postMessage("over");
      }
    };
  }
  var resonator = defineWorklet(
    "resonator",
    {
      frequency: [440, -1e5, 1e5, "each"],
      detune: [0, -1e5, 1e5, "each"],
      glide: [0, -1e5, 1e5, "each"],
      structure: [0.5, 0, 1],
      brightness: [0.5, 0, 1],
      damping: [0.5, 0, 1],
      position: [0.3, 0, 1],
      level: [1, 0, 1]
    },
    { createFilter, createModes, createString, tuneStrings, tightenString, createBody, createLeveler, createResonator },
    `createResonator(sampleRate, options.start * sampleRate, options.model, { createFilter, createModes, createString, tuneStrings, tightenString, createBody, createLeveler })`
  );

  // src/synths/resonators.ts
  var CONTROLS = ["structure", "brightness", "damping", "position"];
  var RINGING = { modal: 16, string: 16, sympathetic: 4 };
  var LONGEST = 30;
  var FADE = 0.01;
  function installResonators(rt, glide) {
    const ringing = /* @__PURE__ */ new Map();
    const triggerOf = (model) => async (time, value, onended) => {
      const context = audioController()?.audioContext;
      if (!context) return;
      await resonator.prepare(context);
      if (context.currentTime > time) return;
      const v = value;
      const { getADSRValues, getFrequencyFromValue, getParamADSR, getPitchEnvelope, getVibratoOscillator } = helpers();
      const [attack, decay, sustain, release] = getADSRValues(
        [v.attack, v.decay, v.sustain, v.release],
        "linear",
        [1e-3, 1e-3, 1, 0.01]
      );
      const isHeld = v.clip !== void 0 || v.release !== void 0;
      const held = time + (isHeld ? v.duration : LONGEST);
      const hz = getFrequencyFromValue(v);
      const source = resonator.create(context, {
        numberOfInputs: 0,
        outputChannelCount: [1],
        processorOptions: { start: time, model },
        parameterData: {
          frequency: hz,
          ...Object.fromEntries(CONTROLS.map((name) => [name, Number(v[name] ?? 0.5)])),
          position: Number(v.position ?? POSITION[model]),
          structure: Number(v.structure ?? STRUCTURE[model])
        }
      });
      const param = (name) => source.parameters.get(name);
      const level = new GainNode(context, { gain: 0 });
      source.connect(level);
      getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, "linear");
      getPitchEnvelope(param("detune"), v, time, held);
      const vibrato = getVibratoOscillator(param("detune"), v, time);
      glide(param("glide"), v, hz, time, v.duration);
      const orbit = `${model}:${v.orbit}`;
      const others = ringing.get(orbit) ?? [];
      const voice = { time, level: param("level") };
      others.push(voice);
      ringing.set(orbit, others);
      if (others.length > RINGING[model]) others.shift().level.setTargetAtTime(0, time, FADE);
      const timer = helpers().webAudioTimeout(
        context,
        () => {
          source.port.postMessage(0);
          source.port.onmessage = null;
          source.disconnect();
          level.disconnect();
          vibrato?.stop();
          if (others.includes(voice)) others.splice(others.indexOf(voice), 1);
          onended?.();
        },
        time,
        held + release + 0.01
      );
      source.port.onmessage = () => timer.stop();
      return {
        node: level,
        nodes: {
          source: [source],
          ...Object.fromEntries(
            CONTROLS.map((name) => [partName(name), [partOf("gain", param(name))]])
          ),
          ...vibrato?.nodes
        },
        stop: (at) => timer.stop(at)
      };
    };
    const models = Object.keys(STRUCTURE);
    CONTROLS.forEach((name) => globalThis.registerControl(name));
    models.forEach((model) => registerSound(model, triggerOf(model), { type: "synth", prebake: true }));
    rt.onCleanup(() => {
      CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name));
      models.forEach((model) => globalThis.soundMap?.setKey(model, void 0));
    });
  }

  // src/synths/index.ts
  function installSynths(rt) {
    if (!globalThis.registerSound || !globalThis.registerControl) return;
    const glide = createGlide();
    globalThis.registerControl("glide");
    installOscillators(rt, glide);
    installResonators(rt, glide);
    addToReference(rt, SYNTH_DOCS);
    preload(rt, "synths", [dco, complex, resonator]);
  }

  // src/entries/synths.ts
  installFeature("synths", installSynths);
})();
/*!
 * The resonators are ported to TypeScript from Rings: https://github.com/pichenettes/eurorack/tree/master/rings
 *
 * Copyright 2015 Emilie Gillet (emilie.o.gillet@gmail.com)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
 * Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 * WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
// mini-on
