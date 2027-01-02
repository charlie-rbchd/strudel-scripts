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

  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();

  // src/shared/worklet.ts
  var BY_MOD = [0, -1e9, 1e9, "each"];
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

  // src/effects/level.ts
  function createLevel(rate) {
    const SMOOTH = 1 - Math.exp(-1 / (5e-3 * rate));
    let now = -1;
    return function play(input, output, { level: level2, levelby: by = [0] }) {
      if (now < 0 || input.every((side) => side.every((x) => x === 0))) now = level2;
      const from = now;
      output.forEach((side, c) => {
        const x = input[c] ?? input[0];
        now = from;
        for (let i = 0; i < side.length; i++) {
          now += (level2 - now) * SMOOTH;
          side[i] = (x?.[i] ?? 0) * (now + by[by.length > 1 ? i : 0]);
        }
      });
      if (Math.abs(level2 - now) < 1e-5) now = level2;
    };
  }
  var level = defineWorklet(
    "level",
    { level: [1, 0, 10], levelby: BY_MOD },
    { createLevel },
    `createLevel(sampleRate)`
  );

  // src/strudel-fixes.ts
  var TIMED = [
    "pulse-oscillator",
    "byte-beat-processor",
    "goabd-freq-env-processor",
    "lfo-processor",
    "envelope-processor"
  ];
  var LATER = 1e9;
  var RESIZED = 250;
  function fixHydraSize(rt) {
    let timer;
    rt.listen("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const canvas = document.querySelector("#hydra-canvas");
        if (canvas) globalThis.setResolution?.(canvas.width, canvas.height);
      }, RESIZED);
    });
    rt.onCleanup(() => clearTimeout(timer));
  }
  function fixReusedFilters(rt) {
    const context = BaseAudioContext.prototype;
    const { createBiquadFilter } = context;
    let last;
    const create = function() {
      const mark = last && Object.getOwnPropertySymbols(last).find((s) => s.description === "nodePoolKey");
      if (mark) {
        Object.defineProperty(BiquadFilterNode.prototype, mark, { configurable: true, get: () => void 0, set() {
        } });
        rt.onCleanup(() => Reflect.deleteProperty(BiquadFilterNode.prototype, mark));
        Reflect.deleteProperty(last, mark);
        restore();
      }
      return last = createBiquadFilter.call(this);
    };
    const restore = () => {
      if (context.createBiquadFilter === create) context.createBiquadFilter = createBiquadFilter;
    };
    context.createBiquadFilter = create;
    rt.onCleanup(restore);
  }
  function fixBrokenDelay(rt) {
    const context = BaseAudioContext.prototype;
    const { createFeedbackDelay } = context;
    if (!createFeedbackDelay) return;
    const isReady = preload(rt, "strudel-fixes", [level]);
    const create = function(...settings) {
      const delay = createFeedbackDelay.apply(this, settings);
      const { feedbackGain, disconnect } = delay;
      if (feedbackGain && isReady(this)) {
        const clean = level.create(this);
        feedbackGain.disconnect();
        feedbackGain.connect(clean).connect(delay);
        delay.disconnect = (...to) => {
          Reflect.apply(disconnect, delay, to);
          if (!to.length) clean.disconnect();
        };
      }
      return delay;
    };
    context.createFeedbackDelay = create;
    rt.onCleanup(() => {
      if (context.createFeedbackDelay === create) context.createFeedbackDelay = createFeedbackDelay;
    });
  }
  function installStrudelFixes(rt) {
    fixHydraSize(rt);
    fixReusedFilters(rt);
    fixBrokenDelay(rt);
    const Original = globalThis.AudioWorkletNode;
    const Fixed = new Proxy(Original, {
      construct(target, [context, name, options], newTarget) {
        const parameterData = { begin: LATER, end: LATER, ...options?.parameterData };
        const args = [context, name, TIMED.includes(name) ? { ...options, parameterData } : options];
        return Reflect.construct(target, args, newTarget);
      }
    });
    globalThis.AudioWorkletNode = Fixed;
    return () => {
      if (globalThis.AudioWorkletNode === Fixed) globalThis.AudioWorkletNode = Original;
    };
  }

  // src/entries/strudel-fixes.ts
  installFeature("strudelFixes", installStrudelFixes);
})();
// mini-on
