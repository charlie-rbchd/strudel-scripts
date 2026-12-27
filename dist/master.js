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
  var EFFECTS = [
    gain("gain"),
    filter("lowpass", "cutoff", "resonance"),
    filter("highpass", "hcutoff", "hresonance"),
    filter("bandpass", "bandf", "bandq"),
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
    {
      on: "djf",
      controls: { djf: { param: "value", def: 0.5 } },
      make: (context) => new AudioWorkletNode(context, "djf-processor")
    }
  ];
  var KNOWN = new Set(EFFECTS.flatMap(({ is, controls }) => [...Object.keys(controls), ...is ? [is] : []]));
  var isOn = (v) => (effect) => v[effect.on] !== void 0;
  var kindOf = (v) => EFFECTS.filter(isOn(v)).map(({ on, is }) => on + (is ? ":" + (v[is] ?? "") : "")).join();
  var unknownIn = (v) => Object.keys(v).filter((control) => !KNOWN.has(control));
  var SMOOTH = 0.01;
  function createChain(context, v) {
    const stereo = { channelCount: 2, channelCountMode: "explicit" };
    const effects = EFFECTS.filter(isOn(v)).map((effect) => ({ ...effect, node: effect.make(context, v) }));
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
        for (const [control, { param: name, def, curved }] of Object.entries(controls)) {
          const param = params[name];
          const given = Number(v2[control] ?? def);
          if (!param || !Number.isFinite(given)) continue;
          const curve = curved ? globalThis.applyGainCurve ?? ((x) => x) : (x) => x;
          const value = Math.min(param.maxValue, Math.max(param.minValue, curve(given)));
          if (value === last.get(param)) continue;
          if (last.has(param)) param.setTargetAtTime(value, at, SMOOTH);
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
          const next = createChain(context, v);
          const old = chain;
          add(next);
          const start = Math.max(at, context.currentTime + 0.01);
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
  function installMaster(rt) {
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
      const effects = change(M.declared ?? signal(() => ({})));
      if (!(effects instanceof Pattern))
        throw new Error("master needs a function that returns its pattern: x => x.lpf(800)");
      M.declared = effects;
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
      if (!M.route && M.effects) M.route = createRoute(mix, output, ctrl.audioContext.destination.channelCount);
      return M.route;
    };
    const set = (route, v, at) => {
      const unknown = unknownIn(v);
      if (unknown.length) warn(`${unknown.join(", ")} can't be used on the whole mix`);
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
        for (const { value, part } of M.effects.queryArc(begin + i * span, begin + (i + 1) * span, { heard: true }))
          if (isControls(value)) set(route, value, Math.max(now, s ? heardAt(s, part.begin.valueOf()) : now));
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
      Reflect.deleteProperty(globalThis, "__master");
    });
  }

  // src/entries/master.ts
  installFeature("master", installMaster);
})();
// mini-on
