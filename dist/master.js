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

  // src/shared/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

  // src/shared/extensions.ts
  var all = () => globalThis.__extensions ??= /* @__PURE__ */ new Map();
  var extensions = () => [...all().values()];

  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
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
  var heardNow = (s) => s.now() - (s.latency - (s.clock?.duration ?? 0)) * s.cps;

  // src/shared/worklet.ts
  var TAIL = 0.03;
  function defineWorklet(title, params, functions, make) {
    const code = `
${Object.entries(functions).map(([name2, fn]) => `const ${name2} = ${fn}`).join("\n")}
const EACH = new Set(${JSON.stringify(params.filter(({ each }) => each).map(({ name: name2 }) => name2))})
class Effect extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(params.map(({ each, ...param }) => ({ ...param, automationRate: each ? "a-rate" : "k-rate" })))}
  constructor({ processorOptions: options }) {
    super()
    this.run = ${make}
    this.values = {}
    this.waiting = true // until it is connected, which may be a moment after it was made
    this.left = 0
    this.port.onmessage = () => (this.waiting = false)
  }
  process([input = []], [output], parameters) {
    if (input.length) {
      this.waiting = false
      this.left = ${TAIL} * sampleRate
    } else this.left -= output[0].length
    for (const name in parameters) this.values[name] = EACH.has(name) ? parameters[name] : parameters[name][0]
    this.run(input, output, this.values, currentFrame)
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

  // src/effects/line.ts
  function createLine(size) {
    const data = new Float32Array(size);
    let at = 0;
    return {
      write(x) {
        data[at] = x;
        at = (at + 1) % size;
      },
      // `delay` is in samples, from 1 to 3 less than the size
      read(delay) {
        const place = at - 1 - delay + size;
        const whole = Math.floor(place);
        const part = place - whole;
        const [a, b, c, d] = [
          data[(whole - 1 + size) % size],
          data[whole % size],
          data[(whole + 1) % size],
          data[(whole + 2) % size]
        ];
        return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
      }
    };
  }

  // src/effects/juno.ts
  function createJuno(rate, line) {
    const MODES = [
      { hz: 0, depth: 0 },
      { hz: 0.514, depth: 213e-5 },
      // I
      { hz: 0.842, depth: 171e-5 }
      // II
    ];
    const CENTER = 33e-4;
    const [DRY, WET] = [0.863, 1.257].map((gain2) => gain2 / Math.hypot(0.863, 1.257));
    const FADE2 = 1 / (0.01 * rate);
    const w = 2 * Math.PI * 12e3 / rate;
    const alpha = Math.sin(w) / Math.SQRT2;
    const [b0, a1, a2] = [(1 - Math.cos(w)) / 2, -2 * Math.cos(w), 1 - alpha].map((x) => x / (1 + alpha));
    const filter2 = () => {
      let [s1, s2] = [0, 0];
      return (x) => {
        const y = b0 * x + s1;
        s1 = 2 * b0 * x - a1 * y + s2;
        s2 = b0 * x - a2 * y;
        return y;
      };
    };
    const before = filter2();
    const after = [filter2(), filter2()];
    const delay = line(Math.ceil(6e-3 * rate) + 8);
    let mode = -1;
    let wet = 0;
    return function play(input, output, wanted, frame) {
      const next = Math.min(2, Math.max(0, Math.round(wanted)));
      if (mode < 0) {
        mode = next;
        wet = 1;
      }
      for (let i = 0; i < output[0].length; i++) {
        if (mode === next) wet = Math.min(1, wet + FADE2);
        else if ((wet = Math.max(0, wet - FADE2)) === 0) mode = next;
        const { hz, depth } = MODES[mode];
        const amount = mode ? wet : 0;
        const phase = (frame + i) / rate * hz % 1;
        const lfo = 1 - 4 * Math.abs(phase - 0.5);
        const [left, right] = [input[0]?.[i] ?? 0, (input[1] ?? input[0])?.[i] ?? 0];
        delay.write(before((left + right) / 2));
        for (let c = 0; c < 2; c++) {
          const delayed = after[c](delay.read((CENTER + (c ? -1 : 1) * depth * lfo) * rate));
          output[c][i] = (c ? right : left) * (1 + (DRY - 1) * amount) + delayed * WET * amount;
        }
      }
    };
  }
  var juno = defineWorklet(
    "juno",
    [{ name: "mode", defaultValue: 0, minValue: 0, maxValue: 2 }],
    { createLine, createJuno },
    `(play => (input, output, { mode }, frame) => play(input, output, mode, frame))(createJuno(sampleRate, createLine))`
  );

  // src/effects/tape.ts
  function createTape(rate, line) {
    const [WOW, WOW_DEPTH] = [2, 5e-3];
    const [FLUTTER, FLUTTER_DEPTH] = [18, 5e-4];
    const DIP = 0.25;
    const LEAST = 2;
    const settle = 1 - Math.exp(-1 / (0.5 * rate));
    const random = (n) => {
      const x = Math.sin(n * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };
    const wander = (at, shift) => {
      const n = Math.floor(at);
      const part = at - n;
      const from = random(n + shift);
      return from + (random(n + 1 + shift) - from) * part * part * (3 - 2 * part);
    };
    const size = Math.ceil((WOW_DEPTH + FLUTTER_DEPTH) * rate) + 8;
    const lines = [line(size), line(size)];
    let [wow, flutter] = [-1, -1];
    return function play(input, output, wanted, frame) {
      if (wow < 0) [wow, flutter] = [wanted.wow, wanted.flutter];
      for (let i = 0; i < output[0].length; i++) {
        wow += (wanted.wow - wow) * settle;
        flutter += (wanted.flutter - flutter) * settle;
        const time = (frame + i) / rate;
        const delay = wow * WOW_DEPTH * wander(time * WOW, 0) + flutter * FLUTTER_DEPTH * wander(time * FLUTTER, 1e3);
        const level = 1 - flutter * DIP * wander(time * FLUTTER, 2e3);
        for (let c = 0; c < 2; c++) {
          lines[c].write((input[c] ?? input[0])?.[i] ?? 0);
          if (output[c]) output[c][i] = lines[c].read(LEAST + delay * rate) * level;
        }
      }
    };
  }
  var tape = defineWorklet(
    "tape",
    ["wow", "flutter"].map((name) => ({ name, defaultValue: 0, minValue: 0, maxValue: 1 })),
    { createLine, createTape },
    `createTape(sampleRate, createLine)`
  );

  // src/master/limiter.ts
  function createLimiter(rate) {
    const SIZE = Math.round(2e-3 * rate);
    const rising = 1 - Math.exp(-1 / rate / 0.1);
    const sound = [new Float32Array(SIZE), new Float32Array(SIZE)];
    const needed = new Float64Array(SIZE).fill(1);
    const held = new Float64Array(SIZE).fill(1);
    let at = 0;
    let least = 1;
    let sum = SIZE;
    return function limit(input, output, ceiling) {
      const top = 10 ** (ceiling / 20);
      for (let i = 0; i < output[0].length; i++) {
        let peak = 0;
        for (const channel of input) peak = Math.max(peak, Math.abs(channel[i]));
        const gone = needed[at];
        needed[at] = peak > top ? top / peak : 1;
        if (needed[at] <= least) least = needed[at];
        else if (gone === least && least < 1) {
          least = 1;
          for (const gain2 of needed) if (gain2 < least) least = gain2;
        }
        const last = held[(at || SIZE) - 1];
        sum -= held[at];
        held[at] = Math.min(least, last + (1 - last) * rising);
        sum += held[at];
        const next = (at + 1) % SIZE;
        for (let c = 0; c < output.length; c++) {
          sound[c][at] = (input[c] ?? input[0])?.[i] ?? 0;
          output[c][i] = sound[c][next] * sum / SIZE;
        }
        at = next;
      }
    };
  }
  var limiter = defineWorklet(
    "limiter",
    [{ name: "ceiling", defaultValue: 0, minValue: -40, maxValue: 0 }],
    { createLimiter },
    `(limit => (input, output, { ceiling }) => limit(input, output, ceiling))(createLimiter(sampleRate))`
  );

  // src/master/stutter.ts
  function createStutter(rate, start) {
    const LONGEST = Math.ceil(4 * rate);
    const EARLY = Math.round(5e-3 * rate);
    const FADE2 = Math.round(3e-3 * rate);
    const SIZE = LONGEST + 2 * (EARLY + FADE2);
    const tape2 = [new Float32Array(SIZE), new Float32Array(SIZE)];
    let now = 0;
    let begin = -1;
    let at = -1;
    let before = 0;
    let fading = 0;
    return function play(input, output, seconds, frame) {
      const length = Math.min(LONGEST, Math.max(FADE2, seconds * rate));
      for (let i = 0; i < output[0].length; i++, now++) {
        const on = seconds > 0 && frame + i >= start;
        if (!on) begin = -1;
        else if (begin < 0) begin = Math.max(0, now - EARLY);
        const since = now - begin;
        const isWriting = !on || since < SIZE;
        const to = on && since >= length ? begin + Math.floor(since % length) : now;
        if (to !== at + 1) {
          before = at + 1;
          fading = at < 0 ? 0 : FADE2;
        }
        at = to;
        for (let c = 0; c < output.length; c++) {
          const x = (input[c] ?? input[0])?.[i] ?? 0;
          if (isWriting) tape2[c][now % SIZE] = x;
          const y = at === now ? x : tape2[c][at % SIZE];
          const old = before === now ? x : tape2[c][before % SIZE];
          output[c][i] = y + (old - y) * fading / FADE2;
        }
        if (fading > 0) {
          fading--;
          before++;
        }
      }
    };
  }
  var stutter = defineWorklet(
    "stutter",
    [{ name: "seconds", defaultValue: 0, minValue: 0, maxValue: 60 }],
    { createStutter },
    `(play => (input, output, { seconds }, frame) => play(input, output, seconds, frame))(
    createStutter(sampleRate, (options.start || 0) * sampleRate))`
  );

  // src/master/tape-stop.ts
  function createTapeStop(rate, start) {
    const LONGEST = Math.ceil(16 * rate);
    const SIZE = LONGEST / 2 + 4;
    const FADE2 = Math.round(5e-3 * rate);
    const tape2 = [new Float32Array(SIZE), new Float32Array(SIZE)];
    let since = -1;
    let at = 0;
    let mix = 0;
    return function play(input, output, seconds, frame) {
      const length = Math.min(LONGEST, seconds * rate);
      for (let i = 0; i < output[0].length; i++) {
        const on = seconds > 0 && frame + i >= start;
        if (on && since < 0) {
          since = at = 0;
          mix = 1;
        } else mix = Math.min(1, Math.max(0, mix + (on ? 1 : -1) / FADE2));
        if (mix === 0) since = -1;
        const speed = since < 0 ? 0 : Math.max(0, 1 - since / length || 0);
        const level = Math.min(1, speed * 4) * mix;
        const from = Math.floor(at);
        const part = at - from;
        for (let c = 0; c < output.length; c++) {
          const x = (input[c] ?? input[0])?.[i] ?? 0;
          if (since >= 0 && since < SIZE) tape2[c][since] = x;
          const y = tape2[c][from] + (part ? (tape2[c][from + 1] - tape2[c][from]) * part : 0);
          output[c][i] = y * level + x * (1 - mix);
        }
        if (since >= 0) {
          at = Math.min(SIZE - 2, at + speed);
          since++;
        }
      }
    };
  }
  var tapeStop = defineWorklet(
    "tape-stop",
    [{ name: "seconds", defaultValue: 0, minValue: 0, maxValue: 60 }],
    { createTapeStop },
    `(play => (input, output, { seconds }, frame) => play(input, output, seconds, frame))(
    createTapeStop(sampleRate, (options.start || 0) * sampleRate))`
  );

  // src/master/effects.ts
  var filter = (type, on, q) => ({
    on,
    controls: { [on]: { param: "frequency", def: 0 }, [q]: { param: "Q", def: 1 } },
    make: (context) => new BiquadFilterNode(context, { type })
  });
  var gain = (on) => ({
    on,
    controls: { [on]: { param: "gain", def: 1, curved: true } },
    make: (context) => new GainNode(context)
  });
  var worklet = (on, name, param, def) => ({
    on,
    controls: { [on]: { param, def } },
    make: (context) => new AudioWorkletNode(context, name)
  });
  var EFFECTS = [
    gain("gain"),
    filter("lowpass", "cutoff", "resonance"),
    filter("highpass", "hcutoff", "hresonance"),
    filter("bandpass", "bandf", "bandq"),
    worklet("coarse", "coarse-processor", "coarse", 1),
    worklet("crush", "crush-processor", "crush", 16),
    {
      on: "distort",
      is: "distorttype",
      controls: { distort: { param: "distort", def: 0 }, distortvol: { param: "postgain", def: 1, curved: true } },
      make: (context, { distorttype: algorithm = 0 }) => new AudioWorkletNode(context, "distort-processor", { processorOptions: { algorithm } })
    },
    {
      on: "compressor",
      controls: {
        compressor: { param: "threshold", def: -3 },
        compressorRatio: { param: "ratio", def: 10 },
        compressorKnee: { param: "knee", def: 10 },
        compressorAttack: { param: "attack", def: 5e-3 },
        compressorRelease: { param: "release", def: 0.05 }
      },
      make: (context) => new DynamicsCompressorNode(context)
    },
    gain("postgain"),
    worklet("djf", "djf-processor", "value", 0.5)
  ];
  var STEREO = { channelCount: 2, channelCountMode: "explicit", outputChannelCount: [2] };
  var OWN = [
    {
      on: ["wow", "flutter"],
      controls: { wow: { param: "wow", def: 0 }, flutter: { param: "flutter", def: 0 } },
      make: (context) => tape.create(context, STEREO),
      prepare: tape.prepare
    },
    {
      on: "juno",
      controls: { juno: { param: "mode", def: 0, jumps: true } },
      make: (context) => juno.create(context, STEREO),
      prepare: juno.prepare
    },
    {
      on: "stutter",
      // repeats a cycle
      controls: { stutter: { param: "seconds", def: 0, to: (n) => n > 0 ? 1 / n / cps() : 0, jumps: true } },
      make: (context, _, start) => stutter.create(context, { ...STEREO, processorOptions: { start } }),
      prepare: stutter.prepare
    },
    {
      on: "tapestop",
      // cycles
      controls: { tapestop: { param: "seconds", def: 0, to: (cycles) => cycles / cps(), jumps: true } },
      make: (context, _, start) => tapeStop.create(context, { ...STEREO, processorOptions: { start } }),
      prepare: tapeStop.prepare
    },
    {
      on: "limit",
      controls: { limit: { param: "ceiling", def: 0 } },
      make: (context) => limiter.create(context, STEREO),
      prepare: limiter.prepare
    }
  ];
  EFFECTS.push(...OWN);
  var OWN_CONTROLS = OWN.flatMap(({ on }) => on);
  var prepareOwn = (context) => Promise.all(OWN.map(({ prepare }) => prepare(context)));
  var KNOWN = new Set(EFFECTS.flatMap(({ is, controls }) => [...Object.keys(controls), ...is ? [is] : []]));
  var isOn = (v) => (effect) => [effect.on].flat().some((control) => v[control] !== void 0);
  var kindOf = (v) => EFFECTS.filter(isOn(v)).map(({ on, is }) => on + (is ? ":" + (v[is] ?? "") : "")).join();
  var unknownIn = (v) => Object.keys(v).filter((control) => !KNOWN.has(control));
  var SMOOTH = 0.01;
  function createChain(context, v, start = 0) {
    const stereo = { channelCount: 2, channelCountMode: "explicit" };
    const effects = EFFECTS.filter(isOn(v)).map((effect) => ({ ...effect, node: effect.make(context, v, start) }));
    const input = new GainNode(context, stereo);
    const output = new GainNode(context, { ...stereo, gain: 0 });
    const awake = new ConstantSourceNode(context, { offset: 0 });
    awake.connect(input);
    awake.start();
    const nodes = [input, ...effects.map(({ node }) => node), output];
    nodes.slice(1).forEach((node, i) => nodes[i].connect(node));
    const last = /* @__PURE__ */ new Map();
    const set = (v2, at) => {
      for (const { controls, node } of effects) {
        const params = node instanceof AudioWorkletNode ? Object.fromEntries(node.parameters) : node;
        for (const [control, { param: name, def, curved, to = (x) => x, jumps }] of Object.entries(controls)) {
          const param = params[name];
          const given = Number(v2[control] ?? def);
          if (!param || !Number.isFinite(given)) continue;
          const curve = curved ? globalThis.applyGainCurve ?? ((x) => x) : (x) => x;
          const value = Math.min(param.maxValue, Math.max(param.minValue, curve(to(given))));
          if (value === last.get(param)) continue;
          if (last.has(param) && jumps) param.setValueAtTime(value, at);
          else if (last.has(param)) param.setTargetAtTime(value, at, SMOOTH);
          else param.value = value;
          last.set(param, value);
        }
      }
    };
    const dispose = () => {
      awake.stop();
      nodes.forEach((node) => node.disconnect());
    };
    return { kind: kindOf(v), input, output, set, dispose };
  }

  // src/master/route.ts
  var FADE = 0.02;
  var cut = (from, to) => {
    try {
      from.disconnect(to);
    } catch (_) {
    }
  };
  function createRoute(mix, output, channels) {
    const { context } = mix;
    let from = mix;
    let to = output;
    const own = [];
    let chain = createChain(context, {});
    chain.output.gain.value = 1;
    if (channels > 2) {
      const splitter = new ChannelSplitterNode(context, { numberOfOutputs: channels });
      const pair = new ChannelMergerNode(context, { numberOfInputs: 2 });
      const back = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
      const merger = new ChannelMergerNode(context, { numberOfInputs: channels });
      for (let i = 0; i < channels; i++) splitter.connect(i < 2 ? pair : merger, i, i);
      back.connect(merger, 0, 0);
      back.connect(merger, 1, 1);
      from = pair;
      to = back;
      own.push(splitter, pair, back, merger);
      merger.connect(output);
      mix.connect(splitter);
    }
    const add = ({ input, output: output2 }) => {
      from.connect(input);
      output2.connect(to);
    };
    add(chain);
    cut(mix, output);
    const leaving = /* @__PURE__ */ new Map();
    const drop = (old) => {
      clearTimeout(leaving.get(old));
      leaving.delete(old);
      cut(from, old.input);
      old.dispose();
    };
    const fade = ({ output: { gain: gain2 } }, to2, at) => {
      gain2.setValueAtTime(1 - to2, at);
      gain2.linearRampToValueAtTime(to2, at + FADE);
    };
    return {
      mix,
      set(v, at) {
        if (chain.kind !== kindOf(v)) {
          const soon = () => Math.max(at, context.currentTime + 0.01);
          const next = createChain(context, v, soon());
          const old = chain;
          add(next);
          const start = soon();
          fade(next, 1, start);
          fade(old, 0, start);
          const seconds = start + FADE - context.currentTime + 0.1;
          leaving.set(
            old,
            setTimeout(() => drop(old), seconds * 1e3)
          );
          chain = next;
        }
        chain.set(v, at);
      },
      remove() {
        mix.connect(output);
        [...leaving.keys(), chain].forEach(drop);
        if (own.length) cut(mix, own[0]);
        own.forEach((node) => node.disconnect());
      }
    };
  }

  // src/master/index.ts
  var TICK = 15;
  var AHEAD = 0.04;
  var STEP = 5e-3;
  var valuesOf = (haps) => {
    const parts = haps.filter(({ value }) => isControls(value)).map(({ value, part }) => ({ value, from: part.begin.valueOf(), to: part.end.valueOf() }));
    const times = [...new Set(parts.map(({ from }) => from))].sort((a, b) => a - b);
    return times.map((at) => [
      at,
      Object.assign({}, ...parts.filter(({ from, to }) => from <= at && at < to).map(({ value }) => value))
    ]);
  };
  function installMaster(rt) {
    OWN_CONTROLS.forEach((name) => globalThis.registerControl?.(name));
    const M = globalThis.__master ??= { effects: null, declared: null };
    const settle = () => {
      const playing2 = playing();
      if (playing2 !== M.playing) {
        M.playing = playing2;
        M.effects = M.declared;
        M.declared = null;
        warned.clear();
      } else if (evaluationState() === "failed") M.declared = null;
    };
    globalThis.master = (change) => {
      settle();
      const make = () => {
        const effects = change(M.declared ?? signal(() => ({})));
        if (effects instanceof Pattern) return effects;
        throw new Error("master needs a function that returns its pattern: x => x.lpf(800)");
      };
      const fills = extensions().find((x) => x.fills)?.fills;
      M.declared = fills ? fills(make) : make();
      return silence;
    };
    const warned = /* @__PURE__ */ new Set();
    const warn = (text) => {
      if (!warned.has(text)) console.warn("master: " + text);
      warned.add(text);
    };
    const routeNow = () => {
      const ctrl = audioController();
      const { channelMerger: mix, destinationGain: output } = ctrl?.output ?? {};
      if (M.route && M.route.mix !== mix) {
        M.route.remove();
        M.route = void 0;
      }
      if (!ctrl || !mix || !output || ctrl.audioContext instanceof OfflineAudioContext) return;
      if (!M.route && M.effects) {
        M.route = createRoute(mix, output, ctrl.audioContext.destination.channelCount);
        ownOf(M.route);
      }
      return M.route;
    };
    const loaded = /* @__PURE__ */ new WeakMap();
    const ownOf = ({ mix: { context } }) => {
      if (!loaded.has(context)) {
        loaded.set(context, "loading");
        prepareOwn(context).then(
          () => loaded.set(context, "ready"),
          (err) => {
            loaded.set(context, "missing");
            warn(`${OWN_CONTROLS.join(", ")} can't be used: ${err}`);
          }
        );
      }
      return loaded.get(context);
    };
    const set = (route, v, at) => {
      const unknown = unknownIn(v);
      if (unknown.length) warn(`${unknown.join(", ")} can't be used on the whole mix`);
      if (OWN_CONTROLS.some((name) => v[name] !== void 0)) {
        const own = ownOf(route);
        if (own === "loading") return;
        if (own === "missing") v = { ...v, ...Object.fromEntries(OWN_CONTROLS.map((name) => [name, void 0])) };
      }
      try {
        route.set(v, at);
      } catch (err) {
        warn(`the effects aren't there yet: ${err}`);
      }
    };
    let until = 0;
    const follow = () => {
      settle();
      const route = routeNow();
      if (!route) return;
      const now = route.mix.context.currentTime;
      if (!M.effects) return set(route, {}, now);
      const s = scheduler();
      let end = s ? heardNow(s) + AHEAD * s.cps : until;
      const step = STEP * cps();
      if (!(until < end && end - until < 1)) {
        until = Math.max(0, end - step);
        end = until + step;
      }
      const steps = Math.ceil((end - until) / step);
      const span = (end - until) / steps;
      const begin = until;
      until = end;
      for (let i = 0; i < steps; i++) {
        for (const [at, value] of valuesOf(M.effects.queryArc(begin + i * span, begin + (i + 1) * span, { heard: true })))
          set(route, value, Math.max(now, s ? heardAt(s, at) : now));
      }
    };
    const timer = setInterval(() => {
      try {
        follow();
      } catch (err) {
        warn(String(err));
      }
    }, TICK);
    rt.onCleanup(() => {
      clearInterval(timer);
      if (rt.reinstalling) return;
      M.route?.remove();
      OWN_CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name));
      Reflect.deleteProperty(globalThis, "__master");
    });
  }

  // src/entries/master.ts
  installFeature("master", installMaster);
})();
// mini-on
