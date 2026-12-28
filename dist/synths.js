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

  // src/shared/strudel.ts
  var strudel_exports = {};
  __export(strudel_exports, {
    activePatternId: () => activePatternId,
    audioController: () => audioController,
    codePane: () => codePane,
    cps: () => cps,
    dependencies: () => dependencies,
    evaluationState: () => evaluationState,
    freeLfo: () => freeLfo,
    heardAt: () => heardAt,
    heardNow: () => heardNow,
    helpers: () => helpers,
    hookRegister: () => hookRegister,
    hookScheduler: () => hookScheduler,
    nameWorkletParams: () => nameWorkletParams,
    partName: () => partName,
    partOf: () => partOf,
    pitchPartName: () => pitchPartName,
    playing: () => playing,
    registerSound: () => registerSound,
    scheduler: () => scheduler,
    soundData: () => soundData,
    startOf: () => startOf,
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
    const isAt = (param3, value) => Math.abs(param3.value - value) <= 1e-6 * Math.abs(value) + 1e-9;
    if (!isAt(min, offset.value * depth.value) || !isAt(max, (offset.value + 1) * depth.value)) return;
    const free = () => {
      min.value = -1e9;
      max.value = 1e9;
    };
    lfos.set(depth, free);
    lfos.set(offset, free);
  }
  var freeLfo = (param3) => lfos.get(param3)?.();
  var partOf = (name, param3) => ({ parameters: /* @__PURE__ */ new Map([[name, param3]]) });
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
  var playing = () => repl()?.scheduler?.pattern;
  var cps = () => repl()?.scheduler?.cps ?? 0.5;
  var heardAt = (s, cycle) => s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0);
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

  // src/shared/worklet.ts
  var TAIL = 0.03;
  function defineWorklet(title, params, functions, make) {
    const code = `
${Object.entries(functions).map(([name2, fn]) => `const ${name2} = ${fn}`).join("\n")}
const EACH = new Set(${JSON.stringify(params.filter(({ each }) => each).map(({ name: name2 }) => name2))})
class Effect extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(params.map(({ each, ...param3 }) => ({ ...param3, automationRate: each ? "a-rate" : "k-rate" })))}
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

  // src/synths/oscillator.ts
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
    return function play(_, [output], params, frame) {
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
  var param = (name, defaultValue, minValue, maxValue) => ({
    name,
    defaultValue,
    minValue,
    maxValue,
    each: true
  });
  var dco = defineWorklet(
    "dco",
    [
      param("frequency", 440, -1e5, 1e5),
      // FM can take it anywhere
      param("detune", 0, -1e5, 1e5),
      param("glide", 0, -1e5, 1e5),
      param("pulsewidth", 0.5, -10, 10),
      param("warp", 0, -10, 10),
      param("ramp", 1, 0, 4),
      param("pulse", 0, 0, 4),
      param("sub", 0, 0, 4)
    ],
    { createDco },
    `createDco(sampleRate, options.start * sampleRate)`
  );

  // src/synths/dco.ts
  var LEVELS = { dcoramp: "ramp", dcopulse: "pulse", dcosub: "sub" };
  var number = (v, otherwise) => v === void 0 ? otherwise : Number(v);
  function installDco(rt, glide) {
    const { helpers: helpers2 } = strudel_exports;
    Object.keys(LEVELS).forEach((name) => globalThis.registerControl(name));
    const trigger = async (time, value, onended) => {
      const context = audioController()?.audioContext;
      if (!context) return;
      await dco.prepare(context);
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
      const source = dco.create(context, {
        numberOfInputs: 0,
        outputChannelCount: [1],
        processorOptions: { start: time },
        parameterData: {
          frequency: hz,
          pulsewidth: number(v.pw, 0.5),
          warp: number(v.warp, 0),
          ramp: number(v.dcoramp, 1),
          pulse: number(v.dcopulse, 0),
          sub: number(v.dcosub, 0)
        }
      });
      const param3 = (name) => source.parameters.get(name);
      const level = new GainNode(context, { gain: 0 });
      source.connect(level);
      getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, "linear");
      getPitchEnvelope(param3("detune"), v, time, held);
      glide(param3("glide"), v, hz, time, v.duration);
      const vibrato = getVibratoOscillator(param3("detune"), v, time);
      const fm = applyFM(param3("frequency"), v, time);
      const lfos2 = {
        pw_lfo: applyParameterModulators(
          context,
          param3("pulsewidth"),
          time,
          end,
          { offset: number(v.pw, 0.5), values: [], holdEnd: held, defaultValues: [] },
          { frequency: v.pwrate, depth: v.pwsweep, defaultDepth: 0.3 }
        ),
        warp_lfo: applyParameterModulators(
          context,
          param3("warp"),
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
          [source, level, ...Object.values(lfos2)].forEach((node) => node?.disconnect());
          vibrato?.stop();
          fm?.stop();
          onended?.();
        },
        time,
        end
      );
      const levels = Object.entries(LEVELS).map(([control, name]) => [
        partName(control),
        [partOf("gain", param3(name))]
      ]);
      return {
        node: level,
        nodes: {
          source: [source],
          ...Object.fromEntries(
            Object.entries(lfos2).filter(([, lfo]) => lfo).map(([name, lfo]) => [name, [lfo]])
          ),
          ...Object.fromEntries(levels),
          ...fm?.nodes,
          ...vibrato?.nodes
        },
        stop: (at) => timer.stop(at)
      };
    };
    registerSound("dco", trigger, { type: "synth", prebake: true });
    rt.onCleanup(() => {
      Object.keys(LEVELS).forEach((name) => Reflect.deleteProperty(Pattern.prototype, name));
      globalThis.soundMap?.setKey("dco", void 0);
    });
  }

  // src/synths/glide.ts
  function createGlide() {
    const REMEMBERED = 8;
    const orbits = /* @__PURE__ */ new Map();
    return (param3, v, hz, time, length) => {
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
        param3.setValueAtTime(note.cents, time);
        param3.setTargetAtTime(0, time, note.speed);
      }
      chord.notes.push(note);
    };
  }

  // src/synths/resonator.ts
  function createFilter() {
    let [g, r, h] = [0, 1, 1];
    let [a, b] = [0, 0];
    let low = 0;
    return {
      tune(f, q) {
        g = Math.tan(Math.PI * Math.min(0.497, f));
        r = 1 / q;
        h = 1 / (1 + r * g + g * g);
      },
      lowpass(x) {
        const high = (x - r * a - g * a - b) * h;
        const band = g * high + a;
        a = g * high + band;
        low = g * band + b;
        b = g * band + low;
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
    let added = 0;
    const last = size - 1;
    const KICK = 0.04;
    let now = 0;
    const from = [NaN, 0, 0, 0, 0, 0];
    const by = [0, 0, 0, 0, 0, 0];
    let [loud, most, touch] = [0, 0, 0];
    let [level, limit] = [0, 0];
    let [x1, x2] = [0, 0];
    const STAGES = 4;
    const stages = new Float64Array(STAGES + 1);
    const read = (delay) => {
      const whole = Math.floor(delay);
      const f = delay - whole;
      const at = now - whole;
      const [y0, y1, y2, y3] = [line[at + 1 & last], line[at & last], line[at - 1 & last], line[at - 2 & last]];
      const c = (y2 - y0) * 0.5;
      const v = y1 - y2;
      const w = c + v;
      const d = w + v + (y3 - y1) * 0.5;
      return ((d * f - w - d) * f + c) * f + y1;
    };
    const around = (delay, wide) => {
      const [from2, to] = [Math.min(last - 1, Math.round(delay + wide)), Math.max(1, Math.round(delay - wide))];
      return (total[now - to & last] - total[now - from2 - 1 & last]) / (from2 - to + 1);
    };
    return function add(input, output, length, [f, buzz, brightness, damping, position, stiff], sum) {
      const delay = Math.min(size - 4, Math.max(4, 1 / f));
      const seconds = 0.07 * 2 ** (8 * damping * (2 - damping));
      const cutoff = Math.min(24 + 48 * damping * damping + 24 * brightness * brightness, 96);
      const edge = Math.min(0.497, f * 2 ** (cutoff / 12));
      filter.tune(edge, 0.5);
      const late = f + Math.atan(Math.tan(Math.PI * f) / Math.tan(Math.PI * edge)) / Math.PI;
      const isLong = stiff !== void 0 && delay > 8 * STAGES;
      let slow = 1;
      if (isLong && stiff) for (let i = 0; i < 12; i++) slow = Math.cbrt(0.152 * stiff * delay ** 3 / STAGES + slow);
      const pass = (1 - slow) / (1 + slow);
      const staged = isLong ? STAGES * Math.atan(slow * Math.tan(Math.PI * f)) / (Math.PI * f) : 0;
      const to = [
        Math.max(3, delay * (1 - late) - staged),
        0.5 - 0.9 * Math.abs(position - 0.5),
        // not all the way to the end, where it would hardly sound
        buzz,
        delay,
        10 ** (-3 * delay / (seconds * rate)),
        Math.min(1, brightness) ** 2
      ];
      const isNew = isNaN(from[0]);
      for (let i = 0; i < to.length; i++) {
        if (isNew) from[i] = to[i];
        by[i] = (to[i] - from[i]) / length;
      }
      let [time, pluck, buzzing, cycle, loss, light] = from;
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
        if (isLong)
          for (let i2 = 0; i2 < STAGES; i2++) {
            const next = stages[i2] + pass * (s - stages[i2 + 1]);
            stages[i2] = s;
            s = next;
          }
        stages[STAGES] = s;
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
        const [p, q] = [line[now - i & last], line[now - i - 1 & last]];
        const heard = s - (p + (q - p) * (back - i));
        output[j] += heard;
        if (sum) sum[j] = heard;
      }
      for (let i = 0; i < to.length; i++) from[i] = to[i];
    };
  }
  function mixStrings(structure) {
    const KINDS = {
      buzz: [1, 0, 0, 0, 0, 0],
      // of the bridge
      hammer: [0, 0, 0, 1, 1, 0],
      // instead of a pluck
      pick: [0, 0.95, 0, 0, 0, 0.95],
      // instead of a finger. What is left of that is the scrape of the pick.
      hard: [1, 1.5, -1.3, 0, 1.3, 1.5],
      // how bright the pluck or the hammer is, in octaves
      place: [1.8, 1.2, 0.6, 1.4, 1.4, 1.2],
      // from closer to the middle, below 1, to closer to the end
      tone: [1, 1.35, 0.7, 1.05, 1.5, 1.2],
      // how long its highs ring
      ring: [1.1, 1, 0.92, 1.08, 1.08, 1],
      // and all of it
      pair: [0.35, 0, 0.2, 0.9, 0.9, 0.8],
      // levels: a second string, one an octave higher, and the body
      octave: [0.25, 0, 0, 0, 0, 0.5],
      body: [0.5, 0.8, 1.3, 1.2, 1.2, 0.9],
      apart: [1.5, 1.5, 1.5, 2.8, 1.8, 4],
      // cents between them
      stiff: [0, 0, 0, 0.5, 0.5, 0],
      // how sharp its high partials are, and 1 is as on a real piano
      later: [0, 0, 0, 0, 0, 8],
      // ms, until the pick gets to the others
      swell: [0, 0, 0, 4, 4, 0],
      // ms, until the wood of a piano moves as much as the strings
      loud: [0, 1, 3, 2, 2, -3]
      // dB, so that all are about as loud
    };
    const last = KINDS.buzz.length - 1;
    const place = last * Math.min(1, Math.max(0, structure));
    const i = Math.min(last - 1, Math.floor(place));
    const mix = {};
    for (const name in KINDS) {
      const [from, to] = KINDS[name].slice(i);
      mix[name] = from + (to - from) * (place - i);
    }
    const { place: closer, ...others } = mix;
    return {
      ...others,
      // where a position is on this kind of string. The middle stays the middle.
      placed: (position) => {
        const end = 0.5 * (2 * Math.min(position, 1 - position)) ** closer;
        return position < 0.5 ? end : 1 - end;
      }
    };
  }
  function createBody(rate) {
    const WOOD = [
      [98, 9, 0.7],
      // Hz, how narrow, level
      [196, 11, 1],
      [271, 10, 0.6],
      [418, 9, 0.8],
      [587, 8, 0.6],
      [930, 6, 0.5],
      [1480, 5, 0.5],
      [2600, 3, 0.4]
    ];
    const parts = WOOD.map(([hz, q, level]) => {
      const g = Math.tan(Math.PI * hz / rate);
      return { g, r: 1 / q, h: 1 / (1 + g / q + g * g), level, a: 0, b: 0 };
    });
    return (x) => {
      let sum = 0;
      for (const p of parts) {
        const high = (x - (p.r + p.g) * p.a - p.b) * p.h;
        const band = p.g * high + p.a;
        p.a = p.g * high + band;
        p.b += 2 * p.g * band;
        sum += p.level * p.r * band;
      }
      return sum;
    };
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
  function createResonator(rate, start, model, parts) {
    const BLOCK = 32;
    const LOUDNESS = 0.6;
    const HAMMER = 0.25;
    const KNOCK = 1.6;
    const CLACK = 1.3;
    const PICK = 0.8;
    const DEEP = 1 - Math.exp(-2 * Math.PI * 250 / rate);
    const isModal = model === "modal";
    const modes = parts.createModes(isModal ? rate : 1);
    const strings = Array.from(
      { length: isModal ? 0 : model === "string" ? 3 : 8 },
      () => parts.createString(rate, parts.createFilter())
    );
    const SPEEDS = [0.5, 0.4, 0.35, 0.23, 0.211, 0.2, 0.171, 0.171];
    const burst = parts.createFilter();
    const [input, along, thump, output] = Array.from({ length: 4 }, () => new Float64Array(BLOCK));
    const body = parts.createBody(rate);
    const heard = strings.map(() => new Float64Array(BLOCK));
    const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate));
    const levels = [NaN, 0, 0, 0];
    let level = 1;
    let loudest = 0.5;
    let time = -1;
    let quiet = 0;
    let isOver = false;
    let [click, repeat] = [0, 0];
    let noise = new Float64Array(0);
    let rumble = 0;
    let box = 0;
    let [hammer, hit] = [0, 1];
    let [pick, release] = [0, 1];
    let later = 0;
    let swell = 0;
    const plucks = new Float64Array(2 ** Math.ceil(Math.log2(0.01 * rate + BLOCK)));
    let [dcIn, dcOut] = [0, 0];
    const echo = new Float64Array(256);
    let wait = 1;
    const strike = (f, structure, brightness, position) => {
      const kind = model === "string" ? parts.mixStrings(structure) : null;
      if (kind) position = kind.placed(position);
      const cutoff = Math.min(0.499, f * 2 ** (8 * (brightness * (2 - brightness) - 0.5) + (kind?.hard ?? 0)));
      burst.tune(isModal ? cutoff : cutoff * 8, isModal ? 1.5 : 1);
      const force = (isModal ? 0.175 : 1) * (1 + 7 * (1 - brightness) ** 3);
      if (isModal) {
        click = force * 2 ** (2 * cutoff * cutoff) / cutoff;
        const x = Math.max(0, (structure - 0.88) / 0.12);
        box = x * x * (3 - 2 * x);
        return;
      }
      wait = (position * 0.9 + 0.05) / f;
      noise = new Float64Array(Math.max(1, Math.floor(wait))).map(() => 2 * Math.random() - 1);
      const strength = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length);
      noise = noise.map((x) => 0.577 * force * x / (strength || 1));
      while (wait >= 255) wait /= 2;
      repeat = (1 - position) * 0.8;
      if (!kind) return;
      hammer = kind.hammer;
      pick = kind.pick;
      release = 0.08 / f * 2 ** (3 * (0.5 - brightness));
      later = Math.round(kind.later / 1e3 * rate);
      swell = kind.swell / 1e3 * rate;
      hit = 3e-4 * rate * (220 / (f * rate)) ** 0.4 * 2 ** (2 * (0.5 - brightness) - kind.hard);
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
        x = burst.lowpass(x) * Math.sqrt(1 - hammer - pick);
        if (pick) x += pick * PICK * Math.exp(-(time + i) / release);
        if (hammer) {
          const t = (time + i) / hit;
          x += hammer * HAMMER * t * Math.exp(1 - t);
          rumble += (2 * Math.random() - 1 - rumble) * DEEP;
          thump[i] = hammer * KNOCK * rumble * Math.exp(-(time + i) / (0.02 * rate));
        }
        if (box) thump[i] = box * CLACK * (2 * Math.random() - 1) * Math.exp(-(time + i) / (4e-3 * rate));
        if (!isModal) {
          dcOut = dcOut * (1 - 10 / rate) + x - dcIn;
          dcIn = x;
          x = dcOut;
        }
        input[i] = x;
        plucks[time + i & plucks.length - 1] = x;
      }
    };
    return function play(_, [out], params, frame) {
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
          strike(f, structure, brightness, position);
          time = 0;
        }
        excite(length);
        output.fill(0);
        if (isModal) {
          modes.set(f, structure, brightness, 0.07 * 2 ** (8 * damping * (2 - damping)), position);
          modes.add(input, output, length, time < rate / 10);
          if (box)
            for (let j = 0; j < length; j++) output[j] += 2 * body(thump[j] + 0.3 * box * output[j]) + 0.1 * thump[j];
        } else if (model === "string") {
          const { buzz, placed, tone, ring, pair, octave, body: wood, apart, loud, stiff } = parts.mixStrings(structure);
          const sharp = stiff * 1e-4 * (1 + (f * rate / 150) ** 1.5);
          heard.forEach((x) => x.fill(0));
          const light = tone * (1 - (1 - brightness) ** 2.5);
          const [first, second] = [0.95 - 0.12 * pair, 0.95].map((most) => Math.min(0.95, most * ring * damping));
          strings[0](input, heard[0], length, [f, buzz, light, first, placed(position), sharp]);
          const high = pick * Math.min(1, Math.max(0, 3 * Math.log2(f * rate / 196)));
          const to = [pair, octave * (1 - high), wood, 10 ** (loud / 20)];
          if (isNaN(levels[0])) to.forEach((x, n) => levels[n] = x);
          for (let j = 0; j < length; j++) along[j] = plucks[time + j - later & plucks.length - 1];
          const others = [f * 2 ** (apart / 1200), Math.min(0.45, 2 * f * 2 ** (-apart / 1200))];
          others.forEach((own, n) => {
            if (Math.max(to[n], levels[n]) < 1e-3) return;
            strings[n + 1](along, heard[n + 1], length, [own, buzz, light, second, placed(position), sharp]);
          });
          for (let j = 0; j < length; j++) {
            for (let n = 0; n < to.length; n++) levels[n] += (to[n] - levels[n]) * SMOOTH;
            const x = heard[0][j] + levels[0] * heard[1][j] + levels[1] * heard[2][j];
            output[j] = levels[3] * (x + levels[2] * (2 * body(x + thump[j]) - 0.4 * x));
            if (time < 8 * swell) output[j] *= 1 - Math.exp(-(time + j + 1) / swell);
          }
        } else {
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
        for (let j = 0; j < length; j++) {
          level += step;
          const now = Math.abs(output[j]);
          loudest += (now > loudest ? 0.05 : 2e-5) * (now - loudest);
          const x = 0.8 * output[j] / Math.max(1, loudest);
          const y = LOUDNESS * level * x * (27 + x * x) / (27 + 9 * x * x);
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
  var param2 = (name, defaultValue, minValue = 0, maxValue = 1, each = false) => ({
    name,
    defaultValue,
    minValue,
    maxValue,
    each
  });
  var resonator = defineWorklet(
    "resonator",
    [
      param2("frequency", 440, -1e5, 1e5, true),
      param2("detune", 0, -1e5, 1e5, true),
      param2("glide", 0, -1e5, 1e5, true),
      param2("structure", 0.5),
      param2("brightness", 0.5),
      param2("damping", 0.5),
      param2("position", 0.3),
      param2("level", 1)
    ],
    { createFilter, createModes, createString, tuneStrings, mixStrings, createBody, createResonator },
    `createResonator(sampleRate, options.start * sampleRate, options.model, { createFilter, createModes, createString, tuneStrings, mixStrings, createBody })`
  );

  // src/synths/resonators.ts
  var CONTROLS = ["structure", "brightness", "damping", "position"];
  var STRUCTURE = { modal: 0.78, string: 0.4, sympathetic: 0.4 };
  var POSITION = { modal: 0.3, string: 0.2, sympathetic: 0.3 };
  var RINGING = { modal: 16, string: 10, sympathetic: 4 };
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
      const param3 = (name) => source.parameters.get(name);
      const level = new GainNode(context, { gain: 0 });
      source.connect(level);
      getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, "linear");
      getPitchEnvelope(param3("detune"), v, time, held);
      const vibrato = getVibratoOscillator(param3("detune"), v, time);
      glide(param3("glide"), v, hz, time, v.duration);
      const orbit = `${model}:${v.orbit}`;
      const others = ringing.get(orbit) ?? [];
      const voice = { time, level: param3("level") };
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
            CONTROLS.map((name) => [partName(name), [partOf("gain", param3(name))]])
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

  // src/synths/strum.ts
  var number2 = (value) => Number(value) || 0;
  function installStrum(rt) {
    Pattern.prototype.strum = function(seconds) {
      const strokes = reify(seconds);
      return new Pattern((state) => {
        const { begin, end } = state.span;
        const cps2 = number2(state.controls?._cps) || 1;
        const time = (cycles) => begin.sub(begin).add(Math.round(cycles * 1e6)).div(1e6);
        const later = (value) => Math.min(1, Math.abs(number2(value)) * cps2);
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

  // src/synths/index.ts
  function installSynths(rt) {
    if (!globalThis.registerSound || !globalThis.registerControl) return;
    const glide = createGlide();
    globalThis.registerControl("glide");
    installDco(rt, glide);
    installResonators(rt, glide);
    installStrum(rt);
    const timeout = setTimeout(() => {
      const context = audioController()?.audioContext;
      if (!context?.audioWorklet) return;
      [dco, resonator].forEach((x) => x.prepare(context).catch((err) => console.warn("synths:", err)));
    });
    rt.onCleanup(() => {
      clearTimeout(timeout);
      Reflect.deleteProperty(Pattern.prototype, "glide");
    });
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
