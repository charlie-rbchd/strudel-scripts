// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  function watchNotes(see) {
    const register = globalThis.registerChainEffect;
    register?.("duration", ({ value, audioContext, start }) => void see(value, audioContext, start));
    return () => register?.("duration", () => void 0);
  }
  var repl = () => globalThis.strudelMirror?.repl;
  var scheduler = () => {
    const s = repl()?.scheduler;
    return s?.started ? s : void 0;
  };
  var cps = () => repl()?.scheduler?.cps ?? 0.5;
  var startOf = (cycle) => {
    const s = repl()?.scheduler;
    return s?.checkpoint && (cycle - s.checkpoint.cycles) / s.cps + s.checkpoint.seconds + s.latency;
  };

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

  // src/effects/grain-parts.ts
  function createEnvelope(rate, length, shape) {
    const sustain = Math.max(1 - 3 * shape, 0);
    let attack = Math.max((shape - 1 / 3) * 1.5, 0);
    if (attack < 0.5) attack = attack ** 3 * 4;
    const release = (1 - attack) * (1 - sustain);
    const smoothness = attack < 0.5 ? 2 * attack : 2 - 2 * attack;
    const steps = [
      1 / Math.max(length * attack, 5e-4 * rate * (1 + 3 * sustain)),
      1 / Math.max(length * sustain, 2),
      1 / Math.max(length * release, 0.01 * rate)
    ];
    let stage = 0;
    let phase = 0;
    return {
      isDone: () => stage > 2,
      next() {
        if (stage > 2) return 0;
        let level = 1;
        if (stage !== 1) {
          const t = stage ? 1 - phase : phase;
          const sharp = stage ? t * t * (t * t) : t;
          level = sharp + (t * t * (3 - 2 * t) - sharp) * smoothness;
        }
        phase += steps[stage];
        if (phase >= 1) {
          const over = (phase - 1) / steps[stage];
          stage++;
          phase = stage > 2 ? 0 : over * steps[stage];
        }
        return level;
      }
    };
  }
  function randomAround() {
    const u = Math.random();
    return u * (u * (4 * u - 6) + 4) - 1;
  }
  function randomPan(spread) {
    const pan = 0.5 + (Math.random() - 0.5) * Math.min(spread * Math.random(), 1);
    const side = 2 * Math.min(pan, 1 - pan);
    const [near, far] = [side * (2 - side), (1 - side) * (1 + side)];
    return pan < 0.5 ? [1, far, 0, near] : [near, 0, far, 1];
  }
  function createLimiter(decay, most) {
    let peak = 0.5;
    let slow = 0.5;
    return (left, right) => {
      const now = Math.min(40, Math.max(Math.abs(left), Math.abs(right)));
      peak += (now - peak) * (now > peak ? 0.1 : decay);
      slow += (peak - slow) * (peak > slow ? 0.5 : decay);
      return slow <= most ? 1 : most / slow;
    };
  }
  function createReverb(rate) {
    const MASK = 32767;
    const data = new Float32Array(MASK + 1);
    const LENGTHS = [150, 214, 319, 527, 2182, 2690, 4501, 2525, 2197, 6312];
    const BASES = LENGTHS.map((_, i) => LENGTHS.slice(0, i).reduce((sum2, length) => sum2 + length + 1, 0));
    const DIFFUSION = 0.625;
    const DAMPING = 0.6;
    let at = 0;
    let sum = 0;
    let before = 0;
    let [lp1, lp2] = [0, 0];
    let time = 0;
    let [slow, slower] = [0, 0];
    const pass = (line, amount) => {
      before = data[at + BASES[line] + LENGTHS[line] - 1 & MASK];
      sum += before * amount;
      data[at + BASES[line] & MASK] = sum;
      sum = sum * -amount + before;
    };
    const readAt = (line, delay, amount) => {
      const whole = Math.floor(delay);
      const a = data[at + BASES[line] + whole & MASK];
      const b = data[at + BASES[line] + whole + 1 & MASK];
      sum += (a + (b - a) * (delay - whole)) * amount;
    };
    return (out, mix, tail) => {
      at = at - 1 & MASK;
      if ((at & 31) === 0) {
        time += 32 / rate;
        slow = 0.5 + 0.5 * Math.cos(2 * Math.PI * 0.5 * time);
        slower = 0.5 + 0.5 * Math.cos(2 * Math.PI * 0.3 * time);
      }
      const input = 0.2 * (1 - 0.333 * tail);
      const send = mix * (2 - mix);
      const dry = (1 - mix) * (1 + mix);
      sum = 0;
      readAt(0, 10 + 80 * slow, 1);
      data[at + BASES[0] + 100 & MASK] = sum;
      sum = (out[0] + out[1]) * send * (2 - send) * input;
      for (let line = 0; line < 4; line++) pass(line, DIFFUSION);
      const diffused = sum;
      readAt(9, 6261 + 50 * slower, tail);
      sum = lp1 += DAMPING * (sum - lp1);
      pass(4, -DIFFUSION);
      pass(5, DIFFUSION);
      data[at + BASES[6] & MASK] = sum;
      out[0] = out[0] * dry + sum * 0.4 / input;
      sum = diffused;
      readAt(6, 4460 + 40 * slow, tail);
      sum = lp2 += DAMPING * (sum - lp2);
      pass(7, DIFFUSION);
      pass(8, -DIFFUSION);
      data[at + BASES[9] & MASK] = sum;
      out[1] = out[1] * dry + sum * 0.4 / input;
    };
  }

  // src/effects/grains.ts
  var SETTINGS = {
    grains: [0, 0, 1],
    // default, from, to
    graindensity: [16, 0, 256],
    // in a cycle
    grainjitter: [0, 0, 1],
    graintime: [0, 0, 1e3],
    // cycles
    grainsize: [0.25, -1e3, 1e3],
    // cycles
    grainpitch: [0, -48, 48],
    // semitones
    grainshape: [0.5, 0, 1],
    graintimerand: [0, 0, 1e3],
    // cycles
    grainpitchrand: [0, 0, 48],
    // semitones
    grainfeedback: [0, 0, 1],
    grainroom: [0, 0, 1],
    grainfreeze: [0, 0, 1]
  };
  var GRAIN_CONTROLS = Object.keys(SETTINGS);
  var clampGrain = (control, value) => {
    const [otherwise, from, to] = SETTINGS[control];
    const number = Number(value ?? otherwise);
    return Number.isFinite(number) ? Math.min(to, Math.max(from, number)) : otherwise;
  };
  var grainClock = () => {
    const cycle = 1 / cps();
    const many = 64 * cycle;
    return { cycle, origin: ((startOf(0) ?? 0) % many + many) % many };
  };
  function createGrains(rate, parts) {
    const MOST = 30;
    const LONGEST = 4 * rate;
    const SIZE = 2 ** Math.ceil(Math.log2(10 * rate));
    const EDGE = 256;
    const FARTHEST = SIZE - EDGE;
    const FADE2 = 1 / (5e-3 * rate);
    const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate));
    const LOWS = 1 - Math.exp(-2 * Math.PI * 40 / rate);
    const TAIL2 = 15 * rate;
    const tape2 = [new Float32Array(SIZE), new Float32Array(SIZE)];
    let head = 0;
    let recording = 1;
    let grains2 = [];
    let waiting = [];
    let slot = NaN;
    let since = Infinity;
    let [amount, feedback, room, open] = [0, 0, 0, 1];
    let isNew = true;
    const back = [0, 0];
    const lows = [0, 0];
    const both = [0, 0];
    const limitInput = parts.createLimiter(1 / rate, 0.95);
    const limitGrains = parts.createLimiter(1 / (4 * rate), 0.9);
    const reverb = parts.createReverb(rate);
    let quiet = TAIL2;
    const start = (p) => {
      const cycle = p.cycle * rate;
      const playing = grains2.filter(({ leaving }) => leaving === 1);
      if (playing.length >= MOST) playing.reduce((a, b) => b.left < a.left ? b : a).leaving -= FADE2;
      const count = Math.min(MOST, playing.length + 1);
      const spread = p.grainjitter + p.graintimerand + p.grainpitchrand / 24;
      const speed = 2 ** ((p.grainpitch + p.grainpitchrand * parts.randomAround()) / 12) * (p.grainsize < 0 ? -1 : 1);
      const closer = speed - (recording > 0 ? 1 : 0);
      let length = Math.min(LONGEST, Math.max(5e-3 * rate, Math.abs(p.grainsize) * cycle));
      if (closer) length = Math.min(length, (FARTHEST - EDGE) / Math.abs(closer));
      let delay = EDGE + (p.graintime + p.graintimerand * Math.random()) * cycle;
      delay = Math.min(delay, FARTHEST + Math.min(0, length * closer));
      delay = Math.max(delay, EDGE + Math.max(0, length * closer));
      grains2.push({
        delay,
        speed,
        left: length,
        envelope: parts.createEnvelope(rate, length, p.grainshape),
        pan: parts.randomPan(0.5 * count * Math.min(1, spread)),
        gain: 1 / Math.sqrt(count),
        leaving: 1
      });
    };
    const render = (grain) => {
      grain.delay += (recording > 0 ? 1 : 0) - grain.speed;
      grain.left--;
      const { delay, pan } = grain;
      if (delay < 0 || delay >= SIZE - 4) {
        grain.leaving = 0;
        return;
      }
      let level = grain.envelope.next() * grain.gain;
      const near = Math.min(delay, SIZE - 4 - delay) / EDGE;
      if (near < 1) level *= near * near * (3 - 2 * near);
      if (grain.leaving < 1) level *= grain.leaving = Math.max(0, grain.leaving - FADE2);
      const place = head - 1 - delay + SIZE;
      const whole = Math.floor(place);
      const part = place - whole;
      const read = (data) => {
        const a = data[whole - 1 & SIZE - 1];
        const b = data[whole & SIZE - 1];
        const c = data[whole + 1 & SIZE - 1];
        const d = data[whole + 2 & SIZE - 1];
        return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
      };
      const left = read(tape2[0]) * level;
      const right = read(tape2[1]) * level;
      both[0] += left * pan[0] + right * pan[1];
      both[1] += left * pan[2] + right * pan[3];
    };
    return function play(input, output, p, frame) {
      const cycle = p.cycle * rate;
      const isFrozen = p.grainfreeze > 0.5;
      const isOpen = !isFrozen || p.open > 0.5 ? 1 : 0;
      if (isNew) [amount, feedback, room] = [p.grains, p.grainfeedback, p.grainroom];
      isNew = false;
      const isOn = p.grains > 0 && p.graindensity > 0;
      const interval = cycle / p.graindensity;
      quiet = p.grainroom > 0 ? 0 : quiet + output[0].length;
      for (let i = 0; i < output[0].length; i++) {
        amount += (p.grains - amount) * SMOOTH;
        if (p.grains === 0 && amount < 1e-5) amount = 0;
        feedback += (p.grainfeedback - feedback) * SMOOTH;
        room += (p.grainroom - room) * SMOOTH;
        if (p.grainroom === 0 && room < 1e-5) room = 0;
        open += Math.min(FADE2, Math.max(-FADE2, isOpen - open));
        const left = input[0]?.[i] ?? 0;
        const right = (input[1] ?? input[0])?.[i] ?? 0;
        recording = Math.min(1, Math.max(0, recording + (isFrozen ? -FADE2 : FADE2)));
        if (recording > 0) {
          const around = feedback * feedback * 3;
          const [l, r] = [left + back[0] * around, right + back[1] * around];
          const level = limitInput(l, r) * recording;
          tape2[0][head] = l * level;
          tape2[1][head] = r * level;
          head = head + 1 & SIZE - 1;
        }
        since++;
        if (isOn) {
          const now = Math.floor((frame + i - p.origin * rate) / interval + 1e-6);
          if (now !== slot && since > 0.6 * interval) {
            if (!Number.isNaN(slot)) waiting.push(p.grainjitter * Math.random() * interval);
            since = 0;
          }
          slot = now;
        }
        if (waiting.length) {
          for (const wait of waiting) if (wait < 1) start(p);
          waiting = waiting.filter((wait) => wait >= 1).map((wait) => wait - 1);
        }
        both[0] = both[1] = 0;
        let isOver = false;
        for (const grain of grains2) {
          render(grain);
          isOver ||= grain.leaving <= 0 || grain.envelope.isDone();
        }
        if (isOver) grains2 = grains2.filter(({ leaving, envelope }) => leaving > 0 && !envelope.isDone());
        for (let c = 0; c < 2; c++) {
          lows[c] += (both[c] - lows[c]) * LOWS;
          back[c] = both[c] - lows[c];
        }
        const wet = 2 * amount * (2 - amount) * open * limitGrains(both[0], both[1]);
        const dry = (1 - amount) * (1 + amount);
        both[0] = left * dry + both[0] * wet;
        both[1] = right * dry + both[1] * wet;
        if (quiet < TAIL2) reverb(both, room * room * 0.9, 0.3 + 0.6 * room ** 3);
        output[0][i] = both[0];
        if (output[1]) output[1][i] = both[1];
      }
    };
  }
  var param = (name, [defaultValue, minValue, maxValue]) => ({
    name,
    defaultValue,
    minValue,
    maxValue
  });
  var grains = defineWorklet(
    "grains",
    [
      ...GRAIN_CONTROLS.map((name) => param(name, SETTINGS[name])),
      param("cycle", [2, 0.01, 1e3]),
      param("origin", [0, 0, 1e5]),
      param("open", [1, 0, 1])
    ],
    { createEnvelope, createLimiter, createReverb, randomAround, randomPan, createGrains },
    `createGrains(sampleRate, { createEnvelope, createLimiter, createReverb, randomAround, randomPan })`
  );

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
    const FADE2 = 1 / (0.01 * rate);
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

  // src/shared/extensions.ts
  var all = () => globalThis.__extensions ??= /* @__PURE__ */ new Map();
  function extend(name, extension) {
    all().set(name, extension);
    return () => {
      if (all().get(name) === extension) all().delete(name);
    };
  }

  // src/effects/track-grains.ts
  var FADE = 0.01;
  var IDLE = 30;
  function installTrackGrains(rt, isReady) {
    const inserts = globalThis.__grains ??= /* @__PURE__ */ new Map();
    const param2 = (insert, name) => insert?.node.parameters.get(name);
    const connect = (from, insert) => insert.input.forEach((node) => from.connect(node));
    const add = (orbit, context) => {
      const stereo = { channelCount: 2, channelCountMode: "explicit" };
      const node = grains.create(context, { ...stereo, outputChannelCount: [2] });
      const around = new GainNode(context, stereo);
      const out = new GainNode(context, { ...stereo, gain: 0 });
      const awake = new ConstantSourceNode(context, { offset: 0 });
      awake.connect(node);
      awake.start();
      const insert = { context, input: [node, around], node, around, out, awake, since: null, isStopped: false };
      const last = orbit.djfNode ?? orbit.summingNode;
      last.disconnect(orbit.output);
      connect(last, insert);
      node.connect(out).connect(orbit.output);
      around.connect(orbit.output);
      fade(insert, 1, context.currentTime + 0.02);
      if (orbit.getDjf) {
        insert.own = orbit.getDjf;
        orbit.getDjf = function(...args) {
          const isNew = !orbit.djfNode;
          const djf = insert.own.apply(orbit, args);
          if (isNew) {
            djf.disconnect(orbit.output);
            connect(djf, insert);
          }
          return djf;
        };
      }
      inserts.set(orbit, insert);
      return insert;
    };
    const fade = ({ around, out }, to, at) => {
      for (const [gain, value] of [
        [out.gain, to],
        [around.gain, 1 - to]
      ]) {
        gain.setValueAtTime(1 - value, at);
        gain.linearRampToValueAtTime(value, at + FADE);
      }
    };
    const remove = (orbit, insert) => {
      inserts.delete(orbit);
      const { input, node, around, out, awake, own } = insert;
      const last = orbit.djfNode ?? orbit.summingNode;
      if (own) orbit.getDjf = own;
      try {
        last.connect(orbit.output);
        input.forEach((node2) => last.disconnect(node2));
      } catch (_) {
      }
      awake.stop();
      [awake, node, around, out].forEach((node2) => node2.disconnect());
    };
    const see = (v, context, start) => {
      if (context instanceof OfflineAudioContext) return;
      const orbit = audioController()?.nodes[v.orbit ?? 1];
      if (!orbit) return;
      let insert = inserts.get(orbit);
      const isOn = v.grains !== void 0;
      if (!insert && (!isOn || !isReady(context))) return;
      insert ??= add(orbit, context);
      const set = (name, value) => param2(insert, name)?.setValueAtTime(value, start);
      insert.isStopped = false;
      if (!isOn) {
        insert.since ??= start;
        set("grains", 0);
        set("grainroom", 0);
        set("grainfreeze", 0);
        return;
      }
      insert.since = null;
      GRAIN_CONTROLS.forEach((name) => set(name, clampGrain(name, v[name])));
      Object.entries(grainClock()).forEach(([name, value]) => set(name, value));
    };
    rt.onCleanup(watchNotes(see));
    const timer = setInterval(() => {
      if (!inserts.size) return;
      const orbits = new Set(Object.values(audioController()?.nodes ?? {}));
      const isPlaying = !!scheduler();
      inserts.forEach((insert, orbit) => {
        const now = insert.context.currentTime;
        if (!orbits.has(orbit) || insert.since !== null && now > insert.since + IDLE) remove(orbit, insert);
        else if (!isPlaying && !insert.isStopped) {
          insert.isStopped = true;
          for (const name of ["grainfreeze", "grainfeedback"])
            param2(insert, name)?.cancelScheduledValues(now).setValueAtTime(0, now);
        }
      });
    }, 100);
    const live = (name) => ({
      scale: (value) => clampGrain(name, value),
      params: (orbit) => [param2(inserts.get(orbit), name)],
      resets: () => true
    });
    rt.onCleanup(
      extend("grains", {
        live: Object.fromEntries(GRAIN_CONTROLS.map((name) => [name, live(name)])),
        muted(orbit, isMuted, at) {
          const insert = inserts.get(audioController()?.nodes[orbit]);
          if (!insert || insert.isMuted === isMuted) return;
          insert.isMuted = isMuted;
          param2(insert, "open")?.setValueAtTime(isMuted ? 0 : 1, Math.max(at ?? 0, insert.context.currentTime));
        }
      })
    );
    rt.onCleanup(() => {
      clearInterval(timer);
      if (rt.reinstalling) return;
      inserts.forEach((insert, orbit) => remove(orbit, insert));
      Reflect.deleteProperty(globalThis, "__grains");
    });
  }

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
    const all2 = [...names, ...GRAIN_CONTROLS];
    all2.forEach((name) => globalThis.registerControl(name));
    const loaded = /* @__PURE__ */ new WeakMap();
    const prepare = (context) => {
      if (loaded.has(context)) return;
      loaded.set(context, "loading");
      Promise.all([...EFFECTS, grains].map((effect) => effect.prepare(context))).then(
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
    installTrackGrains(rt, (context) => {
      prepare(context);
      return loaded.get(context) === "ready";
    });
    const timer = setTimeout(() => {
      const context = audioController()?.audioContext;
      if (context?.audioWorklet) prepare(context);
    });
    rt.onCleanup(() => {
      clearTimeout(timer);
      names.forEach((name) => {
        register(name, () => void 0);
      });
      all2.forEach((name) => {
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
/*!
 * The envelope, panning, randomness, limiter and reverb of the grains are ported to TypeScript from Beads:
 * https://github.com/pichenettes/eurorack/tree/master/beads
 *
 * Copyright 2014, 2017 Emilie Gillet (emilie.o.gillet@gmail.com)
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
