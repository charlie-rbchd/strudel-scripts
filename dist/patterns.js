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

  // src/patterns/reference.ts
  var PATTERN_DOCS = {
    strum: {
      text: "Plays the notes of a chord one after the other, as a hand does on a guitar or a harp.",
      args: { seconds: ["between the first note and the last. Below 0, it starts with the last one."] },
      example: 'note("<[a2,e3,a3,c4,e4] [f2,c3,f3,a3,c4,f4]>").struct("x ~ x x").strum("[.06 -.06]*2").s("string").clip(1)'
    },
    mutate: {
      text: "Repeats the first cycle of a pattern, and replaces some of its steps by those of later cycles.",
      args: { amount: ["how far the loop has changed: 0 is the first one, and at 1 every step has been replaced once"] },
      example: 'n(irand(8).segment(8)).mutate(time.slow(8)).scale("C:minor").s("triangle")'
    },
    branch: {
      text: "Plays a cycle of a melody, and then variations of it, each made from the one before. It comes before `scale`.",
      args: {
        count: ["how many variations, up to 16"],
        path: ["which changes they go through: with 3 variations, from 0 to 7", 0]
      },
      example: 'n("0 2 4 1 5 3 2 7").branch(3, "<0 5 6>/4").scale("C:minor").s("triangle")'
    },
    lengths: {
      text: "Gives each note a length of its own, and the next one starts when it ends.",
      args: { cycles: ["how long the notes are, in cycles, one after the other"] },
      example: 'n("0 4 2 7 5").lengths("<.25 .5 .125 .75>").scale("C:minor").s("triangle")'
    },
    open: {
      text: "Sets how many notes of its scale a melody has. The most important ones come first: the root, the fifth, the third and the seventh. It comes right after `scale`.",
      args: { count: ["from 1, only the root, to 7, the whole scale"] },
      example: 'n("0 2 4 5 7 5 4 2").scale("C:minor").open("<1 3 5 7>").s("triangle")'
    },
    tie: {
      text: "Joins equal notes that follow each other into one long note, up to 4 cycles.",
      example: 'chord("<C Am F Fm>").voicing().tie().s("sawtooth").lpf(800).attack(.1).release(.3)'
    },
    trail: {
      text: "Plays each note together with those that came just before it, so that a melody makes its own chords.",
      args: {
        count: ["how many notes, with the newest, up to 8"],
        change: ["a function of the pattern and its number, where 0 is the newest (optional)", void 0, "function"]
      },
      example: 'n(irand(10).segment(4)).scale("D:dorian").trail(3).s("sawtooth").lpf(700).attack(.2).release(.5)'
    },
    lorenz: {
      text: "Signals from 0 to 1, between an LFO and randomness. They circle on one side for a while, and flip to the other when you don't expect it. The three belong together.",
      syntax: "lorenz.x\nlorenz.y\nlorenz.z",
      example: 'note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).pan(lorenz.y.slow(2))'
    },
    rossler: {
      text: "Signals from 0 to 1, between an LFO and randomness. They go around evenly, but for `rossler.z`, which stays close to 0 until it suddenly jumps up. The three belong together.",
      syntax: "rossler.x\nrossler.y\nrossler.z",
      example: 'note("c3 eb3 g3 bb3").fast(4).s("triangle").gain(rossler.z.slow(2).range(.4, 1))'
    },
    trigBy: {
      text: "Plays the next note of a pattern each time that another track makes a hit, or that you do on the microphone with `'liveinput'`. For a track, it needs the mixer.",
      args: {
        track: ["the name of the track", void 0, "string"],
        grid: ["in cycles, for the note to wait for the next place on it, such as 1/8. At 0, it plays at once.", 0],
        threshold: ["how loud a hit has to be, in dB", -40]
      },
      example: `drums: s("white*8").decay(.05).sustain(0).gain("1 0 0 .8 0 0 1 0")
keys: n("0 2 4 7 5 4").scale("C:minor").trigBy('drums').s("triangle").decay(.3).sustain(0)`
    },
    levelOf: {
      text: "Follows how loud another track is, or your voice with `'liveinput'`, to move any control. For a track, it needs the mixer.",
      args: {
        track: ["the name of the track, or its number", void 0, "string | number"],
        min: ["the value at -50 dB", 0, "number"],
        max: ["the value at -10 dB", 1, "number"],
        curve: ["'lin' or 'log'", "'lin'", "string"]
      },
      example: `drums: s("white*8").decay(.05).sustain(0).gain("1 .3 .6 .3")
pad: note("<c3 ab2>").s("sawtooth").lpf(levelOf('drums', 200, 4000, 'log'))`
    },
    played: {
      text: "The notes that you play yourself on the letters of your keyboard, as on a piano, for as long as you hold them. Alt+J turns that on and off, which needs the mixer, and Z and X change the octave.",
      example: 'lead: played().s("sawtooth").lpf(1200).release(.2)'
    },
    pitchOf: {
      text: "The note that you sing into the live input, or without a scale the exact pitch.",
      args: {
        sound: ["only 'liveinput'", void 0, "string"],
        scale: ['such as "C:minor" (optional)', void 0, "string | Pattern"]
      },
      example: `s("supersaw*8").note(pitchOf('liveinput', "C:minor"))`
    }
  };

  // src/patterns/branch.ts
  var MOST = 16;
  var modulo = (x, by) => (x % by + by) % by;
  var stepOf = (value) => {
    if (typeof value === "number") return value;
    const { n, s } = value ?? {};
    return typeof n === "number" && s === void 0 ? n : void 0;
  };
  var move = (melody, to) => melody.withValue((value) => {
    const step = stepOf(value);
    if (step === void 0) return value;
    return typeof value === "number" ? to(step) : { ...value, n: to(step) };
  });
  var higher = (melody) => move(melody, (step) => step + 2);
  var fromMiddle = (melody, notes) => {
    const starts = notes.map(({ whole }) => whole.begin).sort((a, b) => a.valueOf() - b.valueOf());
    const times = starts.filter((time, i) => i === 0 || time.valueOf() > starts[i - 1].valueOf());
    const middle = times[Math.floor(times.length / 2)];
    return middle ? melody.early(middle) : melody;
  };
  var backwards = (melody) => melody.rev();
  var upsideDown = (melody, notes) => {
    const steps = notes.map(({ value }) => stepOf(value)).filter((step) => step !== void 0);
    const both = Math.min(...steps) + Math.max(...steps);
    return move(melody, (step) => both - step);
  };
  var CHANGES = [
    [higher, fromMiddle],
    [backwards, upsideDown]
  ];
  function installBranch(rt) {
    Pattern.prototype.branch = function(count, path = 0) {
      const [counts, paths] = [reify(count), reify(path)];
      const numberAt = (pat, cycle, controls) => Math.round(Number(pat.queryArc(cycle, cycle, controls)[0]?.value) || 0);
      const repeat = (cycle) => new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const by = Math.floor(span.begin.valueOf()) - cycle;
          return this.query(state.setSpan(span.withTime((t) => t.sub(by)))).map(
            (hap) => hap.withSpan((s) => s.withTime((t) => t.add(by)))
          );
        })
      );
      return new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const { controls } = state;
          const start = span.begin.sam();
          const cycle = start.valueOf();
          const branches = Math.min(MOST, Math.max(0, numberAt(counts, start, controls)));
          const place = modulo(cycle, branches + 1);
          const round = (cycle - place) / (branches + 1);
          let choices = modulo(numberAt(paths, start.sub(place), controls), 2 ** branches);
          let melody = repeat(round);
          for (let i = 0; i < place; i++) {
            const notes = melody.queryArc(0, 1, controls).filter((hap) => hap.whole && hap.hasOnset());
            melody = CHANGES[i % CHANGES.length][choices % 2](melody, notes);
            choices = Math.floor(choices / 2);
          }
          return melody.query(state.setSpan(span));
        })
      );
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "branch"));
  }

  // src/patterns/chaos.ts
  var LORENZ = {
    flow: ([x, y, z]) => [10 * (y - x), x * (28 - z) - y, x * y - 8 / 3 * z],
    start: [1, 1, 20],
    period: 0.75
  };
  var ROSSLER = {
    flow: ([x, y, z]) => [-y - z, x + 0.2 * y, 0.2 + z * (x - 5.7)],
    start: [1, 1, 0],
    period: 5.86
  };
  var STEPS = 64;
  var SETTLE = 20;
  var [SHORTEST, LONGEST] = [500, 600];
  function pathOf({ flow, start, period }) {
    const d = period / STEPS;
    const along = (p2, v, by) => p2.map((x, i) => x + v[i] * by);
    const next = (p2) => {
      const a = flow(p2);
      const b = flow(along(p2, a, d / 2));
      const c = flow(along(p2, b, d / 2));
      const e = flow(along(p2, c, d));
      return p2.map((x, i) => x + (a[i] + 2 * b[i] + 2 * c[i] + e[i]) * d / 6);
    };
    let p = start;
    for (let i = 0; i < SETTLE * STEPS; i++) p = next(p);
    const path = [p];
    while (path.length <= LONGEST * STEPS) path.push(p = next(p));
    const ranges = [0, 1, 2].map((i) => {
      const values = path.map((p2) => p2[i]);
      const min = values.reduce((a, b) => Math.min(a, b));
      return { min, size: values.reduce((a, b) => Math.max(a, b)) - min };
    });
    const scaled = path.map((p2) => p2.map((x, i) => (x - ranges[i].min) / ranges[i].size));
    const far = (p2) => Math.hypot(...p2.map((x, i) => x - scaled[0][i]));
    let last = SHORTEST * STEPS;
    for (let i = last; i < scaled.length; i++) if (far(scaled[i]) < far(scaled[last])) last = i;
    return scaled.slice(0, last);
  }
  function signalsOf(attractor) {
    let path;
    const output = (i) => signal((time) => {
      path ??= pathOf(attractor);
      const at = time.valueOf() * STEPS;
      const before = Math.floor(at);
      const point = (n) => path[(n % path.length + path.length) % path.length][i];
      return point(before) + (at - before) * (point(before + 1) - point(before));
    });
    return { x: output(0), y: output(1), z: output(2) };
  }
  function installChaos(rt) {
    globalThis.lorenz = signalsOf(LORENZ);
    globalThis.rossler = signalsOf(ROSSLER);
    rt.onCleanup(() => ["lorenz", "rossler"].forEach((name) => Reflect.deleteProperty(globalThis, name)));
  }

  // src/live-input/meter.ts
  function createMeter(rate, fall = 0.1) {
    const [rising, falling] = [5e-3, fall].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    let energy = 0;
    return function hear(input) {
      for (const x of input) energy += (x * x - energy) * (x * x > energy ? rising : falling);
      return Math.min(1, Math.max(0, (10 * Math.log10(energy + 1e-12) + 50) / 40));
    };
  }

  // src/shared/extensions.ts
  var all = () => globalThis.__extensions ??= /* @__PURE__ */ new Map();
  var extensions = () => [...all().values()];
  function extend(name, extension) {
    all().set(name, extension);
    return () => {
      if (all().get(name) === extension) all().delete(name);
    };
  }

  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  var watched = /* @__PURE__ */ new WeakMap();
  function watchSound(name, by, see) {
    const sound = globalThis.getSound?.(name);
    if (!sound?.onTrigger || watched.get(sound)?.all.has(by)) return;
    const { onTrigger } = sound;
    const all2 = watched.get(sound)?.all ?? /* @__PURE__ */ new Map();
    if (!watched.has(sound)) {
      const done = (value, handle) => {
        if (handle) all2.forEach((see2) => see2(value, handle));
        return handle;
      };
      sound.onTrigger = (time, value, ...rest) => {
        const handle = onTrigger(time, value, ...rest);
        return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle);
      };
      watched.set(sound, { all: all2, undo: () => sound.onTrigger = onTrigger });
    }
    all2.set(by, see);
    return () => {
      all2.delete(by);
      if (all2.size) return;
      watched.get(sound)?.undo();
      watched.delete(sound);
    };
  }
  var repl = () => globalThis.strudelMirror?.repl;
  var scheduler = () => {
    const s = repl()?.scheduler;
    return s?.started ? s : void 0;
  };
  var playing = () => repl()?.scheduler?.pattern;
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

  // src/shared/worklet.ts
  var TAIL = 0.03;
  function defineWorklet(title, params, functions, make) {
    const code = `
${Object.entries(functions).map(([name2, fn]) => `const ${name2} = ${fn}`).join("\n")}
const EACH = new Set(${JSON.stringify(params.filter(({ each }) => each).map(({ name: name2 }) => name2))})
class Effect extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(params.map(({ each, ...param2 }) => ({ ...param2, automationRate: each ? "a-rate" : "k-rate" })))}
  constructor({ processorOptions: options }) {
    super()
    this.run = ${make}
    this.values = {}
    this.waiting = true // until it is connected, which may be a moment after it was made
    this.left = 0
    this.port.onmessage = ({ data }) => {
      if (data && this.run.receive) this.run.receive(data)
      else this.waiting = false
    }
  }
  process([input = []], [output], parameters) {
    if (input.length) {
      this.waiting = false
      this.left = ${TAIL} * sampleRate
    } else this.left -= output[0].length
    for (const name in parameters) this.values[name] = EACH.has(name) ? parameters[name] : parameters[name][0]
    if (this.run(input, output, this.values, currentFrame) === false) return false
    return this.waiting || this.left > 0 // false ends it for good
  }
}
try {
  registerProcessor(NAME, Effect)
} catch (_) {
  // another feature was adding it at the same time
}`;
    const name = title + "-" + [...code].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7).toString(36);
    const create = (context, options = {}) => new AudioWorkletNode(context, name, { ...options, processorOptions: options.processorOptions ?? {} });
    const add = async (context) => {
      try {
        create(context).port.postMessage(0);
      } catch (_) {
        const text = `const NAME = '${name}'` + code;
        const url = URL.createObjectURL(new Blob([`{${text}}`], { type: "text/javascript" }));
        await context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
      }
    };
    const ready = /* @__PURE__ */ new WeakMap();
    const prepare = (context) => {
      if (!ready.has(context)) ready.set(context, add(context));
      return ready.get(context);
    };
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

  // src/patterns/ears.ts
  var THRESHOLD = -40;
  var FALL = 0.04;
  var PATIENCE = 2e3;
  function createHits(rate) {
    const RISE = 3;
    const APART = 0.05 * rate;
    const [up, down, along, back] = [1e-3, 0.02, 0.06, 0.015].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    let [now, before, since] = [-1, 0, Infinity];
    let isOver = true;
    return function hear(input, threshold) {
      const least = 10 ** (threshold / 10);
      let isHit = false;
      if (now < 0) now = before = input.reduce((sum, x) => sum + x * x, 0) / input.length;
      for (const x of input) {
        const energy = x * x;
        now += (energy - now) * (energy > now ? up : down);
        before += (now - before) * (now > before ? along : back);
        since++;
        const isRise = now > least && now > RISE * before;
        if (isRise && isOver && since > APART) {
          isHit = true;
          since = 0;
        }
        isOver = !isRise && (isOver || now < 1.5 * before);
      }
      return isHit;
    };
  }
  function createEar(meter, hits, rate, fall) {
    const hear = meter(rate, fall);
    const isHit = hits(rate);
    let blocks = 0;
    let last = 0;
    return function listen([input], _output, { threshold }, frame) {
      const level = input ? hear(input) : 0;
      if (input && isHit(input, threshold)) this.port.postMessage({ hit: frame / rate });
      if (blocks++ % 4 || level === last) return;
      this.port.postMessage(last = level);
    };
  }
  var ear = defineWorklet(
    "ear",
    [{ name: "threshold", defaultValue: THRESHOLD, minValue: -100, maxValue: 0 }],
    { createMeter, createHits, createEar },
    `createEar(createMeter, createHits, sampleRate, ${FALL})`
  );
  function createEars(rt) {
    const followed = globalThis.__ears ??= /* @__PURE__ */ new Map();
    const isReady = preload(rt, "patterns", [ear]);
    const hitFns = [];
    const add = (output) => {
      const { context } = output;
      const node = ear.create(context, { channelCount: 1, channelCountMode: "explicit" });
      const awake = new ConstantSourceNode(context, { offset: 0 });
      awake.connect(node);
      awake.start();
      output.connect(node);
      return { node, awake, level: 0 };
    };
    const hear = (key, one) => {
      one.node.port.onmessage = ({ data }) => {
        if (typeof data === "number") one.level = data;
        else hitFns.forEach((fn) => fn(key, data.hit));
      };
    };
    const remove = (output, { node, awake }) => {
      node.port.onmessage = null;
      awake.stop();
      awake.disconnect();
      try {
        output.disconnect(node);
      } catch (_) {
      }
    };
    const forget = (key) => {
      followed.get(key)?.ears.forEach((one, output) => remove(output, one));
      followed.delete(key);
    };
    followed.forEach(({ ears }, key) => ears.forEach((one) => hear(key, one)));
    const other = (name) => extensions().find((x) => x.source?.(name) !== void 0)?.source(name);
    const warn = (one) => {
      const { name } = one;
      if (one.warned || performance.now() < one.since + PATIENCE) return;
      const { mixer } = globalThis;
      if (mixer?.tracks.includes(name) || other(name) !== void 0) return;
      one.warned = true;
      console.warn(
        mixer ? `${one.by}: there is no track called ${name}` : `${one.by}: tracks have no names without the mixer`
      );
    };
    let wanted = /* @__PURE__ */ new Set();
    let playing2 = playing();
    const timer = setInterval(() => {
      if (playing2 !== (playing2 = playing())) {
        ;
        [...followed.keys()].filter((key) => !wanted.has(key)).forEach(forget);
        wanted = /* @__PURE__ */ new Set();
      }
      followed.forEach((one, key) => {
        const { name } = one;
        warn(one);
        const orbits = extensions().find((x) => x.orbitsOf)?.orbitsOf(name).orbits ?? [];
        const nodes = audioController()?.nodes ?? {};
        const outputs = new Set([other(name) ?? [], orbits.flatMap((orbit) => nodes[orbit]?.output ?? [])].flat());
        one.ears.forEach((ear2, output) => {
          if (outputs.has(output)) return;
          remove(output, ear2);
          one.ears.delete(output);
        });
        outputs.forEach((output) => {
          if (one.ears.has(output) || !isReady(output.context)) return;
          const made = add(output);
          hear(key, made);
          one.ears.set(output, made);
        });
        const threshold = one.threshold?.();
        if (threshold !== void 0) one.ears.forEach(({ node }) => node.parameters.get("threshold").value = threshold);
      });
    }, 50);
    rt.onCleanup(() => {
      clearInterval(timer);
      if (rt.reinstalling) return;
      [...followed.keys()].forEach(forget);
      Reflect.deleteProperty(globalThis, "__ears");
    });
    return {
      follow(name, by, key = name, threshold) {
        wanted.add(key);
        if (!followed.has(key)) followed.set(key, { name, by, threshold, since: performance.now(), ears: /* @__PURE__ */ new Map() });
      },
      level: (name) => Math.max(0, ...[...followed.get(name)?.ears.values() ?? []].map(({ level }) => level)),
      onHit: (fn) => void hitFns.push(fn)
      // `time` is that of the audio
    };
  }

  // src/patterns/steps.ts
  var LOOK_AHEAD = 32;
  var SMALL = 1e-6;
  var startOf = (hap) => hap.whole.begin.valueOf();
  function stepAfter(pattern, last, controls) {
    const from = Math.max(0, Math.floor(last));
    for (let cycle = from; cycle < from + LOOK_AHEAD; cycle++) {
      const notes = pattern.queryArc(cycle, cycle + 1, controls).filter((hap) => hap.whole && hap.hasOnset() && startOf(hap) > last + SMALL);
      if (!notes.length) continue;
      const first = Math.min(...notes.map(startOf));
      return { at: first, notes: notes.filter((hap) => startOf(hap) < first + SMALL) };
    }
  }

  // src/patterns/lengths.ts
  var SHORTEST2 = 1 / 64;
  var KEEPS = 64;
  function nextIn(pattern, last, time, controls) {
    const now = pattern.queryArc(time, time, controls);
    return now.some((hap) => !hap.whole) ? { at: last, notes: now } : stepAfter(pattern, last, controls);
  }
  function installLengths(rt) {
    Pattern.prototype.lengths = function(cycles) {
      const lengths = reify(cycles);
      const start = () => ({ steps: [], since: 0, note: -Infinity, length: -Infinity });
      let played = start();
      return new Pattern(({ span, controls }) => {
        const [from, to] = [span.begin.valueOf(), span.end.valueOf()];
        const line = from < played.since ? start() : { ...played, steps: [...played.steps] };
        const { steps } = line;
        const zero = span.begin.sub(span.begin);
        let begin = steps.at(-1)?.end ?? zero;
        while (begin.valueOf() <= to) {
          const step = nextIn(this, line.note, begin, controls);
          const length = nextIn(lengths, line.length, begin, controls);
          if (!step || !length) break;
          const end = zero.add(begin.valueOf() + Math.max(SHORTEST2, Number(length.notes[0].value) || 0));
          steps.push({ begin, end, notes: step.notes });
          Object.assign(line, { note: step.at, length: length.at });
          begin = end;
        }
        if (controls?.cyclist) {
          const first = steps.findIndex(({ end }) => end.valueOf() > to - KEEPS);
          if (first > 0) line.since = steps.splice(0, first).at(-1).end.valueOf();
          played = line;
        }
        return steps.filter(({ begin: begin2, end }) => end.valueOf() > from && (begin2.valueOf() < to || begin2.valueOf() === from)).flatMap(({ begin: begin2, end, notes }) => {
          const between = (first, last) => {
            const times = [first, last];
            return span.withTime(() => times.shift());
          };
          const whole = between(begin2, end);
          const part = between(begin2.valueOf() > from ? begin2 : span.begin, end.valueOf() < to ? end : span.end);
          return notes.map(
            (hap) => Object.assign(
              hap.withValue((value) => value),
              { whole, part }
            )
          );
        });
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "lengths"));
  }

  // src/patterns/letters.ts
  var KEYS = "KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon".split(" ");
  var [LOWEST, HIGHEST] = [0, 8];
  function installLetters(rt, player) {
    let isOn = false;
    let octave = 4;
    const turn = (on) => {
      isOn = on;
      if (!on) player.releaseAll();
    };
    const onKeyDown = (e) => {
      if (!isOn || e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      const step = KEYS.indexOf(e.code);
      if (step >= 0) player.press(e.code, (octave + 1) * 12 + step);
      if (e.code === "KeyZ") octave = Math.max(LOWEST, octave - 1);
      if (e.code === "KeyX") octave = Math.min(HIGHEST, octave + 1);
    };
    rt.listen("keydown", onKeyDown, true);
    rt.listen("keyup", (e) => player.release(e.code), true);
    rt.listen("blur", () => player.releaseAll());
    rt.onCleanup(
      extend("letters", {
        status: () => isOn ? [{ text: `keys c${octave}`, stop: () => turn(false) }] : [],
        keys: { KeyJ: { label: "J", doc: "jam: play played() with the letters", run: () => turn(!isOn) } }
      })
    );
  }

  // src/shared/follow.ts
  var wordOf = (word) => typeof word === "string" ? word : String(word.queryArc(0, 0)[0]?.value ?? "");
  var following = (pat, key, read) => extensions().find((x) => x.follow)?.follow(pat, "heard:" + key, read) ?? pat;

  // src/shared/range.ts
  var valIn = ({ min, max, curve }, p) => curve === "log" ? min * Math.pow(max / min, p) : min + p * (max - min);

  // src/patterns/level-of.ts
  function installLevelOf(rt, ears) {
    const other = (name) => extensions().find((x) => x.level)?.level(name);
    globalThis.levelOf = (track, min = 0, max = 1, shape = "lin") => {
      const name = wordOf(track);
      if (other(name) === void 0) ears.follow(name, "levelOf");
      let curve = wordOf(shape) === "log" ? "log" : "lin";
      if (curve === "log" && (min <= 0 || max <= 0)) {
        console.warn("levelOf: log curve needs min > 0 and max > 0, using linear");
        curve = "lin";
      }
      const read = () => valIn({ min, max, curve }, other(name) ?? ears.level(name));
      return following(signal(read), ["level", name, min, max, curve].join(":"), read);
    };
    rt.onCleanup(() => {
      if (!rt.reinstalling) Reflect.deleteProperty(globalThis, "levelOf");
    });
  }

  // src/patterns/mutate.ts
  var number = (value) => Number(value) || 0;
  var LOOKS = 16;
  var pointOf = (step, round) => {
    let h = Math.imul(Math.round(step * 1e4) + 1, 2654435761) ^ Math.imul(round + 1, 2246822507);
    h = Math.imul(h ^ h >>> 15, 739982445);
    h = Math.imul(h ^ h >>> 12, 695872825);
    return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
  };
  var sourceOf = (step, amount) => {
    const round = Math.floor(amount);
    return round + (amount - round > pointOf(step, round) ? 1 : 0);
  };
  function installMutate(rt) {
    Pattern.prototype.mutate = function(amount) {
      const amounts = reify(amount);
      return new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const { begin, end } = span;
          const cycle = Math.floor(begin.valueOf());
          const amountAt = (time) => Math.max(0, number(amounts.queryArc(time, time, state.controls)[0]?.value));
          const sources = /* @__PURE__ */ new Set();
          const look = (time) => {
            const round = Math.floor(amountAt(time));
            sources.add(round).add(round + 1);
          };
          for (let time = begin; time.valueOf() < end.valueOf(); time = time.add(1 / LOOKS)) look(time);
          look(end);
          return [...sources].flatMap((source) => {
            const by = cycle - source;
            return this.query(state.setSpan(span.withTime((t) => t.sub(by)))).map((hap) => hap.withSpan((s) => s.withTime((t) => t.add(by)))).filter((hap) => {
              const onset = (hap.whole ?? hap.part).begin;
              const from = Math.floor(onset.valueOf());
              return sourceOf(onset.valueOf() - from, amountAt(onset)) === from - by;
            });
          });
        })
      );
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "mutate"));
  }

  // src/patterns/open.ts
  var LETTERS = "CDEFGAB";
  var ORDER = [1, 5, 3, 7, 2, 4, 6];
  var PERFECT = { 4: 5, 5: 7 };
  var parse = (name) => {
    const [, pitch, octave] = /^(.+?)(-?\d+)$/.exec(name);
    return { pitch, octave: +octave, midi: noteToMidi(name) };
  };
  function byImportance(names) {
    const notes = names.map(parse);
    const degreeOf = ({ pitch }) => (LETTERS.indexOf(pitch[0]) - LETTERS.indexOf(notes[0].pitch[0]) + 7) % 7 + 1;
    const ranks = /* @__PURE__ */ new Map();
    for (const degree of ORDER) {
      const same = notes.filter((note) => degreeOf(note) === degree);
      const main = same.find((note) => note.midi - notes[0].midi === PERFECT[degree]) ?? same[0];
      for (const note of same) ranks.set(note, ORDER.indexOf(degree) + (note === main ? 0 : ORDER.length));
    }
    return notes.sort((a, b) => ranks.get(a) - ranks.get(b));
  }
  function nearest(midi, notes) {
    let best = { name: "", distance: Infinity, midi: 0 };
    for (const note of notes) {
      const below = Math.floor((midi - note.midi) / 12);
      for (const by of [below, below + 1]) {
        const at = note.midi + 12 * by;
        const distance = Math.abs(at - midi);
        if (distance < best.distance || distance === best.distance && at > best.midi)
          best = { name: note.pitch + (note.octave + by), distance, midi: at };
      }
    }
    return best.name;
  }
  var MOST2 = 24;
  var nameOf = (value) => value?.note ?? value;
  function installOpen(rt) {
    const scales = /* @__PURE__ */ new Map();
    const notesOf = (scale) => {
      if (!scales.has(scale)) {
        const step = (i) => reify(i).scale(scale.replaceAll(" ", ":")).queryArc(0, 1)[0]?.value;
        const names = [step(0)];
        const isInOctave = (name) => noteToMidi(name) < noteToMidi(names[0]) + 12;
        for (let i = 1; i < MOST2 && isInOctave(step(i)); i++) names.push(step(i));
        scales.set(scale, byImportance(names));
      }
      return scales.get(scale);
    };
    Pattern.prototype.open = function(count) {
      const counts = reify(count);
      return new Pattern(
        (state) => this.query(state).map((hap) => {
          const scale = hap.context?.scale;
          if (typeof scale !== "string") throw new Error('open needs a scale before it, as in .scale("C:minor").open(3)');
          const onset = (hap.whole ?? hap.part).begin;
          const value = counts.queryArc(onset, onset, state.controls)[0]?.value;
          const amount = Math.max(1, Number(value));
          const notes = notesOf(scale);
          const name = nameOf(hap.value);
          const midi = typeof name === "number" ? name : noteToMidi(name);
          if (!(amount < notes.length) || !Number.isFinite(midi)) return hap;
          const whole = Math.floor(amount);
          const step = onset.valueOf() - Math.floor(onset.valueOf());
          const size = whole + (amount - whole > pointOf(step, whole) ? 1 : 0);
          const note = nearest(midi, notes.slice(0, size));
          return hap.withValue((v) => typeof v === "object" ? { ...v, note } : note);
        })
      );
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "open"));
  }

  // src/patterns/pitch-of.ts
  function installPitchOf(rt) {
    globalThis.pitchOf = (sound, scale) => {
      if (wordOf(sound) !== "liveinput")
        throw new Error(`pitchOf only follows 'liveinput', as the code knows the notes of a track`);
      const pitch = extensions().find((x) => x.pitch)?.pitch;
      if (!pitch) throw new Error("pitchOf needs live-input.js");
      return pitch(scale);
    };
    rt.onCleanup(() => {
      if (!rt.reinstalling) Reflect.deleteProperty(globalThis, "pitchOf");
    });
  }

  // src/shared/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

  // src/patterns/player.ts
  var LONGEST2 = 16;
  var RELEASE = 0.01;
  var SMALL2 = 1e-6;
  function installPlayer(rt) {
    let notes = [];
    let count = 0;
    const held = /* @__PURE__ */ new Map();
    const end = ({ start }, [handle, release2]) => {
      const { node } = handle;
      const at = Math.max(node.context.currentTime, start + 5e-3);
      if (node instanceof GainNode) {
        if (node.gain.cancelAndHoldAtTime) node.gain.cancelAndHoldAtTime(at);
        else node.gain.cancelScheduledValues(at).setValueAtTime(node.gain.value, at);
        node.gain.setTargetAtTime(0, at, release2 / 5);
      }
      handle.stop(at + release2 + 0.01);
    };
    const unwatch = /* @__PURE__ */ new Map();
    const watch = (v) => {
      const name = [v.bank, v.s ?? "triangle"].filter(Boolean).join("_");
      if (unwatch.has(name)) return;
      const undo = watchSound(name, "played", (value, handle) => {
        if (!isControls(value)) return;
        const note = notes.find(({ id }) => id === value.playedid);
        if (!note) return;
        const sound = [handle, Math.max(RELEASE, Number(value.release) || 0)];
        note.sounds.push(sound);
        if (note.isReleased) end(note, sound);
      });
      if (undo) unwatch.set(name, undo);
    };
    const press = (key, note, velocity) => {
      release(key);
      const s = scheduler();
      if (!s) return;
      const cycle = soonest(s);
      const at = Math.ceil(cycle / SMALL2 + 0.5) * SMALL2;
      const id = ++count;
      const one = {
        id,
        at,
        start: heardAt(s, at),
        cycles: LONGEST2 * s.cps,
        value: { note, ...velocity === void 0 ? {} : { velocity }, playedid: id },
        isReleased: false,
        sounds: []
      };
      notes = [...notes.filter((other) => one.start - other.start < LONGEST2 && other.at <= at), one];
      held.set(key, one);
      playMissed(s, cycle, (hap) => {
        if (!isControls(hap.value) || hap.value.playedid !== id) return false;
        watch(hap.value);
        return true;
      });
    };
    const release = (key) => {
      const note = held.get(key);
      if (!note) return;
      held.delete(key);
      note.isReleased = true;
      note.sounds.forEach((sound) => end(note, sound));
    };
    globalThis.played = () => new Pattern(
      ({ span }) => notes.filter(({ at }) => at >= span.begin.valueOf() && at < span.end.valueOf()).flatMap(
        ({ at, cycles, value }) => reify(value).queryArc(0, 1).map((hap) => {
          const moved = hap.withSpan(
            (whole) => whole.withTime((time) => time === whole.begin ? time.add(at) : time.add(at + cycles - 1))
          );
          return Object.assign(moved, { part: moved.whole });
        })
      )
    );
    const releaseAll = () => [...held.keys()].forEach(release);
    rt.onCleanup(() => {
      releaseAll();
      unwatch.forEach((undo) => undo?.());
      Reflect.deleteProperty(globalThis, "played");
    });
    return { press, release, releaseAll };
  }

  // src/patterns/random-lfo.ts
  var SHAPES = ["steps", "drift"];
  var CONTROLS = ["lpshape", "hpshape", "bpshape", "tremoloshape", "tremshape", "warpshape", "wtshape"];
  function createRandomLfo(rate, shape) {
    const SOON2 = 5e-3;
    const SMOOTH = 1 - Math.exp(-1 / (1e-3 * rate));
    let phase;
    let value;
    const valueOf = (step) => {
      let h = Math.imul(step + 1, 2654435761);
      h = Math.imul(h ^ h >>> 15, 739982445);
      h = Math.imul(h ^ h >>> 12, 695872825);
      return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
    };
    const glide = (phase2) => {
      const step = Math.floor(phase2);
      const x = phase2 - step;
      return valueOf(step) + (valueOf(step + 1) - valueOf(step)) * x * x * (3 - 2 * x);
    };
    const at = (values, i) => values[values.length > 1 ? i : 0];
    return (_, output, p, frame) => {
      const now = frame / rate;
      if (now >= p.end) return false;
      if (now <= p.begin) return;
      phase ??= p.time * at(p.frequency, 0) + p.phaseoffset + SOON2;
      for (let i = 0; i < output[0].length; i++) {
        if (shape === "drift") value = glide(phase);
        else {
          const step = valueOf(Math.floor(phase));
          value = value === void 0 ? step : value + (step - value) * SMOOTH;
        }
        const y = ((value + at(p.dcoffset, i)) * at(p.depth, i)) ** p.curve;
        for (const channel of output) channel[i] = Math.min(p.max, Math.max(p.min, y));
        phase += at(p.frequency, i) / rate;
      }
    };
  }
  var LATER = 1e9;
  var param = (name, defaultValue, each = false) => ({
    name,
    defaultValue,
    minValue: -LATER,
    maxValue: LATER,
    each
  });
  var randomLfo = defineWorklet(
    "random-lfo",
    [
      param("begin", LATER),
      param("end", LATER),
      param("time", 0),
      param("phaseoffset", 0),
      param("curve", 1),
      param("min", -LATER),
      param("max", LATER),
      param("frequency", 1, true),
      param("depth", 1, true),
      param("dcoffset", 0, true),
      // Strudel sets these on every LFO
      param("shape", 0),
      param("skew", 0)
    ],
    { createRandomLfo },
    `createRandomLfo(sampleRate, options.shape)`
  );
  function installRandomLfo(rt) {
    const isReady = preload(rt, "patterns", [randomLfo]);
    const make = (shape) => ({
      toString() {
        const context = audioController()?.audioContext;
        if (context && isReady(context)) {
          const Original = globalThis.AudioWorkletNode;
          const Once = new Proxy(Original, {
            construct(_, args) {
              restore();
              return args[1] === "lfo-processor" ? randomLfo.create(args[0], { ...args[2], processorOptions: { shape } }) : new Original(...args);
            }
          });
          const restore = () => {
            if (globalThis.AudioWorkletNode === Once) globalThis.AudioWorkletNode = Original;
          };
          globalThis.AudioWorkletNode = Once;
          queueMicrotask(restore);
        }
        return "square";
      }
    });
    const shapes = new Map(SHAPES.map((name) => [name, make(name)]));
    const withShapes = (value) => reify(value).withValue((name) => shapes.get(name) ?? name);
    const controls = Pattern.prototype;
    for (const name of CONTROLS) {
      const original = controls[name];
      if (!original) continue;
      const control = function(value) {
        return original.call(this, value === void 0 ? value : withShapes(value));
      };
      controls[name] = control;
      rt.onCleanup(() => {
        if (controls[name] === control) controls[name] = original;
      });
    }
    const { modulate } = Pattern.prototype;
    if (!modulate) return;
    const withRandom = function(type, config, id) {
      const entries = Object.entries(config ?? {}).map(
        ([key, value]) => type === "lfo" && ["shape", "sh"].includes(key.toLowerCase()) ? [key, withShapes(value)] : [key, value]
      );
      return modulate.call(this, type, Object.fromEntries(entries), id);
    };
    Pattern.prototype.modulate = withRandom;
    rt.onCleanup(() => {
      if (Pattern.prototype.modulate === withRandom) Pattern.prototype.modulate = modulate;
    });
  }

  // src/patterns/strum.ts
  var number2 = (value) => Number(value) || 0;
  function installStrum(rt) {
    Pattern.prototype.strum = function(seconds) {
      const strokes = reify(seconds);
      return new Pattern((state) => {
        const { begin, end } = state.span;
        const cps = number2(state.controls?._cps) || 1;
        const time = (cycles) => begin.sub(begin).add(Math.round(cycles * 1e6)).div(1e6);
        const later = (value) => Math.min(1, Math.abs(number2(value)) * cps);
        const recent = strokes.queryArc(begin.sub(1), end, state.controls).map((stroke) => later(stroke.value));
        const early = begin.sub(time(Math.max(0, ...recent)));
        const haps = this.query(state.withSpan((span) => span.withTime((t) => t === begin ? early : t)));
        const chords = /* @__PURE__ */ new Map();
        for (const hap of haps) {
          const key = [hap.whole?.begin, hap.whole?.end, hap.part.begin, hap.part.end].map((t) => t?.valueOf()).join();
          chords.set(key, [...chords.get(key) ?? [], hap]);
        }
        const within = (t) => t.valueOf() < begin.valueOf() ? begin : t.valueOf() > end.valueOf() ? end : t;
        return [...chords.values()].flatMap((chord) => {
          const at = chord[0].whole?.begin;
          const stroke = at && strokes.queryArc(at, at, state.controls)[0]?.value;
          return chord.flatMap((hap, i) => {
            const place = chord.length > 1 ? i / (chord.length - 1) : 0;
            const by = time(later(stroke) * (number2(stroke) < 0 ? 1 - place : place));
            const moved = hap.withSpan((span) => span.withTime((t) => t.add(by)));
            moved.part = moved.part.withTime(within);
            return moved.part.begin.valueOf() < moved.part.end.valueOf() ? [moved] : [];
          });
        });
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "strum"));
  }

  // src/patterns/tie.ts
  var PHRASE = 4;
  var SMALL3 = 1e-6;
  var keyOf = (value) => {
    if (typeof value !== "object" || value === null) return String(value);
    const { s, n, note, freq } = value;
    return JSON.stringify([s, n, note, freq]);
  };
  var isSame = (a, b) => Math.abs(a.valueOf() - b.valueOf()) < SMALL3;
  var isBefore = (a, b) => a.valueOf() < b.valueOf() - SMALL3;
  var startsPhrase = (time) => Math.abs(time.valueOf() / PHRASE - Math.round(time.valueOf() / PHRASE)) < SMALL3;
  var toNote = (hap) => ({ key: keyOf(hap.value), hap, ...pick(hap.whole) });
  var pick = ({ begin, end }) => ({ begin, end });
  function partOf({ hap, begin, end }, span) {
    const between = (from, to) => {
      const times = [from, to];
      return span.withTime(() => times.shift());
    };
    const part = hap.withValue((value) => value);
    part.whole = between(begin, end);
    part.part = between(
      begin.valueOf() > span.begin.valueOf() ? begin : span.begin,
      end.valueOf() < span.end.valueOf() ? end : span.end
    );
    return part;
  }
  var partsIn = (notes, span) => {
    const [from, to] = [span.begin.valueOf(), span.end.valueOf()];
    return notes.filter(({ begin, end }) => end.valueOf() > from && (begin.valueOf() < to || begin.valueOf() === from)).map((note) => partOf(note, span));
  };
  function installTie(rt) {
    Pattern.prototype.tie = function() {
      let planned = [];
      let [since, until] = [Infinity, -Infinity];
      return new Pattern((state) => {
        const { span, controls } = state;
        const [from, to] = [span.begin.valueOf(), span.end.valueOf()];
        if (from > since - SMALL3 && to < until + SMALL3) return partsIn(planned, span);
        const haps = this.query(state);
        if (haps.some((hap) => !hap.whole)) return haps;
        const cycles = /* @__PURE__ */ new Map();
        const notesIn = (cycle) => {
          if (!cycles.has(cycle)) cycles.set(cycle, this.queryArc(cycle, cycle + 1, controls).map(toNote));
          return cycles.get(cycle);
        };
        const startOf3 = (note) => {
          let first = note;
          while (!startsPhrase(first.begin)) {
            const before = notesIn(Math.floor(first.begin.valueOf() - SMALL3)).find(
              ({ key, end }) => key === note.key && isSame(end, first.begin)
            );
            if (!before) break;
            first = before;
          }
          return first;
        };
        const tied = (first) => {
          let { end } = first;
          while (!startsPhrase(end)) {
            const after = notesIn(Math.floor(end.valueOf() + SMALL3)).find(
              ({ key, begin }) => key === first.key && isSame(begin, end)
            );
            if (!after) break;
            end = after.end;
          }
          return { ...first, end };
        };
        const steps = haps.map(toNote);
        const goesOn = !!controls?.cyclist && Math.abs(from - until) < SMALL3;
        const notes = goesOn ? planned.filter(({ end }) => end.valueOf() > from - PHRASE) : [];
        for (const step of steps) {
          if (goesOn && isBefore(step.begin, span.begin)) continue;
          const first = goesOn ? step : startOf3(step);
          const isThere = notes.some(
            ({ key, begin, end }) => key === first.key && !isBefore(first.begin, begin) && isBefore(first.begin, end)
          );
          if (!isThere) notes.push(tied(first));
        }
        if (controls?.cyclist) {
          planned = notes;
          since = goesOn ? Math.max(since, from - PHRASE) : from;
          until = to;
        }
        return partsIn(notes, span);
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "tie"));
  }

  // src/patterns/trail.ts
  var MOST3 = 8;
  var LOOK_BACK = 32;
  var SMALL4 = 1e-6;
  var startOf2 = (hap) => hap.whole.begin.valueOf();
  var lengthOf = ({ whole }) => whole.end.valueOf() - whole.begin.valueOf();
  function installTrail(rt) {
    Pattern.prototype.trail = function(count, change = (pattern) => pattern) {
      const counts = reify(count);
      const countAt = (time, controls) => Math.round(Number(counts.queryArc(time, time, controls)[0]?.value) || 0);
      let known = /* @__PURE__ */ new Map();
      const stepsIn = (cycle, controls) => {
        if (!known.has(cycle)) {
          const steps = [];
          const notes = this.queryArc(cycle, cycle + 1, controls).filter((hap) => hap.whole && hap.hasOnset());
          for (const note of notes.sort((a, b) => startOf2(b) - startOf2(a))) {
            const step = steps.at(-1);
            if (step && startOf2(step[0]) - startOf2(note) < SMALL4) step.push(note);
            else steps.push([note]);
          }
          known.set(cycle, steps);
        }
        return known.get(cycle);
      };
      const notesBefore = (time, steps, controls) => {
        const last = Math.ceil(time - SMALL4) - 1;
        const first = Math.max(last - LOOK_BACK + 1, time < 0 ? -Infinity : 0);
        for (let cycle = last; cycle >= first; cycle--) {
          const before = stepsIn(cycle, controls).filter(([note]) => startOf2(note) < time - SMALL4);
          if (before.length >= steps) return before[steps - 1];
          steps -= before.length;
        }
        return [];
      };
      const delayed = (index) => new Pattern((state) => {
        const haps = this.query(state).filter(
          (hap) => countAt(hap.whole?.begin ?? hap.part.begin, state.controls) > index
        );
        if (index === 0) return haps;
        const steps = /* @__PURE__ */ new Map();
        for (const hap of haps) {
          if (!hap.whole) continue;
          const longest = steps.get(startOf2(hap));
          if (!longest || lengthOf(hap) > lengthOf(longest)) steps.set(startOf2(hap), hap);
        }
        return [...steps].flatMap(
          ([start, { whole, part }]) => notesBefore(start, index, state.controls).map(
            (note) => Object.assign(
              note.withValue((value) => value),
              { whole, part }
            )
          )
        );
      });
      const length = typeof count === "number" ? Math.round(count) : MOST3;
      const voices = Array.from({ length: Math.max(0, length) }, (_, index) => change(delayed(index), index));
      return new Pattern((state) => {
        known = /* @__PURE__ */ new Map();
        return voices.flatMap((voice) => voice.query(state));
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "trail"));
  }

  // src/patterns/trig-by.ts
  var REMEMBERS = 32;
  var SMALL5 = 1e-6;
  function installTrigBy(rt, ears) {
    const trigs = globalThis.__trigs ??= { playing: playing(), active: [], coming: [], count: 0 };
    const settle = () => {
      const playing2 = playing();
      if (playing2 === trigs.playing) return;
      Object.assign(trigs, { playing: playing2, active: trigs.coming, coming: [] });
    };
    Pattern.prototype.trigBy = function(track, grid = 0, threshold = THRESHOLD) {
      settle();
      const [grids, thresholds] = [reify(grid), reify(threshold)];
      const thresholdNow = () => {
        const s = scheduler();
        const now = s ? heardNow(s) : 0;
        const value = Number(thresholds.queryArc(now, now)[0]?.value ?? THRESHOLD);
        return Number.isFinite(value) ? value : THRESHOLD;
      };
      let played = [];
      let last = -Infinity;
      const next = () => stepAfter(this, last);
      const key = `trig ${trigs.count++}`;
      ears.follow(wordOf(track), "trigBy", key, thresholdNow);
      trigs.coming.push({
        key,
        hit(cycle) {
          if (cycle < (played.at(-1)?.at ?? 0) - 1) [played, last] = [[], -Infinity];
          const size = Number(grids.queryArc(cycle, cycle)[0]?.value) || 0;
          const at = size > 0 ? Math.ceil(cycle / size - SMALL5) * size : Math.ceil(cycle / SMALL5) * SMALL5;
          if (played.some((other) => Math.abs(other.at - at) < SMALL5)) return;
          const step = next();
          if (!step) return;
          last = step.at;
          const trig = {};
          const marked = step.notes.map((hap) => {
            const { begin } = hap.whole;
            const moved = hap.withSpan((span) => span.withTime((time) => time.sub(begin).add(at)));
            return Object.assign(moved, { part: moved.whole, context: { ...hap.context, trig } });
          });
          played = [...played.filter((other) => other.at > at - REMEMBERS), { at, step: marked }];
          return trig;
        }
      });
      return new Pattern(
        ({ span: { begin, end } }) => played.flatMap(
          ({ step }) => step.filter((hap) => startOf(hap) >= begin.valueOf() && startOf(hap) < end.valueOf())
        )
      );
    };
    ears.onHit((key, time) => {
      settle();
      const s = scheduler();
      if (!s || !trigs.playing || s.lastEnd === void 0) return;
      const cycle = soonest(s, time);
      const marks = trigs.active.filter((trig) => trig.key === key).flatMap((trig) => trig.hit(cycle) ?? []);
      if (marks.length) playMissed(s, cycle, (hap) => marks.includes(hap.context?.trig));
    });
    rt.onCleanup(() => {
      Reflect.deleteProperty(Pattern.prototype, "trigBy");
      if (!rt.reinstalling) Reflect.deleteProperty(globalThis, "__trigs");
    });
  }

  // src/patterns/index.ts
  function installPatterns(rt) {
    installStrum(rt);
    installMutate(rt);
    installBranch(rt);
    installLengths(rt);
    installOpen(rt);
    installTie(rt);
    installTrail(rt);
    installChaos(rt);
    installRandomLfo(rt);
    const ears = createEars(rt);
    installLevelOf(rt, ears);
    installTrigBy(rt, ears);
    installPitchOf(rt);
    installLetters(rt, installPlayer(rt));
    addToReference(rt, PATTERN_DOCS);
  }

  // src/entries/patterns.ts
  installFeature("patterns", installPatterns);
})();
// mini-on
