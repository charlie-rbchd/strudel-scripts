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
  function installStrudelFixes(rt) {
    fixHydraSize(rt);
    fixReusedFilters(rt);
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
