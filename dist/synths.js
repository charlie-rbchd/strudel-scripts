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
    const isAt = (param2, value) => Math.abs(param2.value - value) <= 1e-6 * Math.abs(value) + 1e-9;
    if (!isAt(min, offset.value * depth.value) || !isAt(max, (offset.value + 1) * depth.value)) return;
    const free = () => {
      min.value = -1e9;
      max.value = 1e9;
    };
    lfos.set(depth, free);
    lfos.set(offset, free);
  }
  var freeLfo = (param2) => lfos.get(param2)?.();
  var partOf = (name, param2) => ({ parameters: /* @__PURE__ */ new Map([[name, param2]]) });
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
  static parameterDescriptors = ${JSON.stringify(params.map(({ each, ...param2 }) => ({ ...param2, automationRate: each ? "a-rate" : "k-rate" })))}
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
      const param2 = (name) => source.parameters.get(name);
      const level = new GainNode(context, { gain: 0 });
      source.connect(level);
      getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, "linear");
      getPitchEnvelope(param2("detune"), v, time, held);
      glide(param2("glide"), v, hz, time);
      const vibrato = getVibratoOscillator(param2("detune"), v, time);
      const fm = applyFM(param2("frequency"), v, time);
      const lfos2 = {
        pw_lfo: applyParameterModulators(
          context,
          param2("pulsewidth"),
          time,
          end,
          { offset: number(v.pw, 0.5), values: [], holdEnd: held, defaultValues: [] },
          { frequency: v.pwrate, depth: v.pwsweep, defaultDepth: 0.3 }
        ),
        warp_lfo: applyParameterModulators(
          context,
          param2("warp"),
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
        [partOf("gain", param2(name))]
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
    return (param2, v, hz, time) => {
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
      const seconds = Number(v.glide) || 0;
      const note = { hz, cents: 0, speed: seconds / 5 };
      if (from && seconds > 0 && hz > 0) {
        const left = from.cents ? from.cents * Math.exp(-(time - last.time) / from.speed) : 0;
        note.cents = 1200 * Math.log2(from.hz / hz) + left;
        param2.setValueAtTime(note.cents, time);
        param2.setTargetAtTime(0, time, note.speed);
      }
      chord.notes.push(note);
    };
  }

  // src/synths/index.ts
  function installSynths(rt) {
    if (!globalThis.registerSound || !globalThis.registerControl) return;
    const glide = createGlide();
    globalThis.registerControl("glide");
    installDco(rt, glide);
    const timeout = setTimeout(() => {
      const context = audioController()?.audioContext;
      if (!context?.audioWorklet) return;
      dco.prepare(context).catch((err) => console.warn("synths:", err));
    });
    rt.onCleanup(() => {
      clearTimeout(timeout);
      Reflect.deleteProperty(Pattern.prototype, "glide");
    });
  }

  // src/entries/synths.ts
  installFeature("synths", installSynths);
})();
// mini-on
