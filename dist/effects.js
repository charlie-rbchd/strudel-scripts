// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();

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
    const [DRY, WET] = [0.863, 1.257].map((gain) => gain / Math.hypot(0.863, 1.257));
    const FADE = 1 / (0.01 * rate);
    const w = 2 * Math.PI * 12e3 / rate;
    const alpha = Math.sin(w) / Math.SQRT2;
    const [b0, a1, a2] = [(1 - Math.cos(w)) / 2, -2 * Math.cos(w), 1 - alpha].map((x) => x / (1 + alpha));
    const filter = () => {
      let [s1, s2] = [0, 0];
      return (x) => {
        const y = b0 * x + s1;
        s1 = 2 * b0 * x - a1 * y + s2;
        s2 = b0 * x - a2 * y;
        return y;
      };
    };
    const before = filter();
    const after = [filter(), filter()];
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
        if (mode === next) wet = Math.min(1, wet + FADE);
        else if ((wet = Math.max(0, wet - FADE)) === 0) mode = next;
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

  // src/effects/index.ts
  var EFFECTS = [
    {
      controls: ["wow", "flutter"],
      prepare: tape.prepare,
      make: (context, { wow = 0, flutter = 0 }) => Number(wow) > 0 || Number(flutter) > 0 ? tape.create(context, { parameterData: { wow: Number(wow), flutter: Number(flutter) } }) : void 0
    },
    {
      controls: ["juno"],
      prepare: juno.prepare,
      make: (context, { juno: mode }) => Number(mode) > 0 ? juno.create(context, {
        channelCount: 2,
        channelCountMode: "explicit",
        outputChannelCount: [2],
        parameterData: { mode: Number(mode) }
      }) : void 0
    }
  ];
  function installEffects(rt) {
    const register = globalThis.registerChainEffect;
    if (!register || !globalThis.registerControl) return;
    const names = EFFECTS.flatMap(({ controls }) => controls);
    names.forEach((name) => globalThis.registerControl(name));
    const loaded = /* @__PURE__ */ new WeakMap();
    const prepare = (context) => {
      if (loaded.has(context)) return;
      loaded.set(context, "loading");
      Promise.all(EFFECTS.map((effect) => effect.prepare(context))).then(
        () => loaded.set(context, "ready"),
        (err) => console.warn("effects:", err)
      );
    };
    for (const { controls, make } of EFFECTS)
      for (const name of controls)
        register(name, ({ audioContext, fx }) => {
          const v = fx;
          if (controls.find((control) => v[control] !== void 0) !== name) return;
          prepare(audioContext);
          return loaded.get(audioContext) === "ready" ? make(audioContext, v) : void 0;
        });
    const timer = setTimeout(() => {
      const context = audioController()?.audioContext;
      if (context?.audioWorklet) prepare(context);
    });
    rt.onCleanup(() => {
      clearTimeout(timer);
      names.forEach((name) => {
        register(name, () => void 0);
        Reflect.deleteProperty(Pattern.prototype, name);
      });
    });
  }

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

  // src/entries/effects.ts
  installFeature("effects", installEffects);
})();
// mini-on
