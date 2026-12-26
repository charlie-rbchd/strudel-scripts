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
  function extend(name, extension) {
    all().set(name, extension);
    return () => {
      if (all().get(name) === extension) all().delete(name);
    };
  }

  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  var registerSound = (name, trigger, data) => globalThis.registerSound?.(name, trigger, data);

  // src/live-input/prefs.ts
  var KEY = "live-input";
  var read = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") ?? {};
    } catch (e) {
      return {};
    }
  };
  function loadPrefs() {
    const old = read("mixer-prefs");
    const { on = old.mic, boost = old.micBoost, gate, device } = read(KEY);
    return {
      on: on === true,
      boost: typeof boost === "number" ? boost : 0,
      gate: typeof gate === "number" ? gate : void 0,
      device: typeof device === "string" ? device : void 0
    };
  }
  function savePrefs({ on, boost, gate, device }) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ on, boost, gate, device }));
    } catch (e) {
    }
  }

  // src/live-input/corrector.ts
  function createListener(rate) {
    const SIZE = 1 << 14;
    const MASK = SIZE - 1;
    const HOP = 128;
    const LOWEST = 65;
    const HIGHEST = 1100;
    const SUNG = 0.015;
    const heard = Array.from({ length: 128 }, () => ({
      pitch: 0,
      // the MIDI note, or 0 without one
      found: false,
      // whether this look found it. The pitch stays for a moment when one doesn't.
      period: rate / 200,
      // in samples. Without a pitch, that of the latest one.
      pulse: 0,
      // where the latest pulse was
      vibrato: 0
      // semitones from the middle of the vibrato
    }));
    let count = 0;
    const ago = (looks2) => heard[count - 1 - looks2 & heard.length - 1];
    const recent = new Float32Array(SIZE);
    const coarse = new Float32Array(SIZE);
    const step = Math.max(1, Math.round(rate / 12e3));
    const match = new Float32Array(Math.ceil(rate / step / LOWEST) + 3);
    let sum = 0;
    let time = 0;
    let period = rate / 200;
    let pitch = 0;
    let quiet = 0;
    let sung = 0;
    let lastSung = -Infinity;
    let mark = 0;
    const trail = new Float32Array(512);
    let looks = 0;
    let turns = [0, 0, 0];
    let direction = 1;
    let extreme = 0;
    let extremeAt = 0;
    let turnedAt = 0;
    let swing = 0;
    let swungBefore = 0;
    let wobble = 0;
    let sure = 0;
    function hear(input) {
      for (let i = 0; i < input.length; i++) {
        recent[time & MASK] = input[i];
        sum += input[i];
        time++;
        if (time % step === 0) {
          coarse[time / step & MASK] = sum / step;
          sum = 0;
        }
      }
      look();
    }
    function look() {
      const found = findPeriod();
      count++;
      const now = ago(0);
      if (found) {
        const starts = !pitch;
        quiet = 0;
        period = found;
        pitch = 69 + 12 * Math.log2(rate / found / 440);
        if (++sung * HOP >= SUNG * rate) lastSung = time;
        follow(starts);
        now.vibrato = findVibrato(starts);
      } else if (++quiet > 2) pitch = sung = 0;
      mark += Math.floor((time - mark) / period) * period;
      now.found = found > 0;
      now.pitch = pitch;
      now.period = period;
      now.pulse = mark;
    }
    function alike(signal2, end, lag, length) {
      let [product, energy] = [0, 1e-9];
      for (let i = 1; i <= length; i++) {
        const a = signal2[end - i & MASK];
        const b = signal2[end - i - lag & MASK];
        product += a * b;
        energy += a * a + b * b;
      }
      return 2 * product / energy;
    }
    function top(a, b, c) {
      const curve = a - 2 * b + c;
      return curve < 0 ? 0.5 * (a - c) / curve : 0;
    }
    function findPeriod() {
      const end = Math.floor(time / step) + 1;
      const shortest = Math.floor(rate / step / HIGHEST);
      const longest = match.length - 2;
      let energy = 0;
      for (let i = 1; i <= longest; i++) energy += coarse[end - i & MASK] ** 2;
      if (energy / longest < 1e-6) return 0;
      const least = Math.round(rate / step * 6e-3);
      let highest = 0;
      let below = false;
      for (let lag2 = 1; lag2 <= longest + 1; lag2++) {
        const m = alike(coarse, end, lag2, Math.max(least, lag2));
        match[lag2] = m;
        if (m < 0.3) below = true;
        if (!below) match[lag2] = 0;
        else if (lag2 >= shortest && m > highest) highest = m;
      }
      if (highest < 0.75) return 0;
      let lag = shortest;
      while (lag <= longest && !(match[lag] > highest * 0.92 && match[lag] >= match[lag - 1] && match[lag] >= match[lag + 1]))
        lag++;
      if (lag > longest) return 0;
      const guess = Math.round((lag + top(match[lag - 1], match[lag], match[lag + 1])) * step);
      const length = Math.max(least * step, guess);
      let best = guess;
      let [before, at, after] = [0, -1, 0];
      let previous = alike(recent, time, guess - step - 1, length);
      let current = alike(recent, time, guess - step, length);
      for (let l = guess - step; l <= guess + step; l++) {
        const following = alike(recent, time, l + 1, length);
        if (current > at) [best, before, at, after] = [l, previous, current, following];
        previous = current;
        current = following;
      }
      return best + top(before, at, after);
    }
    function follow(atOnce) {
      let [re, im, energy] = [0, 0, 1e-9];
      const start = time - Math.round(period);
      for (let i = start; i < time; i++) {
        const e = recent[i & MASK] ** 2;
        re += e * Math.cos(2 * Math.PI * (i - start) / period);
        im += e * Math.sin(2 * Math.PI * (i - start) / period);
        energy += e;
      }
      const clear = Math.hypot(re, im) / energy;
      if (clear < 0.05) return;
      const off = start + Math.atan2(im, re) / (2 * Math.PI) * period - mark;
      mark += (off - Math.round(off / period) * period) * (atOnce ? 1 : 0.1 * clear);
    }
    const similar = (a, b) => a < 2 * b && b < 2 * a;
    function findVibrato(starts) {
      const second = rate / HOP;
      if (starts) {
        extreme = turnedAt = pitch;
        wobble = sure = swing = 0;
        turns = [-second, -second, -second];
        looks = extremeAt = 0;
      }
      trail[looks % trail.length] = pitch;
      if ((pitch - extreme) * direction >= 0) {
        extreme = pitch;
        extremeAt = looks;
      } else if (Math.abs(pitch - extreme) > 0.05) {
        swungBefore = swing;
        swing = Math.abs(extreme - turnedAt);
        turnedAt = extreme;
        turns = [turns[1], turns[2], extremeAt];
        direction = -direction;
        extreme = pitch;
        extremeAt = looks;
      }
      const [a, b, c] = turns;
      const [shortest, longest] = [second / 18, second / 7];
      let regular = Math.min(b - a, c - b) >= shortest && Math.max(b - a, c - b, (looks - c) / 1.3) <= longest;
      regular &&= similar(b - a, c - b) && similar(swing, swungBefore);
      if (regular) {
        let sum2 = 0;
        for (let i = 0; i < c - a; i++) sum2 += trail[(looks - i + trail.length) % trail.length];
        const off = pitch - sum2 / (c - a);
        if (Math.abs(off) < swing * 0.75 + 0.1) wobble = off;
        else {
          regular = false;
          turns = [-second, -second, -second];
        }
      }
      looks++;
      sure += ((regular ? 1 : 0) - sure) * (1 - Math.exp(-HOP / rate / 0.03));
      return sure * wobble;
    }
    function read2(at) {
      const i = Math.floor(at);
      const t = at - i;
      const a = recent[i - 1 & MASK];
      const b = recent[i & MASK];
      const c = recent[i + 1 & MASK];
      const d = recent[i + 2 & MASK];
      return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    }
    return { hear, ago, read: read2, time: () => time, lastSung: () => lastSung };
  }
  function createSinger(rate, { ago, time, lastSung, read: read2 }, { seed = 0, behind = 0 } = {}) {
    const HOP = 128;
    const HOLD = 0.08;
    const LATEST = 0.035;
    const DRIFT = 0.15;
    const SOFTER = 0.5;
    const SOFT = 1 - Math.exp(-2 * Math.PI * 600 / rate);
    const [opening, closing] = [4e-3, 0.025].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    let voice = ago(0);
    let waits = 0;
    let hadPitch = false;
    let goal = 0;
    let held = 0;
    let shift = 0;
    let bent = 0;
    let interval = 0;
    let transposed = 0;
    let drift = 0;
    let ratio = 1;
    let level = 1;
    let softness = 1;
    let low = 0;
    let next = 0;
    const grains = Array.from({ length: 16 }, () => ({
      from: 0,
      at: 0,
      half: 1,
      ratio: 1,
      gain: 0,
      back: 0,
      blend: 0,
      on: false
    }));
    function sing(output, settings) {
      setWait(Math.round(LATEST * behind * settings.drift * rate / HOP));
      adjust(settings);
      const now = time() - waits * HOP;
      const start = now - output.length;
      const wanted = now - lastSung() < HOLD * rate ? 1 : settings.breath;
      const speed = wanted > level ? opening : closing;
      for (let i = 0; i < output.length; i++) {
        level += (wanted - level) * speed;
        output[i] = play(start + i) * level;
      }
    }
    function setWait(looks) {
      const longer = Math.min(64, Math.max(0, looks)) - waits;
      if (!longer) return;
      waits += longer;
      next -= longer * HOP;
      for (const grain of grains) grain.at -= longer * HOP;
    }
    function noteFor(pitch, { scale, target }) {
      if (target >= 0) return target + 12 * Math.round((pitch - target) / 12);
      let closest = 0;
      let distance = Infinity;
      for (let note = Math.floor(pitch) - 6; note <= pitch + 7; note++) {
        if (!(scale >> (note % 12 + 12) % 12 & 1)) continue;
        const d = Math.abs(note - pitch) - (note === goal ? 0.15 : 0);
        if (d < distance) [closest, distance] = [note, d];
      }
      return closest || pitch;
    }
    function stepsFrom(note, { scale, harmony }) {
      let left = Math.abs(Math.round(harmony));
      let moved = 0;
      while (left > 0 && Math.abs(moved) < 12) {
        moved += Math.sign(harmony);
        if (scale >> ((Math.round(note) + moved) % 12 + 12) % 12 & 1) left--;
      }
      return moved;
    }
    function adjust(settings) {
      const smooth = 1 - Math.exp(-HOP / rate / 0.01);
      ratio += (2 ** (settings.formant / 12) - ratio) * smooth;
      const t = 2 * Math.PI * (time() / rate + seed * 5.3);
      drift = settings.drift * DRIFT * (0.6 * Math.sin(0.83 * t) + 0.4 * Math.sin(2.17 * t));
      softness = 10 ** (-SOFTER * Math.max(0, interval + transposed) / 20);
      voice = ago(waits);
      for (let i = waits - 1; !voice.pitch && i >= 0; i--) voice = ago(i);
      const { pitch, found, vibrato } = voice;
      const starts = found && !hadPitch;
      hadPitch = pitch > 0;
      if (!pitch) {
        goal = 0;
        shift *= 0.7;
        bent *= 0.7;
        interval *= 0.7;
        transposed *= 0.7;
      }
      if (!found) return;
      transposed += (settings.transpose - transposed) * (starts ? 1 : smooth);
      bent = settings.vibrato < 0 ? 0 : vibrato * (settings.vibrato - 1);
      const middle = settings.vibrato < 0 ? pitch : pitch - vibrato;
      const note = noteFor(middle, settings);
      held = note === goal ? held + HOP / rate : 0;
      goal = note;
      const near = 1 / (1 + (Math.abs(goal - middle) * settings.flex / 0.15) ** 4);
      const wanted = (goal - middle) * settings.amount * near;
      const along = starts || settings.speed <= 0 ? 1 : 1 - Math.exp(-3 * HOP / rate / settings.speed);
      interval += (stepsFrom(goal, settings) - interval) * along;
      const speed = settings.speed + 0.3 * settings.humanize * Math.min(1, Math.max(0, (held - 0.1) / 0.3));
      shift += (wanted - shift) * (speed > 0 ? 1 - Math.exp(-3 * HOP / rate / speed) : 1);
    }
    function play(now) {
      const { period, pulse } = voice;
      while (next - period / ratio <= now) {
        const half = period / ratio;
        if (now - (next - half) > half * 0.05 + 1) next = now + half;
        const at = next - half;
        const apart = period / 2 ** ((shift + bent + interval + transposed + drift) / 12);
        const latest = at - 3 - 2 * Math.max(0, period - half) + period;
        const mark = pulse + Math.floor((latest - pulse) / period) * period;
        const grain = grains.find((g) => !g.on);
        if (grain) {
          grain.on = true;
          grain.from = mark - period;
          grain.at = at;
          grain.half = half;
          grain.ratio = ratio;
          grain.blend = Math.min(1, Math.max(0, 2 * (period / apart - 1))) * (1 - (latest - mark) / period);
          grain.back = period;
          grain.gain = Math.sqrt(apart / half);
        }
        next += apart;
      }
      let sum = 0;
      for (const grain of grains) {
        if (!grain.on) continue;
        const t = now - grain.at;
        if (t >= 2 * grain.half) {
          grain.on = false;
          continue;
        }
        const from = grain.from + t * grain.ratio;
        let x = read2(from);
        if (grain.blend) x += (read2(from - grain.back) - x) * grain.blend;
        sum += grain.gain * 0.5 * (1 - Math.cos(Math.PI * t / grain.half)) * x;
      }
      low += (sum - low) * SOFT;
      return low + (sum - low) * softness;
    }
    return { sing, goal: () => goal };
  }

  // src/live-input/gate.ts
  function createGate(rate) {
    const HOLD = 0.08 * rate;
    const [opening, closing, smooth] = [4e-3, 0.025, 0.01].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    let energy = 0;
    let left = 0;
    let gain = 1;
    return function pass(input, output, level) {
      const least = level > -100 ? 10 ** (level / 10) : 0;
      for (let i = 0; i < input[0].length; i++) {
        let loudest = 0;
        for (const channel of input) loudest = Math.max(loudest, channel[i] ** 2);
        energy += (loudest - energy) * smooth;
        if (energy >= (left > 0 ? least / 4 : least)) left = HOLD;
        else if (left > 0) left--;
        const wanted = left > 0 ? 1 : 0;
        gain += (wanted - gain) * (wanted > gain ? opening : closing);
        for (let c = 0; c < output.length; c++) output[c][i] = (input[c] ?? input[0])[i] * gain;
      }
    };
  }

  // src/live-input/tuner.ts
  var CONTROLS = [
    "tuneamount",
    "tunescale",
    "tunespeed",
    "tunehumanize",
    "tuneflex",
    "tunevibrato",
    "tunebreath",
    "tuneharmony",
    "tunetranspose",
    "tunedrift",
    "formant"
  ];
  var ANY_NOTE = 4095;
  var NAMES = {
    amount: 0,
    speed: 0,
    humanize: 0,
    flex: 0,
    vibrato: -1,
    breath: 1,
    harmony: 0,
    scale: ANY_NOTE,
    target: -1,
    transpose: 0,
    drift: 0,
    formant: 0
  };
  var NO_GATE = -100;
  var CODE = `
const createListener = ${createListener.toString()}
const createSinger = ${createSinger.toString()}
const createGate = ${createGate.toString()}
const listener = createListener(sampleRate)
let heard = -1
registerProcessor(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(
    Object.entries(NAMES).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: "k-rate" }))
  )}
  constructor({ processorOptions }) {
    super()
    this.isEar = processorOptions?.isEar
    this.note = 0
    this.singer = createSinger(sampleRate, listener, processorOptions)
    this.settings = {}
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], parameters) {
    // all of them get the same input, at the same time, so the first one to run listens for the others
    if (heard !== currentFrame && input[0]) {
      listener.hear(input[0])
      heard = currentFrame
    }
    if (heard !== currentFrame) return !this.stopped
    if (this.isEar) {
      this.tell(listener.ago(0).pitch)
      return !this.stopped
    }
    for (const name in parameters) this.settings[name] = parameters[name][0]
    this.singer.sing(output[0], this.settings)
    this.tell(this.settings.amount > 0 ? this.singer.goal() : 0)
    return !this.stopped
  }
  // the note that is sung, or the one it goes to, when it is another one. 0 for none.
  tell(pitch) {
    const note = Math.round(pitch)
    if (note === this.note) return
    this.note = note
    this.port.postMessage(note)
  }
})
registerProcessor(NAME + '-gate', class extends AudioWorkletProcessor {
  static parameterDescriptors = [{ name: 'level', defaultValue: ${NO_GATE}, automationRate: 'k-rate' }]
  constructor() {
    super()
    this.pass = createGate(sampleRate)
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], { level }) {
    if (input[0]) this.pass(input, output, level[0])
    return !this.stopped
  }
})`;
  var NAME = "live-tuner-" + [...CODE].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7).toString(36);
  var IDLE = 10;
  var LINGER = 300;
  var NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var nameOf = (note) => NOTES[note % 12] + (Math.floor(note / 12) - 1);
  var TUNING = CONTROLS.filter((control) => !["tunespeed", "tunehumanize", "tuneflex"].includes(control));
  var uses = (controls) => (v) => controls.some((control) => v[control] !== void 0);
  var hasTarget = uses(["note", "freq"]);
  var isTuned = (v) => uses(TUNING)(v) || v.s === "liveinput" && hasTarget(v);
  var isCorrected = (v) => uses(["tuneamount", "tunescale"])(v) || hasTarget(v);
  var between = (min, max) => (v) => Math.min(max, Math.max(min, v));
  function createTuner({ rt, L }) {
    if (globalThis.registerControl) CONTROLS.forEach((name) => globalThis.registerControl(name));
    rt.onCleanup(() => CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name)));
    let sung = 0;
    const createNode = (context, processorOptions, onNote) => {
      const node = new AudioWorkletNode(context, NAME, {
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: "explicit",
        processorOptions
      });
      node.port.onmessage = ({ data }) => onNote(data);
      return node;
    };
    const discard = (node) => {
      try {
        L.gain?.disconnect(node);
      } catch (_) {
      }
      node.port.onmessage = null;
      node.port.postMessage("stop");
      node.disconnect();
    };
    const remove = (key) => {
      const tuner = L.tuners?.get(key);
      if (tuner) discard(tuner.node);
      L.tuners?.delete(key);
    };
    const release = () => {
      L.tuners?.forEach((_, key) => remove(key));
      L.tuners = null;
      if (L.ear) discard(L.ear);
      L.ear = null;
      if (L.gateNode) discard(L.gateNode);
      L.gateNode = null;
      sung = 0;
    };
    const setGate = () => {
      const level = L.gateNode?.parameters.get("level");
      if (level) level.value = L.gate ?? NO_GATE;
    };
    const addGate = (source, gain) => {
      L.gateNode = new AudioWorkletNode(gain.context, NAME + "-gate");
      setGate();
      source.disconnect();
      source.connect(L.gateNode).connect(gain);
    };
    const attach = async () => {
      const { gain } = L;
      if (!gain?.context.audioWorklet) return;
      try {
        new AudioWorkletNode(gain.context, NAME).port.postMessage("stop");
      } catch (_) {
        const code = `const NAME = '${NAME}'` + CODE;
        const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        await gain.context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
        if (L.gain !== gain) return;
      }
      release();
      if (L.source) addGate(L.source, gain);
      L.tuners = /* @__PURE__ */ new Map();
      L.ear = createNode(gain.context, { isEar: true }, (note) => sung = note);
      gain.connect(L.ear);
    };
    const tunerFor = (orbit, n, { context }) => {
      const key = `${orbit}:${n}`;
      const one = { seed: Number(orbit ?? 0) + n * 0.618, behind: n && 0.3 + 0.7 * (n * 0.618 % 1) };
      const tuners = L.tuners;
      if (!tuners.has(key)) {
        const tuner = { node: createNode(context, one, (note) => tuner.goal = note), until: 0, goal: 0 };
        L.gain.connect(tuner.node);
        tuners.set(key, tuner);
      }
      return tuners.get(key);
    };
    const scales = /* @__PURE__ */ new Map();
    const notesOf = (scale) => {
      if (scale === void 0) return ANY_NOTE;
      const name = [scale].flat(9).join(":").replaceAll(" ", ":");
      if (!scales.has(name)) {
        const steps = Array.from({ length: 12 }, (_, i) => reify(i).scale?.(name).queryArc(0, 1)[0]?.value);
        const notes = steps.map((v) => typeof v === "string" ? globalThis.noteToMidi?.(v) : void 0);
        scales.set(
          name,
          notes.reduce((bits, note) => note === void 0 ? bits : bits | 1 << note % 12, 0)
        );
      }
      return scales.get(name) || ANY_NOTE;
    };
    const share = (v) => Math.min(1, Math.max(0, Number(v ?? 0)));
    const octave = (v) => Math.min(12, Math.max(-12, Number(v ?? 0)));
    const targetOf = ({ note, freq }) => {
      if (typeof freq === "number") return 69 + 12 * Math.log2(freq / 440);
      const midi = typeof note === "string" ? globalThis.noteToMidi?.(note) : note;
      return typeof midi === "number" ? midi : NAMES.target;
    };
    const control = (name, scale, ready) => ({
      scale,
      ready,
      each: isTuned,
      params: (_, orbit) => [...L.tuners ?? []].filter(([key]) => key.startsWith(orbit + ":")).map(([, { node }]) => node.parameters.get(name))
    });
    const live = {
      tuneamount: control("amount", between(0, 1)),
      tunespeed: control("speed", between(0, 10), isCorrected),
      tunehumanize: control("humanize", between(0, 1), isCorrected),
      tuneflex: control("flex", between(0, 1), isCorrected),
      tunevibrato: control("vibrato", between(0, 3)),
      tunebreath: control("breath", between(0, 1)),
      tuneharmony: control("harmony", (v) => v),
      tunetranspose: control("transpose", between(-12, 12)),
      tunedrift: control("drift", between(0, 1)),
      formant: control("formant", between(-12, 12))
    };
    let last = { text: "", at: -Infinity };
    const pitch = (isSilent) => {
      const now = performance.now();
      if (sung) {
        const time = L.gain?.context.currentTime ?? 0;
        const singing = [...L.tuners ?? []].filter(([key, { until }]) => until > time && !isSilent(parseInt(key)));
        const goals = new Set(singing.map(([, { goal }]) => goal).filter(Boolean));
        last = { text: [sung, ...goals.size === 1 ? goals : []].map(nameOf).join(" → "), at: now };
      }
      return now - last.at < LINGER ? last.text : "";
    };
    return {
      attach,
      release,
      setGate,
      live,
      pitch,
      // where a note takes the input from, set to what the note asks for. `n` counts the notes of a chord.
      inputFor(v, n, time) {
        const { gain, tuners } = L;
        if (!gain || !tuners || !isTuned(v)) return gain;
        const { currentTime } = gain.context;
        tuners.forEach(({ until }, key) => until + IDLE < currentTime && remove(key));
        const tuner = tunerFor(v.orbit, n, gain);
        tuner.until = Math.max(tuner.until, time + Number(v.duration ?? Infinity));
        const target = targetOf(v);
        const goes = v.tunescale !== void 0 || target >= 0;
        const settings = {
          amount: share(v.tuneamount ?? (goes ? 1 : NAMES.amount)),
          speed: Math.max(0, Number(v.tunespeed ?? NAMES.speed)),
          humanize: share(v.tunehumanize),
          flex: share(v.tuneflex),
          vibrato: v.tunevibrato === void 0 ? NAMES.vibrato : Math.min(3, Math.max(0, Number(v.tunevibrato))),
          harmony: Number(v.tuneharmony ?? NAMES.harmony),
          breath: share(v.tunebreath ?? NAMES.breath),
          scale: notesOf(v.tunescale),
          target,
          transpose: octave(v.tunetranspose),
          drift: share(v.tunedrift),
          formant: octave(v.formant)
        };
        Object.entries(settings).forEach(([name, value]) => tuner.node.parameters.get(name).setValueAtTime(value, time));
        return tuner.node;
      }
    };
  }

  // src/live-input/index.ts
  function installLiveInput(rt) {
    const FADE = 5e-3;
    const L = globalThis.__liveInput ??= { stream: null, source: null, gain: null, ...loadPrefs() };
    const tuner = createTuner({ rt, L });
    const addTuner = () => tuner.attach().catch((err) => console.warn("live input: no pitch correction:", err));
    let starting = null;
    const latest = /* @__PURE__ */ new Map();
    const ctxOf = () => audioController()?.audioContext;
    const running = () => !!L.stream?.active && L.gain?.context === ctxOf();
    const fade = (voice, when) => {
      if (voice.done) return;
      const ctx = voice.tap.context;
      const end = Math.max(ctx.currentTime, Math.min(voice.end, when));
      voice.end = end;
      voice.tap.gain.cancelScheduledValues(end);
      voice.tap.gain.setTargetAtTime(0, end, FADE);
      clearTimeout(voice.timer);
      voice.timer = setTimeout(
        () => {
          voice.done = true;
          try {
            voice.from.disconnect(voice.tap);
          } catch (_) {
          }
          try {
            voice.tap.disconnect();
          } catch (_) {
          }
          voice.onended?.();
        },
        (end - ctx.currentTime) * 1e3 + 100
      );
    };
    const trigger = (time, value, onended) => {
      const v = isControls(value) ? value : {};
      let chord = latest.get(v.orbit);
      const before = chord;
      if (!chord || Math.abs(chord.time - time) > 1e-3) chord = { time, voices: [] };
      const from = tuner.inputFor(v, chord.voices.length, time);
      if (!from) return;
      const ctx = from.context;
      const tap = ctx.createGain();
      tap.gain.value = 0;
      tap.gain.setValueAtTime(0, time);
      tap.gain.linearRampToValueAtTime(1, time + FADE);
      from.connect(tap);
      const voice = { tap, from, end: Infinity, done: false, timer: void 0, onended };
      if (before !== chord) before?.voices.forEach((other) => fade(other, time));
      chord.voices.push(voice);
      latest.set(v.orbit, chord);
      if (typeof v.duration === "number") fade(voice, time + v.duration);
      return {
        node: tap,
        nodes: { liveInput: tap },
        stop: (when) => fade(voice, when ?? ctx.currentTime)
      };
    };
    const release = () => {
      tuner.release();
      try {
        L.source?.disconnect();
      } catch (_) {
      }
      try {
        L.gain?.disconnect();
      } catch (_) {
      }
      L.stream?.getTracks().forEach((t) => t.stop());
      L.stream = L.source = L.gain = null;
      latest.clear();
    };
    const open = (device) => navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        latency: 0,
        // the shortest that the device can do
        ...device ? { deviceId: { exact: device } } : {}
      },
      video: false
    });
    const findChosen = async () => (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === "audioinput" && d.label === L.device);
    const openChosen = async () => {
      if (!L.device) return open();
      let chosen = await findChosen();
      if (chosen) return open(chosen.deviceId);
      const other = await open();
      chosen = await findChosen();
      if (!chosen) {
        console.warn(`live input: "${L.device}" is not there, so this is the default device`);
        return other;
      }
      other.getTracks().forEach((t) => t.stop());
      return open(chosen.deviceId);
    };
    const start = (deviceId) => {
      if (starting) return starting;
      if (running() && !deviceId) return Promise.resolve();
      starting = (async () => {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("getUserMedia is unavailable");
        const ctx = ctxOf();
        if (!ctx) throw new Error("the superdough audio controller is not ready");
        release();
        if (ctx.state === "suspended") await ctx.resume();
        if (deviceId) {
          const isDefault = deviceId === "default";
          L.stream = await open(isDefault ? void 0 : deviceId);
          L.device = isDefault ? void 0 : L.stream.getAudioTracks()[0].label;
        } else L.stream = await openChosen();
        const source = ctx.createMediaStreamSource(L.stream);
        L.source = source;
        L.gain = ctx.createGain();
        L.gain.gain.value = boost();
        source.connect(L.gain);
        await addTuner();
      })().catch((err) => {
        release();
        throw err;
      }).finally(() => {
        starting = null;
      });
      return starting;
    };
    const remember = (on) => {
      L.on = on;
      savePrefs(L);
    };
    const boost = () => 10 ** (L.boost / 20);
    const setBoost = (dB) => {
      if (!Number.isFinite(dB)) return console.warn("live input: the boost has to be a number, in dB");
      L.boost = Math.min(40, Math.max(-40, dB));
      savePrefs(L);
      L.gain?.gain.setTargetAtTime(boost(), L.gain.context.currentTime, 0.02);
    };
    const setGate = (dB) => {
      if (!Number.isFinite(dB)) return console.warn("live input: the gate has to be a number, in dB");
      L.gate = Math.min(0, Math.max(NO_GATE, dB));
      savePrefs(L);
      tuner.setGate();
    };
    const turnOn = (deviceId) => start(deviceId).then(() => remember(true));
    const turnOff = () => {
      release();
      remember(false);
    };
    if (running()) addTuner();
    registerSound("liveinput", trigger, { type: "synth", prebake: true });
    const latency = () => L.stream?.getAudioTracks?.()[0]?.getSettings().latency;
    const api = {
      start: turnOn,
      stop: turnOff,
      toggle: () => running() ? turnOff() : turnOn().catch((err) => console.warn("live input:", err)),
      setBoost,
      setGate,
      status: () => ({
        running: running(),
        starting: !!starting,
        boost: L.boost,
        gate: L.gate ?? NO_GATE,
        latency: latency()
      }),
      devices: async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput").map((d) => ({ id: d.deviceId, label: d.label }))
    };
    globalThis.liveInput = api;
    rt.onCleanup(
      extend("live input", {
        status: (isSilent) => running() ? `mic ${tuner.pitch(isSilent)}`.trim() : "",
        keys: {
          KeyL: { label: "L", doc: 'toggle live input (the microphone, as s("liveinput"))', run: () => api.toggle() }
        },
        live: tuner.live,
        diag: () => ({ inputLatency: latency() })
      })
    );
    rt.onCleanup(() => {
      if (rt.reinstalling) return;
      release();
      Reflect.deleteProperty(globalThis, "liveInput");
      Reflect.deleteProperty(globalThis, "__liveInput");
    });
    navigator.permissions?.query({ name: "microphone" }).then((p) => L.on && p.state === "granted" ? start() : void 0).catch(() => {
    });
  }

  // src/entries/live-input.ts
  installFeature("liveInput", installLiveInput);
})();
// mini-on
