// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  // src/shared/reference.ts
  var TAG = "strudel-scripts";
  var escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  var prose = (text) => escape(text).replace(/`([^`]+)`/g, "<code>$1</code>");
  var COLORS = { string: "#C3E88D", number: "#F78C6C", call: "#82AAFF", sign: "#89DDFF", comment: "#545454" };
  var TOKENS = /(?<comment>\/\/.*)|(?<string>"[^"]*"|'[^']*')|(?<number>(?<!\w)-?(?:\d+\.?\d*|\.\d+))|(?<call>[a-z]\w*(?=\())|(?<sign>[.,:|=*/+-]|=>)/gi;
  var highlight = (code) => {
    let html = "";
    let end2 = 0;
    for (const { 0: text, index, groups = {} } of code.matchAll(TOKENS)) {
      const kind = Object.keys(COLORS).find((name) => groups[name] !== void 0);
      html += `${escape(code.slice(end2, index))}<span style="color:${COLORS[kind]}">${escape(text)}</span>`;
      end2 = index + text.length;
    }
    html += escape(code.slice(end2));
    return `<pre class="shiki" style="background-color:#212121;color:#EEFFFF"><code>${html}</code></pre>`;
  };
  function entryOf(name, { text, args = {}, syntax, example, synonyms = [] }, isMethod) {
    const names2 = [name, ...synonyms];
    const call = (name2) => `${isMethod ? "pattern." : ""}${name2}(${Object.keys(args).join(", ")})`;
    const params = Object.entries(args);
    const entry = {
      name,
      longname: (isMethod ? "Pattern#" : "") + name,
      allNames: names2.join(" "),
      synonyms,
      synonyms_text: synonyms.join(", "),
      tags: [TAG],
      description: `<p>${prose(text).replace(/\n/g, "</p><p>")}</p>`,
      syntaxHtml: highlight(syntax ?? names2.map(call).join("\n")),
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
  var registerSound = (name, trigger, data) => globalThis.registerSound?.(name, trigger, data);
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
  var playing = () => repl()?.scheduler?.pattern;
  var cps = () => repl()?.scheduler?.cps ?? 0.5;
  var startOf = (cycle) => {
    const s = repl()?.scheduler;
    return s?.checkpoint && (cycle - s.checkpoint.cycles) / s.cps + s.checkpoint.seconds + s.latency;
  };

  // src/shared/worklet.ts
  var byMod = (name) => ({
    name,
    defaultValue: 0,
    minValue: -1e9,
    maxValue: 1e9,
    each: true
  });
  var TAIL = 0.03;
  function defineWorklet(title, params, functions, make) {
    const code = `
${Object.entries(functions).map(([name2, fn]) => `const ${name2} = ${fn}`).join("\n")}
const EACH = new Set(${JSON.stringify(params.filter(({ each }) => each).map(({ name: name2 }) => name2))})
class Effect extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(params.map(({ each, ...param5 }) => ({ ...param5, automationRate: each ? "a-rate" : "k-rate" })))}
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
        let level2 = 1;
        if (stage !== 1) {
          const t = stage ? 1 - phase : phase;
          const sharp = stage ? t * t * (t * t) : t;
          level2 = sharp + (t * t * (3 - 2 * t) - sharp) * smoothness;
        }
        phase += steps[stage];
        if (phase >= 1) {
          const over = (phase - 1) / steps[stage];
          stage++;
          phase = stage > 2 ? 0 : over * steps[stage];
        }
        return level2;
      }
    };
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
    return (out, tail) => {
      at = at - 1 & MASK;
      if ((at & 31) === 0) {
        time += 32 / rate;
        slow = 0.5 + 0.5 * Math.cos(2 * Math.PI * 0.5 * time);
        slower = 0.5 + 0.5 * Math.cos(2 * Math.PI * 0.3 * time);
      }
      const input = 0.2 * (1 - 0.333 * tail);
      sum = 0;
      readAt(0, 10 + 80 * slow, 1);
      data[at + BASES[0] + 100 & MASK] = sum;
      sum = (out[0] + out[1]) * input;
      for (let line = 0; line < 4; line++) pass(line, DIFFUSION);
      const diffused = sum;
      readAt(9, 6261 + 50 * slower, tail);
      sum = lp1 += DAMPING * (sum - lp1);
      pass(4, -DIFFUSION);
      pass(5, DIFFUSION);
      data[at + BASES[6] & MASK] = sum;
      out[0] = sum * 0.4 / input;
      sum = diffused;
      readAt(6, 4460 + 40 * slow, tail);
      sum = lp2 += DAMPING * (sum - lp2);
      pass(7, DIFFUSION);
      pass(8, -DIFFUSION);
      data[at + BASES[9] & MASK] = sum;
      out[1] = sum * 0.4 / input;
    };
  }

  // src/effects/loop.ts
  function createLoop(rate, tape2) {
    const SIZE = tape2[0].length;
    const FADE5 = Math.round(0.01 * rate);
    const EDGE = 5e-3 * rate;
    let length = 0;
    let before = 0;
    let fading = 0;
    let ran = 0;
    let joined = 0;
    const now = [0, 0];
    const heard = tape2.map(() => new Float32Array(FADE5));
    const gone = tape2.map(() => new Float32Array(FADE5));
    let left = 0;
    const rest = [0, 0];
    const read = (data, length2, head, there) => {
      const delay = length2 - ran % length2;
      return delay > there ? 0 : data[head - delay & SIZE - 1] * Math.min(1, (there - delay) / EDGE);
    };
    const join = (head, there) => {
      joined = length;
      for (const data of tape2)
        for (let i = 1; i < FADE5; i++) {
          const at = head - i & SIZE - 1;
          const before2 = i + length > there ? 0 : data[at - length & SIZE - 1];
          data[at] += (before2 - data[at]) * (1 - i / FADE5);
        }
    };
    const soon = (data, i, head, there) => {
      const delay = length - (ran + i) % length;
      return delay > there ? 0 : data[head - delay & SIZE - 1];
    };
    const leave = (head, there) => heard.forEach((data, c) => data.forEach((_, i) => data[i] = soon(tape2[c], i, head, there)));
    const arrive = (head, there) => {
      gone.forEach((data, c) => data.forEach((_, i) => data[i] = heard[c][i] - soon(tape2[c], i, head, there)));
      left = FADE5;
    };
    return {
      set(wanted) {
        let to = Math.max(2 * FADE5, Math.round(wanted));
        while (to > SIZE - 2 * FADE5) to = Math.round(to / 2);
        if (!length) length = to;
        if (to === length || fading > 0) return;
        before = length;
        length = to;
        fading = FADE5;
      },
      length: () => length,
      leave,
      arrive,
      rest,
      // What comes back now. `there` is how many samples there are to play.
      next(head, there) {
        for (let c = 0; c < 2; c++) {
          now[c] = read(tape2[c], length, head, there);
          if (fading > 0) now[c] += (read(tape2[c], before, head, there) - now[c]) * fading / FADE5;
        }
        if (fading > 0) fading--;
        for (let c = 0; c < 2; c++) rest[c] = left > 0 ? gone[c][FADE5 - left] * left / FADE5 : 0;
        if (left > 0) left--;
        return now;
      },
      // how long ago the last layer began: the last time around in which something was added, which ended `quiet` samples ago
      layer: (quiet) => Math.max(quiet, FADE5) + length,
      // Puts back what there was `since` samples ago. The tape still has it. Returns whether it does.
      undo(head, there, since) {
        const times = Math.ceil(since / length) - 1;
        const split = since - times * length;
        if (since + length > SIZE) return false;
        const at = (delay) => head - delay & SIZE - 1;
        leave(head, there);
        const copy = (from, to, times2) => {
          for (let delay = from; delay > to; ) {
            const before2 = delay + times2 * length;
            const isGone = before2 > there;
            const most = isGone ? Math.min(delay - to, before2 - there) : delay - to;
            const size = Math.min(Math.ceil(most), SIZE - at(before2), SIZE - at(delay));
            for (const data of tape2)
              if (isGone) data.fill(0, at(delay), at(delay) + size);
              else data.copyWithin(at(delay), at(before2), at(before2) + size);
            delay -= size;
          }
        };
        copy(length, split, times);
        copy(split, 0, times + 1);
        for (const data of tape2)
          for (let i = 0; i < Math.min(FADE5, split); i++)
            data[at(split - i)] += (data[at(split - i + times * length)] - data[at(split - i)]) * (1 - i / FADE5);
        arrive(head, there);
        joined = 0;
        return true;
      },
      // goes on while nothing is recorded
      hold(head, there) {
        if (joined !== length) join(head, there);
        ran++;
      },
      // the same while it can't be heard, so that it is in time when it can
      pass: () => void ran++,
      // Puts what it played since then on the tape, so that recording goes on in time. Returns how far that is.
      resume(head, there, isOn) {
        const count2 = isOn ? ran % length : 0;
        ran = joined = 0;
        for (let done = 0; done < count2; ) {
          const from = head - length + done & SIZE - 1;
          const to = head + done & SIZE - 1;
          const size = Math.min(count2 - done, SIZE - from, SIZE - to);
          for (const data of tape2) data.copyWithin(to, from, from + size);
          done += size;
        }
        const empty = length - there;
        for (let i = 0; i < Math.min(count2, empty + EDGE); i++)
          for (const data of tape2) data[head + i & SIZE - 1] *= Math.max(0, i - empty) / EDGE;
        return count2;
      }
    };
  }

  // src/effects/reel.ts
  function createReel(rate, tape2, send) {
    const SIZE = tape2[0].length;
    const PART = 16384;
    const FADE5 = Math.round(0.01 * rate);
    const EVERY = 30 * rate;
    let name = null;
    let isWaiting = false;
    let coming = [];
    let isChanged = false;
    let since = 0;
    let isDone = false;
    let isOn = false;
    let wasPlaying = false;
    let last;
    let saving;
    let loading;
    const startOf2 = ({ until, origin, length }) => (Math.round(until - origin) % length + length) % length;
    const save = (place) => {
      saveMore(Infinity);
      isChanged = isDone = false;
      since = 0;
      if (name === null || isWaiting || loading) return;
      saving = { ...place, name, done: 0, samples: tape2.map(() => new Float32Array(place.length)) };
    };
    const saveMore = (most) => {
      if (!saving) return;
      const { head, there, length, samples, done, name: name2 } = saving;
      const start = startOf2(saving);
      const end2 = Math.min(length, done + most);
      for (let i = Math.max(done, length - there); i < end2; i++) {
        const at = head - length + i;
        const left = length - i;
        const other = left < FADE5 && there > length + FADE5 ? 1 - left / FADE5 : 0;
        for (let c = 0; c < 2; c++) {
          const x = tape2[c][at & SIZE - 1];
          samples[c][(start + i) % length] = x + (other && (tape2[c][at - length & SIZE - 1] - x) * other);
        }
      }
      saving.done = end2;
      if (end2 < length) return;
      saving = void 0;
      send({ reel: name2, samples });
    };
    const loadMore = () => {
      if (!loading) return;
      const { head, length, samples, done, fresh } = loading;
      const start = startOf2(loading);
      const size = samples[0].length;
      const speed = Math.abs(size - length) <= 2 ? 1 : size / length;
      const end2 = Math.min(length, done + PART);
      const isTwice = 2 * length + FADE5 < SIZE;
      for (let i = done; i < end2; i++) {
        const place = (start + i) % length * speed;
        const whole = Math.floor(place);
        const part = place - whole;
        const at = head - length + i;
        const isNew = length - i <= fresh;
        for (let c = 0; c < 2; c++) {
          const data = samples[c];
          let x = data[whole % size];
          if (part > 0) {
            const [a, d] = [data[(whole - 1 + size) % size], data[(whole + 2) % size]];
            const next = data[(whole + 1) % size];
            x += 0.5 * part * (next - a + part * (2 * a - 5 * x + 4 * next - d + part * (3 * (x - next) + d - a)));
          }
          const index = at & SIZE - 1;
          tape2[c][index] = (isNew ? tape2[c][index] : 0) + x;
          if (isTwice) tape2[c][at - length & SIZE - 1] = x;
        }
      }
      loading.done = end2;
      if (end2 === length) loading = void 0;
    };
    return {
      receive(message) {
        if ("at" in message) return void coming.push(message);
        if ("mark" in message) {
          const { origin = 0, length = 0 } = last ?? {};
          const place = (message.mark * rate - origin) % length + length;
          return send({ marked: isOn && length ? place % length / length : null });
        }
        if (last && isOn && isChanged) save(last);
        saveMore(Infinity);
      },
      isBusy: () => coming.length > 0,
      changed: () => void (isChanged = true),
      done: () => void (isDone = true),
      // For each block, before it plays. `start` is the audio time of its start: only then the
      // rest of what a note sets is there too, such as how long the loop is. Returns how much there is to play when
      // that changes, and whether that is a loop that was saved.
      step(place, start, size, on, playing3) {
        last = place;
        let there;
        let isLoaded = false;
        let isOnTime = false;
        if (isOn && !on) save(place);
        isOn = on;
        if (wasPlaying && !playing3) {
          name = null;
          coming = [];
          send({ stopped: true });
        }
        wasPlaying = playing3;
        const isDue = ({ at }) => at <= start / rate;
        for (const message of coming.filter(isDue)) {
          if ("reel" in message) {
            if (message.reel === name) continue;
            if (on) save(place);
            if (name !== null && message.reel !== null) there = 0;
            name = message.reel;
            isWaiting = name !== null;
          } else if (name !== null && message.load === name) {
            const isReplaced = !isWaiting;
            isWaiting = false;
            const { samples } = message;
            if (isReplaced && saving?.name === name) saving = void 0;
            if (!samples && isReplaced) {
              loading = void 0;
              there = 0;
              isChanged = false;
            } else if (!samples) isChanged = true;
            else {
              const fresh = isReplaced ? 0 : Math.max(0, Math.ceil(place.until - message.at * rate));
              loading = { ...place, name, done: 0, samples, fresh };
              there = (2 * place.length + FADE5 < SIZE ? 2 * place.length : place.length) + FADE5;
              isLoaded = true;
              isOnTime = start - message.at * rate < 0.02 * rate;
              isChanged = false;
            }
          }
        }
        coming = coming.filter((message) => !isDue(message));
        since += size;
        if (!isChanged) isDone = false;
        if (on && isChanged && (since > EVERY || isDone) && !saving && !isWaiting && !loading) save(place);
        saveMore(PART);
        loadMore();
        return { there, isLoaded, isOnTime };
      }
    };
  }

  // src/effects/grains.ts
  var SETTINGS = {
    grains: [0, 0, 1],
    // default, from, to
    graindensity: [16, 0, 256],
    // in a cycle
    grainjitter: [0, 0, 1],
    graindelay: [0, 0, 1e3],
    // cycles
    grainseek: [-1, -1, 1],
    // in the loop. Below 0, it goes by graindelay.
    grainsize: [0.25, -1e3, 1e3],
    // cycles
    grainpitch: [0, -48, 48],
    // semitones
    grainshape: [0.5, 0, 1],
    grainfeedback: [0, 0, 1],
    grainfreeze: [0, 0, 1],
    loopwear: [0, 0, 1],
    looper: [0, 0, 1],
    looprecord: [1, 0, 1],
    // below 0.5, nothing is recorded
    looprounds: [0, 0, 1e3],
    // times around, after which it stops recording. At 0 it goes on.
    looptime: [4, 0, 1e3],
    // cycles
    looplevel: [1, 0, 2],
    loopclear: [0, 0, 1]
    // empties the loop each time it gets to 0.5
  };
  var GRAIN_CONTROLS = Object.keys(SETTINGS);
  var grainDefault = (control) => SETTINGS[control][0];
  var grainLimits = (control, value) => {
    const [otherwise, from, to] = SETTINGS[control];
    return Number.isFinite(value) ? Math.min(to, Math.max(from, value)) : otherwise;
  };
  var EACH = ["graindelay", "grainseek", "grainsize", "grainpitch", "grainshape"];
  var grainClock = () => {
    const cycle = 1 / cps();
    const many = 192 * cycle;
    return { cycle, origin: ((startOf(0) ?? 0) % many + many) % many, playing: scheduler() ? 1 : 0 };
  };
  function createGrains(rate, parts, ask3 = (_) => {
  }) {
    const MOST3 = 30;
    const LONGEST = 4 * rate;
    const SIZE = 2 ** Math.ceil(Math.log2(40 * rate));
    const EDGE = 256;
    const FARTHEST = SIZE - EDGE;
    const FADE5 = 1 / (5e-3 * rate);
    const AVERAGE = 1 - Math.exp(-1 / (0.1 * rate));
    const SMOOTH2 = 1 - Math.exp(-1 / (0.01 * rate));
    const LOWS = 1 - Math.exp(-2 * Math.PI * 40 / rate);
    const JUST = 0.05 * rate;
    const OFFSET = 1 - Math.exp(-2 * Math.PI * 5 / rate);
    const EARLY = 5e-3 * rate;
    const tape2 = [new Float32Array(SIZE), new Float32Array(SIZE)];
    let head = 0;
    let until = NaN;
    let there = SIZE;
    let stopped = 0;
    let isFrozen = false;
    let wasUsed = false;
    let wasHeld = false;
    let started = null;
    let lead = 0;
    let isOver = false;
    let isHeld = false;
    let late = Infinity;
    let early = 0;
    let silent = Infinity;
    let age = 0;
    let wait = 0;
    let recording = 1;
    let grains2 = [];
    let waiting = [];
    let alike = 0;
    let slot = NaN;
    let since = Infinity;
    let [amount, feedback, open2] = [0, 0, 1];
    let isNew = true;
    const back = [0, 0];
    const lows = [0, 0];
    const dull = [0, 0];
    const both = [0, 0];
    let loud = 0;
    const loop = parts.createLoop(rate, tape2);
    const reel = parts.createReel(rate, tape2, ask3);
    let keep = 0;
    let isAdded = false;
    let quiet = 0;
    let resumed = null;
    let begun = null;
    let layers = 0;
    let isFilled = false;
    let from = null;
    let [first, last] = [0, 0];
    let told = "";
    let wasClear = false;
    let cleared = null;
    let volume = 1;
    let whole = 0;
    const old = [0, 0];
    const oldDull = [0, 0];
    const offset = [0, 0];
    let latency = 0;
    let enter = 1;
    const limitEarlier = parts.createLimiter(1 / rate, 0.95);
    const limitLoop = parts.createLimiter(1 / rate, 0.95);
    const limitInput = parts.createLimiter(1 / rate, 0.95);
    const limitGrains = parts.createLimiter(1 / (4 * rate), 0.9);
    let wearing = 0;
    let flake = null;
    const FLAKE_STEPS = 50;
    let spread = 0;
    let lists;
    let coming = [];
    let isAsked = false;
    let isAgain = false;
    const listOf = (name) => lists?.values[name];
    const own = (p, name, number2) => {
      const list = listOf(name);
      if (!list) return p[name];
      const i = (number2 - lists.from) % list.length;
      return list[i < 0 ? i + list.length : i];
    };
    const receive = (message) => {
      if ("again" in message) isAgain = true;
      else if ("undo" in message) {
        const layer = loop.layer(quiet + latency);
        let undone;
        if (cleared && (!isAdded || cleared.since <= layer)) {
          const before = Math.min(SIZE, cleared.there + cleared.since);
          undone = loop.undo(head, before, cleared.since);
          if (undone) there = before;
          if (undone) {
            layers = cleared.layers;
            isFilled = false;
            cleared = null;
          }
        } else {
          const undo = (since2) => loop.undo(head, there, since2);
          const isAll = keep > 0 && isAdded && begun !== null && undo(begun + latency);
          undone = isAll || keep > 0 && isAdded && undo(layer);
          if (undone) layers = isAll ? last : isFilled ? layers : Math.max(0, layers - 1);
          if (undone) isFilled = false;
        }
        if (undone) isAdded = false;
        if (undone) {
          reel.changed();
          reel.done();
        }
        if (undone) enter = 0;
        ask3({ undone });
      } else if ("reel" in message || "load" in message || "save" in message || "mark" in message) reel.receive(message);
      else coming.push(message);
    };
    const update = (p, end2, number2) => {
      for (const list of coming)
        if (list.at * rate < end2) {
          lists = list;
          isAsked = false;
        }
      coming = coming.filter(({ at }) => at * rate >= end2);
      if (!lists || isAsked || !(p.graindensity > 0)) return;
      const least = Math.min(...Object.values(lists.values).map((list) => list.length));
      if (least === Infinity) return;
      const isLate = number2 < lists.from || number2 > lists.from + least / 2;
      if (!isAgain && !isLate && lists.density === p.graindensity) return;
      ask3({ grain: number2, density: p.graindensity });
      isAsked = true;
      isAgain = false;
    };
    const range = (p, name) => {
      const list = listOf(name);
      return list ? [Math.min(...list), Math.max(...list)] : [p[name], p[name]];
    };
    const varies = (p, name) => {
      const [low, high] = range(p, name);
      return high - low;
    };
    const start = (settings, number2) => {
      const p = { ...settings };
      for (const name of ["graindelay", "grainseek", "grainsize", "grainpitch", "grainshape"])
        p[name] = own(p, name, number2);
      const cycle = p.cycle * rate;
      const playing3 = grains2.filter(({ leaving }) => leaving === 1);
      if (playing3.length >= MOST3) playing3.reduce((a, b) => b.left < a.left ? b : a).leaving -= FADE5;
      const count2 = Math.min(MOST3, playing3.length + 1);
      const speed = 2 ** (p.grainpitch / 12) * (p.grainsize < 0 ? -1 : 1);
      const closer = speed - (recording > 0 ? 1 : 0);
      let length = Math.min(LONGEST, Math.max(5e-3 * rate, Math.abs(p.grainsize) * cycle));
      if (closer) length = Math.min(length, (FARTHEST - EDGE) / Math.abs(closer));
      let delay = EDGE + p.graindelay * cycle;
      if (p.grainseek >= 0) {
        const size = loop.length();
        const ago = until - 1 - p.origin * rate - p.grainseek * size;
        delay = ago - Math.floor(ago / size) * size;
        if (delay < EDGE + latency + Math.max(0, length * closer)) delay += size;
      }
      delay = Math.min(delay, FARTHEST + Math.min(0, length * closer));
      delay = Math.max(delay, EDGE + latency + Math.max(0, length * closer));
      if (delay - Math.max(0, length * speed) > there) return;
      const same = playing3.filter((g) => g.speed === speed && Math.abs(g.delay - delay) < 2e-3 * rate);
      alike = same.length / Math.max(1, playing3.length);
      grains2.push({
        delay,
        speed,
        left: length,
        envelope: parts.createEnvelope(rate, length, p.grainshape),
        pan: parts.randomPan(0.5 * count2 * Math.min(1, spread)),
        gain: 1 / Math.sqrt(count2),
        leaving: 1,
        worn: NaN
      });
      const apart = p.cycle / p.graindensity;
      if (wearing > 0 && !flake && Math.random() < apart * p.loopwear ** 2) {
        const size = Math.round((0.01 + 0.05 * Math.random()) * rate);
        const middle = head - 1 - delay + Math.random() * length * speed;
        flake = { from: Math.round(middle - size / 2), size, depth: 0.4 + 0.5 * Math.random(), steps: FLAKE_STEPS };
      }
    };
    const flakeOff = () => {
      if (!flake) return;
      for (let i = 0; i < flake.size; i++) {
        const at = flake.from + i & SIZE - 1;
        const kept = 1 - flake.depth / FLAKE_STEPS * (1 - Math.cos(2 * Math.PI * i / flake.size));
        tape2[0][at] *= kept;
        tape2[1][at] *= kept;
      }
      if (--flake.steps === 0) flake = null;
    };
    const wearOut = (grain, to, amount2) => {
      const step = grain.speed < 0 ? -1 : 1;
      for (let at = Number.isNaN(grain.worn) ? to : grain.worn + step; (to - at) * step >= 0; at += step)
        for (const data of tape2) {
          const i = at & SIZE - 1;
          data[i] += (0.5 * (data[at - 1 & SIZE - 1] + data[at + 1 & SIZE - 1]) - data[i]) * amount2;
        }
      grain.worn = to;
    };
    const render = (grain) => {
      grain.delay += (recording > 0 ? 1 : 0) - grain.speed;
      grain.left--;
      const { delay, pan } = grain;
      if (delay < 0 || delay >= SIZE - 4) {
        grain.leaving = 0;
        return 0;
      }
      const envelope = grain.envelope.next();
      let level2 = envelope * grain.gain;
      const near = Math.min(delay, SIZE - 4 - delay) / EDGE;
      if (near < 1) level2 *= near * near * (3 - 2 * near);
      if (grain.leaving < 1) level2 *= grain.leaving = Math.max(0, grain.leaving - FADE5);
      const place = head - 1 - delay + SIZE;
      const whole2 = Math.floor(place);
      const part = place - whole2;
      const read = (data) => {
        const a = data[whole2 - 1 & SIZE - 1];
        const b = data[whole2 & SIZE - 1];
        const c = data[whole2 + 1 & SIZE - 1];
        const d = data[whole2 + 2 & SIZE - 1];
        return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
      };
      const left = read(tape2[0]) * level2;
      const right = read(tape2[1]) * level2;
      both[0] += left * pan[0] + right * pan[1];
      both[1] += left * pan[2] + right * pan[3];
      if (wearing > 0) wearOut(grain, whole2, wearing * envelope);
      return level2;
    };
    const reach = (p) => {
      const cycle = p.cycle * rate;
      const [shortest, longest] = range(p, "grainsize");
      const time = range(p, "graindelay")[1] * cycle;
      const size = Math.min(LONGEST, Math.max(-shortest, longest) * cycle);
      const covers = size * 2 ** (range(p, "grainpitch")[1] / 12);
      const played = EDGE + (shortest < 0 ? time + covers : Math.max(time, covers));
      const isSeeking = range(p, "grainseek")[1] >= 0;
      return Math.min(FARTHEST, Math.max(played, p.looper > 0 || isSeeking ? loop.length() : 0));
    };
    const freeze = (p, samples) => {
      if (p.playing < 0.5) silent = Infinity;
      if (p.grainfreeze <= 0.5) {
        isFrozen = false;
        wait = 0;
      } else if (!isFrozen && p.looprecord > 0.5) {
        if (silent >= reach(p) || age < JUST && !wait) wait = reach(p);
        else if (wait > 0) wait -= samples;
        else isFrozen = true;
      }
    };
    const thaw = () => {
      const moved = loop.resume(head, there, keep > 0);
      if (moved) whole = 1 - keep;
      head = head + moved & SIZE - 1;
      there = Math.min(SIZE, there + moved);
      quiet += moved;
      if (cleared) cleared.since += moved;
      if (begun !== null) begun += moved;
      resumed = 0;
      early = latency;
      for (const grain of grains2) grain.delay += moved;
    };
    const endLayer = () => {
      if (isFilled) layers++;
      isFilled = false;
    };
    const forgetLayers = () => {
      layers = 0;
      isFilled = false;
      from = null;
    };
    const countLayers = (isOn, frame) => {
      const length = loop.length();
      if (!isOn) from = null;
      else if (from === null) {
        endLayer();
        from = frame;
        first = layers;
      } else
        while (frame - from >= length) {
          from += length;
          endLayer();
        }
      const layer = from === null ? null : { number: layers + 1, start: from / rate, seconds: length / rate };
      if (told === (told = JSON.stringify(layer))) return;
      ask3({ layer });
    };
    const countRounds = (p, frame, size) => {
      if (p.looprecord <= 0.5 || p.looprounds === 0 || p.looper === 0 || p.playing <= 0.5) {
        started = null;
        isOver = false;
        return;
      }
      if (started === null) lead = recording > 0 ? 1 / FADE5 + size : 0;
      started ??= frame;
      if (isOver || frame - started < p.looprounds * loop.length() - lead) return;
      isOver = true;
      ask3({ over: true });
    };
    const clear = (p) => {
      const isAsked2 = p.loopclear > 0.5;
      if (isAsked2 === wasClear) return;
      wasClear = isAsked2;
      if (!isAsked2) return;
      if (recording === 0) thaw();
      if (there > 0) cleared = { there, since: 0, layers: layers + (isFilled ? 1 : 0) };
      loop.leave(head, there);
      there = 0;
      loop.arrive(head, there);
      isAdded = false;
      resumed = begun = null;
      forgetLayers();
      started = null;
      isOver = false;
      reel.changed();
      reel.done();
      isFrozen = false;
      silent = Infinity;
    };
    const record = (at, left, right, limit) => {
      const level2 = limit(left, right);
      tape2[0][at] = left * level2;
      tape2[1][at] = right * level2;
    };
    const play = (input, output, p, frame) => {
      const cycle = p.cycle * rate;
      const interval = cycle / p.graindensity;
      const numberAt = (sample) => Math.floor((sample - p.origin * rate) / interval + 1e-6);
      update(p, frame + output[0].length, numberAt(frame));
      spread = p.grainjitter + varies(p, "graindelay") + varies(p, "grainseek") + varies(p, "grainsize");
      spread += varies(p, "grainpitch") / 24 + varies(p, "grainshape");
      loop.set(p.looptime * cycle);
      const isUsed = p.looper > 0 || p.grains > 0;
      if ((isNew || isUsed && !wasUsed) && recording > 0 && p.looprecord <= 0.5) {
        recording = there = 0;
        until = frame;
        late = Infinity;
        isAdded = false;
        cleared = resumed = begun = null;
        forgetLayers();
      }
      wasUsed = isUsed;
      const place = {
        head,
        until: Number.isNaN(until) ? frame : until,
        origin: p.origin * rate,
        there,
        length: loop.length()
      };
      if (isHeld && recording === 0 && !wasHeld) reel.done();
      wasHeld = isHeld && recording === 0;
      if (reel.isBusy()) loop.leave(head, there);
      const change2 = reel.step(place, frame, output[0].length, p.looper > 0, p.playing > 0.5);
      if (change2.there !== void 0) {
        there = change2.there;
        isAdded = false;
        cleared = resumed = begun = null;
        forgetLayers();
        if (!change2.isOnTime) loop.arrive(head, there);
        if (there === 0) {
          started = null;
          isOver = false;
        }
        if (change2.isLoaded) [silent, age, wait] = [0, Infinity, 0];
      }
      clear(p);
      freeze(p, output[0].length);
      countRounds(p, frame, output[0].length);
      const isRecording = p.looprecord > 0.5 && !isFrozen && !isOver;
      late = isRecording ? 0 : late + output[0].length;
      stopped = p.playing > 0.5 ? 0 : stopped + output[0].length;
      if (stopped > 0 && stopped < rate) there = Math.min(there, EARLY);
      if (stopped > 0) {
        cleared = resumed = begun = null;
        forgetLayers();
      }
      countLayers(isRecording && p.looper > 0 && !stopped, frame);
      const empty = reach(p);
      const isOpen = p.open > 0.5 || !(isFrozen || !isRecording || p.looper > 0) ? 1 : 0;
      if (isNew) [amount, feedback, keep, volume] = [p.grains, p.grainfeedback, p.looper, p.looplevel];
      const wantedLatency = Math.round(p.latency * rate);
      if (isNew) latency = wantedLatency;
      isHeld = late > latency;
      const isMoving = Math.abs(wantedLatency - latency) > (wantedLatency > 0 ? 3e-3 * rate : 0);
      isNew = false;
      const isOn = p.grains > 0 && p.graindensity > 0;
      const isWearing = isHeld && recording === 0 && p.loopwear > 0 && p.graindensity > 0;
      wearing = isWearing ? Math.min(0.5, 3 * p.loopwear ** 2 * p.cycle / p.graindensity) : 0;
      if (!isWearing) flake = null;
      else if (Math.floor(frame / rate / 0.02) !== Math.floor((frame + output[0].length) / rate / 0.02)) flakeOff();
      const drive = 4 * Math.max(p.loopwear, 1e-3);
      const highs = 1 - Math.exp(-2 * Math.PI * 18e3 * 0.1 ** p.loopwear / rate);
      const worn = Math.min(1, p.loopwear * 20);
      for (let i = 0; i < output[0].length; i++) {
        amount += (p.grains - amount) * SMOOTH2;
        if (p.grains === 0 && amount < 1e-5) amount = 0;
        feedback += (p.grainfeedback - feedback) * SMOOTH2;
        open2 += Math.min(FADE5, Math.max(-FADE5, isOpen - open2));
        const left = input[0]?.[i] ?? 0;
        const right = (input[1] ?? input[0])?.[i] ?? 0;
        keep += (p.looper - keep) * SMOOTH2;
        if (Math.abs(p.looper - keep) < 1e-5) keep = p.looper;
        volume += (p.looplevel - volume) * SMOOTH2;
        if (recording === 0 && !isHeld) thaw();
        recording = Math.min(1, Math.max(0, recording + (isHeld ? -FADE5 : FADE5)));
        if (keep > 0) {
          const next = loop.next(head, there);
          for (let c = 0; c < 2; c++) {
            oldDull[c] += (Math.tanh(next[c] * drive) / drive - oldDull[c]) * highs;
            old[c] = next[c] + (oldDull[c] - next[c]) * worn;
          }
          whole -= whole * SMOOTH2;
          if (recording === 0) loop.hold(head, there);
        } else {
          old[0] = old[1] = 0;
          if (recording === 0) loop.pass();
        }
        offset[0] += (left - offset[0]) * OFFSET;
        offset[1] += (right - offset[1]) * OFFSET;
        if (recording > 0) {
          const gain = feedback * feedback * 3;
          if (isMoving && enter === 0) latency = wantedLatency;
          enter = Math.min(1, Math.max(0, enter + (isMoving && latency !== wantedLatency ? -FADE5 : FADE5)));
          if (early > 0) {
            early--;
            enter = 0;
          }
          const inLeft = (left - offset[0]) * recording * enter;
          const inRight = (right - offset[1]) * recording * enter;
          const l = back[0] * gain * recording + old[0] * (keep + whole);
          const r = back[1] * gain * recording + old[1] * (keep + whole);
          const isHeard = Math.abs(l + inLeft) > 1e-4 || Math.abs(r + inRight) > 1e-4;
          if (isHeard && silent >= empty) age = 0;
          silent = isHeard ? 0 : silent + 1;
          age++;
          const isAdding = Math.abs(l - old[0] * (keep + whole) + inLeft) + Math.abs(r - old[1] * (keep + whole) + inRight) > 1e-3;
          quiet = isAdding ? 0 : quiet + 1;
          isAdded ||= isAdding;
          if (isAdding) {
            begun = resumed;
            last = first;
            isFilled ||= from !== null;
          }
          if (isAdding || isHeard && keep < 1) reel.changed();
          if (latency > 0) {
            record(head, l, r, limitInput);
            const at = head - latency & SIZE - 1;
            record(at, tape2[0][at] + inLeft, tape2[1][at] + inRight, limitEarlier);
          } else record(head, l + inLeft, r + inRight, limitInput);
          head = head + 1 & SIZE - 1;
          until = frame + i + 1;
          there = Math.min(SIZE, there + 1);
          if (cleared) cleared.since++;
          if (resumed !== null) resumed++;
          if (begun !== null) begun++;
        }
        since++;
        if (isOn) {
          const now = numberAt(frame + i);
          if (now !== slot && since > 0.6 * interval) {
            if (!Number.isNaN(slot)) waiting.push({ left: p.grainjitter * Math.random() * interval, number: now });
            since = 0;
          }
          slot = now;
        }
        if (waiting.length) {
          for (const { left: left2, number: number2 } of waiting) if (left2 < 1) start(p, number2);
          waiting = waiting.filter(({ left: left2 }) => left2 >= 1);
          for (const one of waiting) one.left--;
        }
        both[0] = both[1] = 0;
        let isOver2 = false;
        let [sum, squares] = [0, 0];
        for (const grain of grains2) {
          const level2 = render(grain);
          sum += level2;
          squares += level2 * level2;
          isOver2 ||= grain.leaving <= 0 || grain.envelope.isDone();
        }
        if (isOver2) grains2 = grains2.filter(({ leaving, envelope }) => leaving > 0 && !envelope.isDone());
        loud += (2 * (alike * sum + (1 - alike) * Math.sqrt(squares)) - loud) * AVERAGE;
        if (loud > 1) for (let c = 0; c < 2; c++) both[c] /= loud;
        for (let c = 0; c < 2; c++) {
          lows[c] += (both[c] - lows[c]) * LOWS;
          back[c] = both[c] - lows[c];
          dull[c] += (Math.tanh(back[c] * drive) / drive - dull[c]) * highs;
          back[c] += (dull[c] - back[c]) * worn;
        }
        let wet = 2 * amount * (2 - amount) * open2;
        wet *= limitGrains(both[0] * wet, both[1] * wet);
        let dry = (1 - amount) * (1 + amount);
        const [loopLeft, loopRight] = [0, 1].map((c) => (old[c] + loop.rest[c]) * keep * volume);
        if (keep > 0) dry *= 1 + (limitLoop(left + loopLeft, right + loopRight) - 1) * Math.min(1, 20 * keep);
        output[0][i] = (left + loopLeft * open2) * dry + both[0] * wet;
        if (output[1]) output[1][i] = (right + loopRight * open2) * dry + both[1] * wet;
      }
    };
    return Object.assign(play, { receive });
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
      param("open", [1, 0, 1]),
      param("playing", [1, 0, 1]),
      param("latency", [0, 0, 1])
    ],
    { createEnvelope, createLimiter, createLoop, createReel, randomPan, createGrains },
    `createGrains(sampleRate, { createEnvelope, createLimiter, createLoop, createReel, randomPan }, (m) => this.port.postMessage(m))`
  );

  // src/effects/haze.ts
  var SETTINGS2 = {
    haze: [0, 0, 1],
    // default, from, to
    hazedensity: [0.3, 0, 1],
    hazetime: [0.1875, 0, 8],
    // cycles
    hazewidth: [0, 0, 1],
    hazedecay: [0.5, 0, 1],
    hazefilter: [0.4, 0, 1],
    hazeq: [0, 0, 1],
    hazedegrade: [0.2, 0, 1],
    hazeself: [0, 0, 1]
  };
  var HAZE_CONTROLS = Object.keys(SETTINGS2);
  var hazeDefault = (control) => SETTINGS2[control][0];
  function createHaze(rate, parts) {
    const LONGEST = 5;
    const SIZE = 2 ** Math.ceil(Math.log2(LONGEST * rate + 8));
    const SMOOTH2 = 1 - Math.exp(-1 / (0.03 * rate));
    const MOVE = 1 - Math.exp(-1 / (0.25 * rate));
    const FASTEST = 0.8;
    const QUIET = 1e-5;
    const FILTER = 1 - Math.exp(-1 / (0.12 * rate));
    const pole = (hz) => 1 - Math.exp(-2 * Math.PI * Math.min(hz, 0.45 * rate) / rate);
    const LINES = [
      { echo: 1, room: 1.03, smear: [0.13, 0.083], first: [1, 0] },
      { echo: 1, room: 0.87, smear: [0.17, 0.071], first: [0, 1] },
      { echo: 0.75, room: 0.71, smear: [0.19, 0.097], first: [0, 0] },
      { echo: 0.5, room: 0.59, smear: [0.23, 0.109], first: [0, 0] },
      // only in a room, which needs many for it not to sound like metal
      { echo: 0.93, room: 0.93, smear: [0.149, 0.061], first: [0, 0] },
      { echo: 0.79, room: 0.79, smear: [0.181, 0.079], first: [0, 0] },
      { echo: 0.65, room: 0.65, smear: [0.211, 0.089], first: [0, 0] },
      { echo: 0.49, room: 0.49, smear: [0.241, 0.103], first: [0, 0] }
    ].map((line) => ({
      ...line,
      data: new Float32Array(SIZE),
      smears: line.smear.map(() => new Float32Array(SIZE / 4)),
      keep: 0,
      // what is left of it after each time around
      step: 0,
      // of that, for each sample
      sway: 0,
      // samples, how far its length is off
      swayStep: 0,
      out: 0,
      dull: 0,
      duller: 0,
      low: 0,
      noise: 0,
      filter: [0, 0],
      clock: 0,
      // from 0 to 1, until the next sample of the chip
      held: 0
    }));
    const limit = parts.createLimiter(1 / (4 * rate), 0.9);
    let head = 0;
    const read = (data, delay) => {
      const mask = data.length - 1;
      const place = head - delay + data.length;
      const whole = Math.floor(place);
      const a = data[whole & mask];
      const b = data[whole + 1 & mask];
      return a + (b - a) * (place - whole);
    };
    let last;
    let [amount, density] = [0, 0];
    const times = [0, 0];
    const mix = { cos: 1, sin: 0, smear: 0, enter: 0, fresh: 1, blend: 0, wideCos: 1, wideSin: 0 };
    const names2 = Object.keys(mix);
    const steps = { ...mix };
    let [sway2, still] = [0, Infinity];
    let [loud, usual, heard] = [0, 0, 0];
    let makeup = 1;
    let [filter, q] = [0, 0];
    let silent = Infinity;
    let floor = 0;
    let empty = 0;
    const now = LINES.map(() => 0);
    const turnPair = (a, b, cos, sin) => {
      const x = now[a];
      now[a] = cos * x - sin * now[b];
      now[b] = sin * x + cos * now[b];
    };
    return function play(input, output, p) {
      const isNew = !last;
      if (!last || p.haze > 0) last = { ...p };
      const { hazedensity, hazetime, hazedegrade, hazeself } = last;
      let seconds = Math.max(4e-3, hazetime * p.cycle);
      while (seconds * 1.03 > LONGEST) seconds /= 2;
      const faster = 1 - last.hazewidth / 2;
      const size = output[0].length;
      const follow = (seconds2) => 1 - Math.exp(-size / (seconds2 * rate));
      loud += (Math.sqrt(heard / size) - loud) * follow(0.04);
      usual += (loud - usual) * follow(1.5);
      heard = 0;
      const push = hazeself > 0 ? hazeself * Math.tanh(2 * (loud - usual) / (usual + 2e-3)) : 0;
      const wanted = [faster, 1].map((x) => seconds * rate * x * (1 + 0.1 * hazeself * push));
      if (isNew) amount = p.haze;
      if (isNew || still > SIZE) {
        wanted.forEach((x, i) => times[i] = x);
        density = hazedensity;
        [filter, q] = [last.hazefilter, last.hazeq];
      }
      const most = p.haze > 0 && p.open > 0 ? 1 : 0.85;
      const around = 1.06 * Math.min(most, last.hazedecay) ** 0.8;
      const time = times[1];
      const block = 1 - (1 - SMOOTH2) ** size;
      const opened = last.hazefilter + (last.hazefilter > 0.5 ? -0.2 : 0.2) * push;
      const target = last.hazefilter > 0.5 ? Math.min(1, Math.max(0.5, opened)) : Math.min(0.5, Math.max(0, opened));
      filter += (target - filter) * (1 - (1 - FILTER) ** size);
      q += ((most < 1 ? 0 : last.hazeq) - q) * block;
      const memory = Math.min(14e3, 1100 / (time / rate));
      const top = 18e3 * (memory / 18e3) ** (0.8 * hazedegrade);
      const [highs, lows] = [pole(top), pole(10)];
      const isHigh = filter > 0.5;
      const open2 = Math.min(12e3, 1.2 * top);
      const cutoff = isHigh ? 35 * (2500 / 35) ** (2 * filter - 1) : open2 * (250 / open2) ** (1 - 2 * filter);
      const depth = Math.min(1, Math.abs(filter - 0.5) / 0.03);
      const tune = Math.tan(Math.PI * Math.min(cutoff, 0.4 * rate) / rate);
      const kept = 1 / (1 + (cutoff / top) ** 2);
      const dirt = Math.max(0, (hazedegrade - 0.35) / 0.65);
      const chip = Math.min(1, (Math.min(rate, 1.8 * memory) / rate) ** dirt);
      const hiss = 6e-3 * dirt * dirt * Math.min(5, Math.max(0.2, time / (0.4 * rate)));
      const isDrone = around >= 1;
      const grit = 0.2 * dirt * dirt * Math.min(1, 0.3 + time / rate);
      const drive = 1 + 4 * hazedegrade;
      const lean = 0.5 * Math.min(1, 1.6 * hazedegrade);
      const [leans, steep] = [Math.tanh(lean), 1 / (drive * (1 - Math.tanh(lean) ** 2))];
      const press = 1 + 3 * hazedegrade;
      const level2 = Math.max(0.12, 1 - around * around) ** 0.35;
      density += (hazedensity - density) * block;
      const room = Math.min(1, Math.max(0, (density - 0.35) / 0.5));
      const blend = room * room * (3 - 2 * room);
      const turn = Math.PI / 4 * Math.min(1, density * 1.5);
      const more = Math.min(1, density * 2.5);
      const next = {
        cos: Math.cos(turn),
        sin: Math.sin(turn),
        smear: 0.65 * blend,
        enter: more,
        fresh: level2 / Math.sqrt(1 + more * more + 2 * blend * blend),
        blend,
        wideCos: Math.cos(Math.PI / 4 * blend),
        wideSin: Math.sin(Math.PI / 4 * blend)
      };
      if (isNew) Object.assign(mix, next);
      for (const name of names2) steps[name] = (next[name] - mix[name]) / size;
      const fuller = (1 + 0.6 * blend * time / (time + 0.04 * rate)) * drive ** 0.25;
      if (isNew) makeup = fuller;
      sway2 += 0.7 * size / rate;
      const count2 = blend > 0 || mix.blend > 1e-9 ? 8 : 4;
      LINES.forEach((line, n) => {
        const keep = around ** ((line.echo + (line.room - line.echo) * blend) * (n % 2 ? 1 : faster));
        if (isNew) line.keep = keep;
        line.step = (keep - line.keep) / size;
        const off = (12e-4 * hazedegrade * times[n % 2] + 7 * blend) * Math.sin(2 * Math.PI * (sway2 * (1 + 0.13 * n) + n / 4));
        line.swayStep = (off - line.sway) / size;
      });
      const ring = 0.8 + 0.17 * q + 0.35 * q ** 8;
      const damps = LINES.map(({ keep }) => {
        const least = Math.min(Math.SQRT2, Math.max(0.15, keep * kept / ring));
        return Math.SQRT2 * (least / Math.SQRT2) ** Math.sqrt(q);
      });
      const tame = 25 * q;
      for (let i = 0; i < output[0].length; i++) {
        amount += (p.haze - amount) * SMOOTH2;
        if (p.haze === 0 && amount < 1e-5) amount = 0;
        const left = input[0]?.[i] ?? 0;
        const right = (input[1] ?? input[0])?.[i] ?? 0;
        const send = amount * (2 - amount);
        const isHeard = Math.max(Math.abs(left), Math.abs(right)) * send > QUIET;
        still = isHeard ? 0 : still + 1;
        silent = isHeard ? 0 : silent + 1;
        let wetLeft = 0;
        let wetRight = 0;
        for (const name of names2) mix[name] += steps[name];
        for (const line of LINES) {
          line.keep += line.step;
          line.sway += line.swayStep;
        }
        if (still <= SIZE) {
          const { cos, sin, smear, enter, fresh, blend: blend2, wideCos, wideSin } = mix;
          for (let side = 0; side < 2; side++)
            times[side] += Math.min(FASTEST, Math.max(-FASTEST, (wanted[side] - times[side]) * MOVE));
          const hides = most === 1 && (isDrone || silent < rate / 2);
          floor += ((hides ? 1 : 0) - floor) * (2 / rate);
          for (let n = 0; n < count2; n++) {
            const line = LINES[n];
            const time2 = times[n % 2];
            const whole = time2 * line.echo;
            const part = whole * (line.smear[0] + line.smear[1]);
            let x = blend2 < 1 ? read(line.data, Math.max(1, whole + line.sway - part)) : 0;
            if (blend2 > 0) x += (read(line.data, Math.max(1, time2 * line.room + line.sway - part)) - x) * blend2;
            for (let k = 0; k < 2; k++) {
              const data = line.smears[k];
              const before = read(data, Math.max(1, whole * line.smear[k]));
              const into = x - smear * before;
              data[head & data.length - 1] = into;
              x = before + smear * into;
            }
            line.dull += (x - line.dull) * highs;
            line.duller += (line.dull - line.duller) * highs;
            line.low += (line.duller - line.low) * lows;
            let y = line.duller - line.low;
            if (chip < 1) {
              line.clock += chip;
              if (line.clock >= 1) {
                line.clock -= 1;
                line.held = y;
              }
              y = line.held;
            }
            if (grit > 0) {
              line.noise += (2 * Math.random() - 1 - line.noise) * 0.4;
              y += (y * grit * 4 + hiss * floor) * line.noise;
            }
            if (hazedegrade > 0) y = Math.tanh(y * press) / press;
            const { filter: filter2 } = line;
            const damp = Math.min(2, damps[n] + tame * filter2[0] * filter2[0]);
            const band = (filter2[0] + tune * (y - filter2[1])) / (1 + tune * (tune + damp));
            const low = filter2[1] + tune * band;
            filter2[0] = 2 * band - filter2[0];
            filter2[1] = 2 * low - filter2[1];
            y += ((isHigh ? y - damp * band - low : low) - y) * depth;
            line.out = y;
            now[n] = y * line.keep;
          }
          for (let n = 0; n < count2; n += 4) {
            turnPair(n, n + 1, cos, sin);
            turnPair(n + 2, n + 3, cos, sin);
            turnPair(n, n + 2, cos, sin);
            turnPair(n + 1, n + 3, cos, sin);
          }
          if (count2 > 4) for (let n = 0; n < 4; n++) turnPair(n, n + 4, wideCos, wideSin);
          let loudest = 0;
          empty = count2 > 4 ? 0 : empty + 1;
          for (let n = 0; n < (empty > SIZE ? 4 : 8); n++) {
            const line = LINES[n];
            const { first, data, smears } = line;
            if (n >= count2) {
              line.dull = line.duller = line.low = line.held = line.filter[0] = line.filter[1] = 0;
              data[head & SIZE - 1] = 0;
              for (const old of smears) old[head & old.length - 1] = 0;
              continue;
            }
            const side = n % 2 ? right : left;
            const x = now[n] + side * (n > 3 ? blend2 : first[n % 2] || enter) * send * fresh;
            data[head & SIZE - 1] = (Math.tanh(x * drive + lean) - leans) * steep;
            loudest = Math.max(loudest, Math.abs(now[n]));
          }
          if (loudest > QUIET) still = 0;
          head = head + 1 & SIZE - 1;
          makeup += (fuller - makeup) * SMOOTH2;
          wetLeft = (LINES[0].out + LINES[2].out * enter + (LINES[4].out + LINES[6].out) * blend2) * makeup;
          wetRight = (LINES[1].out + LINES[3].out * enter + (LINES[5].out + LINES[7].out) * blend2) * makeup;
          const down = limit(wetLeft, wetRight);
          wetLeft *= down;
          wetRight *= down;
          heard += (wetLeft * wetLeft + wetRight * wetRight) / 2;
        }
        const dry = (1 - amount) * (1 + amount);
        output[0][i] = left * dry + wetLeft;
        if (output[1]) output[1][i] = right * dry + wetRight;
      }
    };
  }
  var haze = defineWorklet(
    "haze",
    [
      ...HAZE_CONTROLS.map((name) => {
        const [defaultValue, minValue, maxValue] = SETTINGS2[name];
        return { name, defaultValue, minValue, maxValue };
      }),
      { name: "cycle", defaultValue: 1, minValue: 0.01, maxValue: 1e3 },
      { name: "open", defaultValue: 1, minValue: 0, maxValue: 1 }
    ],
    { createLimiter, createHaze },
    `createHaze(sampleRate, { createLimiter })`
  );

  // src/shared/hint.ts
  var SHIFT = "⇧";
  var UNDO = ["alt+z", "undo"];
  var LASTS = 4e3;
  function createMessages() {
    let last = null;
    return {
      say(text, ...keys) {
        last = { text, keys, at: performance.now() };
      },
      latest: () => last && performance.now() - last.at < LASTS ? last : null
    };
  }

  // src/shared/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

  // src/shared/files.ts
  function download(name, content) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 6e4);
  }
  var BETWEEN = 200;
  var downloadAll = (files) => files.forEach((file, i) => i ? setTimeout(() => download(...file), i * BETWEEN) : download(...file));
  var choose = (accept, multiple = false) => new Promise((resolve) => {
    const input = document.createElement("input");
    Object.assign(input, { type: "file", accept, multiple });
    input.onchange = () => resolve([...input.files ?? []]);
    input.click();
  });
  var littleEndian = (fields) => {
    const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
    let at = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    return view.buffer;
  };
  var number = (value) => [4, value];
  var tag = (text) => [4, [...text].reduce((sum, c, i) => sum + c.charCodeAt(0) * 2 ** (8 * i), 0)];
  function wav(samples, { channels, rate, cues }) {
    const data = new Blob(samples);
    const frame = channels * 4;
    const fact = cues ? [] : [tag("fact"), number(4), number(data.size / frame)];
    const markers = cues?.length ? littleEndian([
      tag("cue "),
      number(4 + 24 * cues.length),
      number(cues.length),
      ...cues.flatMap((at, i) => [number(i + 1), number(at), tag("data"), number(0), number(0), number(at)]),
      tag("LIST"),
      number(4 + 14 * cues.length),
      tag("adtl"),
      // their names, which are empty
      ...cues.flatMap((_, i) => [tag("labl"), number(5), number(i + 1), [2, 0]])
    ]) : new ArrayBuffer(0);
    const header = littleEndian([
      tag("RIFF"),
      number(36 + 4 * fact.length + data.size + markers.byteLength),
      tag("WAVE"),
      tag("fmt "),
      [4, 16],
      [2, 3],
      // floating point
      [2, channels],
      [4, rate],
      [4, rate * frame],
      [2, frame],
      [2, 32],
      // bits
      ...fact,
      tag("data"),
      number(data.size)
    ]);
    return new Blob([header, data, markers], { type: "audio/wav" });
  }
  function cuesOf(file) {
    const view = new DataView(file);
    const text = (at) => String.fromCharCode(...new Uint8Array(file, at, 4));
    if (file.byteLength < 12 || text(0) !== "RIFF" || text(8) !== "WAVE") return [];
    let [frame, frames] = [0, 0];
    const cues = [];
    for (let at = 12; at + 8 <= file.byteLength; ) {
      const [name, size] = [text(at), view.getUint32(at + 4, true)];
      const [start, end2] = [at + 8, Math.min(at + 8 + size, file.byteLength)];
      if (name === "fmt " && end2 - start >= 16) frame = view.getUint16(start + 12, true);
      if (name === "data" && frame) frames = Math.floor((end2 - start) / frame);
      if (name === "cue ") for (let cue = start + 4; cue + 24 <= end2; cue += 24) cues.push(view.getUint32(cue + 20, true));
      at = start + size + size % 2;
    }
    return frames ? cues.map((cue) => cue / frames) : [];
  }

  // src/shared/database.ts
  var open = (name, store) => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  var database = (name, store) => async (mode, fn) => {
    const db = await open(name, store);
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const result = fn(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(result());
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  };

  // src/effects/reels.ts
  var use = database("looper", "reels");
  var tell = (name) => extensions().forEach((x) => x.reelChanged?.(name));
  var change = (name, fn) => use("readwrite", (store) => {
    const request = store.get(name);
    request.onsuccess = () => {
      const reel = fn(request.result);
      if (reel) store.put(reel, name);
    };
    return () => {
      tell(name);
      return request.result;
    };
  });
  var saveReel = (name, reel) => change(name, (before) => ({ markers: before?.markers, ...reel })).catch(
    (err) => console.warn(`looper: could not save the reel "${name}":`, err)
  );
  var loadReel = (name) => use("readonly", (store) => {
    const request = store.get(name);
    return () => request.result;
  });
  var names = () => use("readonly", (store) => {
    const request = store.getAllKeys();
    return () => request.result.map(String);
  });
  var interleave = ([left, right]) => {
    const both = new Float32Array(2 * left.length);
    for (let i = 0; i < left.length; i++) {
      both[2 * i] = left[i];
      both[2 * i + 1] = right[i];
    }
    return both;
  };
  var RATE = 48e3;
  var MOST = 299;
  var atRate = async ({ samples, rate }) => {
    if (rate === RATE) return samples;
    const context = new OfflineAudioContext(2, Math.round(samples[0].length * RATE / rate), RATE);
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: samples[0].length, sampleRate: rate });
    samples.forEach((data, c) => buffer.copyToChannel(data, c));
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    source.connect(context.destination);
    source.start();
    const result = await context.startRendering();
    return [0, 1].map((c) => result.getChannelData(c));
  };
  var inOrder = (markers) => [...new Set(markers.filter((x) => x > 0 && x < 1))].sort((a, b) => a - b).slice(0, MOST);
  var reels = {
    names,
    load: loadReel,
    clear: (name) => use("readwrite", (store) => {
      store.delete(name);
      return () => {
        tell(name);
        replace(name, null);
      };
    }),
    // returns those it had, or nothing without a reel of that name
    async setMarkers(name, markers) {
      const before = await change(name, (reel) => reel && { ...reel, markers: inOrder(markers) });
      return before && (before.markers ?? []);
    },
    // as files for the Morphagene, which goes by names from mg1 to mgw
    async exportAll() {
      const files = [];
      for (const name of await names()) {
        const reel = await loadReel(name);
        const samples = await atRate(reel);
        const cues = (reel.markers ?? []).map((x) => Math.round(x * samples[0].length));
        files.push([`${name}.wav`, wav([interleave(samples)], { channels: 2, rate: RATE, cues })]);
      }
      downloadAll(files);
      return files.length;
    },
    // each file is a reel with its name, unless it isn't a sound
    async importFiles() {
      const context = audioController()?.audioContext;
      const files = context ? await choose("audio/*", true) : [];
      const [added, left] = [[], []];
      for (const file of files) {
        const data = await file.arrayBuffer();
        const markers = inOrder(cuesOf(data));
        const buffer = await context.decodeAudioData(data).catch(() => null);
        if (!buffer) {
          left.push(file.name);
          continue;
        }
        const samples = [0, 1].map((c) => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).slice());
        const name = file.name.replace(/\.\w+$/, "");
        added.push(name);
        await saveReel(name, { samples, rate: buffer.sampleRate, markers });
        replace(name, samples);
      }
      return { added, left };
    }
  };
  var playing2 = () => globalThis.__reels ??= /* @__PURE__ */ new Set();
  var replace = (name, samples) => playing2().forEach((kept) => kept.name === name && kept.replace(samples));
  var createKept = (node) => {
    const post = (message) => node.port.postMessage(message);
    node.port.addEventListener("message", ({ data }) => {
      if ("reel" in data) void saveReel(data.reel, { samples: data.samples, rate: node.context.sampleRate });
      if ("stopped" in data) kept.name = void 0;
    });
    node.port.start();
    const hide = () => document.visibilityState === "hidden" && post({ save: true });
    document.addEventListener("visibilitychange", hide);
    let since = 0;
    const kept = {
      name: void 0,
      set(name, at) {
        if (name === kept.name) return;
        kept.name = name;
        since = at;
        post({ reel: name ?? null, at });
        if (name === void 0) return;
        loadReel(name).then(
          (reel) => post({ load: name, at, samples: reel?.samples ?? null }),
          // then it isn't saved either, or that would replace what is there
          (err) => console.warn(`looper: could not load the reel "${name}":`, err)
        );
      },
      replace(samples) {
        if (kept.name !== void 0) post({ load: kept.name, at: Math.max(since, node.context.currentTime), samples });
      },
      end() {
        playing2().delete(kept);
        document.removeEventListener("visibilitychange", hide);
        post({ save: true });
      }
    };
    playing2().add(kept);
    return kept;
  };
  var reelOf = (node) => node.reel?.name;
  var saveNow = (node) => node.port.postMessage({ save: true });
  var setReel = (node, v, at) => {
    const isNamed = v.looper !== void 0 && v.loopreel !== void 0;
    const name = isNamed ? [v.loopreel].flat().join(":") : void 0;
    if (name !== void 0 || node.reel) (node.reel ??= createKept(node)).set(name, at);
  };
  var endReel = (node) => {
    node.reel?.end();
    delete node.reel;
  };

  // src/effects/reel-waves.ts
  var MOMENTS = 128;
  var LENGTH = 1024;
  var WINDOW = 8192;
  var PARTIALS = 64;
  var LEVEL = 0.4;
  var [SILENCE, LOUD] = [0.02, 0.7];
  var [LOWEST, HIGHEST] = [45, 1200];
  function spectrum(samples) {
    const size = samples.length;
    const [re, im] = [new Float64Array(size), new Float64Array(size)];
    for (let i = 0, j = 0; i < size; i++) {
      re[j] = samples[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
      let bit = size >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
    }
    for (let half = 1; half < size; half *= 2) {
      const [stepRe, stepIm] = [Math.cos(Math.PI / half), -Math.sin(Math.PI / half)];
      for (let from = 0; from < size; from += 2 * half) {
        let [c, s] = [1, 0];
        for (let i = from; i < from + half; i++) {
          const [a, b] = [re[i + half] * c - im[i + half] * s, re[i + half] * s + im[i + half] * c];
          re[i + half] = re[i] - a;
          im[i + half] = im[i] - b;
          re[i] += a;
          im[i] += b;
          [c, s] = [c * stepRe - s * stepIm, c * stepIm + s * stepRe];
        }
      }
    }
    return Float64Array.from({ length: size / 2 }, (_, i) => 4 * Math.hypot(re[i], im[i]) / size);
  }
  function findNote(levels, from, to) {
    const soft = levels.map((x) => Math.sqrt(x));
    let [best, most] = [from, -1];
    for (let note = from; note < to; note *= 2 ** (1 / 48)) {
      let sum2 = 0;
      for (let n = 1; n <= 12 && n * note < levels.length - 2; n++) {
        const at = Math.round(n * note);
        sum2 += 0.84 ** (n - 1) * Math.max(soft[at - 1], soft[at], soft[at + 1]);
      }
      if (sum2 > most) [best, most] = [note, sum2];
    }
    let [sum, weight] = [0, 0];
    for (let n = 1; n <= 12 && n * best < levels.length - 4; n++) {
      let at = Math.round(n * best);
      for (let near = at - 2; near <= at + 2; near++) if (near > 0 && levels[near] > levels[at]) at = near;
      const [a, b, c] = [levels[at - 1], levels[at], levels[at + 1]];
      if (!(b > a && b >= c)) continue;
      sum += n * b * (at + 0.5 * (a - c) / (a - 2 * b + c)) / n;
      weight += n * b;
    }
    return weight ? sum / weight : best;
  }
  function partialsOf(levels, note) {
    return Array.from({ length: PARTIALS }, (_, i) => {
      let sum = 0;
      const to = Math.min(levels.length, (i + 1.5) * note);
      for (let at = Math.max(1, Math.ceil((i + 0.5) * note)); at < to; at++) sum += levels[at] ** 2;
      return Math.sqrt(sum);
    });
  }
  var PHASES = Array.from({ length: PARTIALS }, (_, i) => -Math.PI * i * (i + 1) / PARTIALS);
  var SINES = Float64Array.from({ length: LENGTH }, (_, i) => Math.sin(2 * Math.PI * i / LENGTH));
  var waveOf = (partials) => {
    const wave = new Float32Array(LENGTH);
    const all2 = Math.sqrt(partials.reduce((sum, x) => sum + x * x / 2, 0));
    partials.forEach((level2, n) => {
      const phase = Math.round(PHASES[n] / (2 * Math.PI) * LENGTH) + LENGTH * PARTIALS;
      for (let i = 0; i < LENGTH; i++) wave[i] += level2 * LEVEL / all2 * SINES[((n + 1) * i + phase) % LENGTH];
    });
    return wave;
  };
  async function wavesOf({ samples: [left, right], rate }, from, to) {
    const step = rate / WINDOW;
    const size = to - from;
    const moments = [];
    for (let i = 0; i < MOMENTS; i++) {
      if (i % 8 === 7) await new Promise((resolve) => setTimeout(resolve));
      const start = from + Math.round(i / (MOMENTS - 1) * Math.max(0, size - WINDOW));
      const part = Float32Array.from({ length: WINDOW }, (_, j) => {
        const at = from + (start - from + j) % size;
        return (left[at] + right[at]) / 2;
      });
      const levels = spectrum(part);
      const partials = partialsOf(levels, findNote(levels, LOWEST / step, HIGHEST / step));
      moments.push({ partials, level: Math.hypot(...partials) });
    }
    const loudest = Math.max(...moments.map(({ level: level2 }) => level2));
    const isLoud = ({ level: level2 }) => level2 > LOUD * loudest;
    let loud = moments.find(isLoud);
    return moments.map((moment) => {
      if (isLoud(moment)) loud = moment;
      const heard = moment.level > SILENCE * loudest ? moment : loud;
      return heard ? waveOf(heard.partials) : new Float32Array(LENGTH);
    });
  }
  function createWaves(load) {
    const made = /* @__PURE__ */ new Map();
    const make = async (name, n) => {
      const reel = await load(name);
      if (!reel) return "";
      const size = reel.samples[0].length;
      const edges = [0, ...(reel.markers ?? []).map((x) => Math.round(x * size)), size];
      const count2 = edges.length > 2 ? edges.length : 1;
      const splice = (n % count2 + count2) % count2;
      const waves = await wavesOf(reel, splice ? edges[splice - 1] : 0, splice ? edges[splice] : size);
      return URL.createObjectURL(wav(waves, { channels: 1, rate: 48e3 }));
    };
    return {
      triggerFor: (name) => async (time, value, onended = () => {
      }, cps2) => {
        const v = isControls(value) ? value : {};
        const n = Math.round(Number(v.n) || 0);
        if (!made.has(name)) made.set(name, /* @__PURE__ */ new Map());
        const splices = made.get(name);
        if (!splices.has(n)) splices.set(n, make(name, n));
        const url = await splices.get(n);
        const context = audioController()?.audioContext;
        if (!url || !context) return;
        if (context.currentTime > time) return;
        return globalThis.onTriggerSynth?.(time, { ...v, n: 0 }, onended, [url], cps2, LENGTH);
      },
      // it was saved: what plays goes on with those before until the new ones are there
      async refresh(name) {
        const splices = made.get(name);
        if (!splices) return;
        for (const n of [...splices.keys()]) {
          const url = await make(name, n);
          if (url) splices.set(n, Promise.resolve(url));
        }
      },
      forget: (name) => void made.delete(name)
    };
  }

  // src/effects/reel-sounds.ts
  var FADE = 3e-3;
  var ATTACK = 5e-4;
  var cut = ({ samples, rate }, from, to) => {
    const size = to - from;
    const [attack, fade] = [ATTACK, FADE].map((seconds) => Math.min(size, seconds * rate));
    const parts = samples.map((data) => {
      const part = data.slice(from, to);
      for (let i = 0; i < attack; i++) part[i] *= i / attack;
      for (let i = 0; i < fade; i++) part[size - 1 - i] *= i / fade;
      return part;
    });
    return { samples: parts, rate };
  };
  var soundsOf = (reel) => {
    const size = reel.samples[0].length;
    const edges = [0, ...(reel.markers ?? []).map((x) => Math.round(x * size)), size];
    const splices = edges.slice(1).map((to, i) => cut(reel, edges[i], to));
    return [cut(reel, 0, size), ...splices.length > 1 ? splices : []];
  };
  var addressOf = ({ samples, rate }) => URL.createObjectURL(wav([interleave(samples)], { channels: 2, rate }));
  var refill = (url, { samples, rate }) => {
    const buffer = url === void 0 ? void 0 : globalThis.getLoadedBuffer?.(url);
    if (buffer?.numberOfChannels !== 2 || buffer.length !== samples[0].length || buffer.sampleRate !== rate) return false;
    samples.forEach((data, c) => buffer.copyToChannel(data, c));
    return true;
  };
  function installReelSounds(rt) {
    const files = /* @__PURE__ */ new Map();
    const spares = /* @__PURE__ */ new Map();
    const make = async (name) => {
      const reel = await reels.load(name);
      return reel ? soundsOf(reel).map(addressOf) : [];
    };
    const triggerFor = (name) => async (time, value, onended = () => {
    }) => {
      if (!files.has(name)) files.set(name, make(name));
      return globalThis.onTriggerSample?.(time, isControls(value) ? value : {}, onended, await files.get(name));
    };
    const keyOf = (name) => name.toLowerCase().replace(/\s+/g, "_");
    const isOurs = (name) => !!globalThis.soundMap?.get()[keyOf(name)]?.data?.isReel;
    const put = (name, trigger, data) => {
      if (isOurs(name) || !globalThis.soundMap?.get()[keyOf(name)])
        registerSound(name, trigger, { ...data, isReel: true });
    };
    const waves = createWaves(reels.load);
    const waveName = (name) => "wt_" + name;
    const added = /* @__PURE__ */ new Set();
    const add = (name) => {
      if (added.has(name)) return;
      added.add(name);
      put(name, triggerFor(name), { type: "reel" });
      put(waveName(name), waves.triggerFor(name), { type: "wavetable", tables: [name] });
    };
    const remove = (name) => {
      added.delete(name);
      files.delete(name);
      spares.delete(name);
      waves.forget(name);
      for (const sound of [name, waveName(name)]) if (isOurs(sound)) globalThis.soundMap.setKey(keyOf(sound), void 0);
    };
    const changed = async (name) => {
      if (!(await reels.names()).includes(name)) return remove(name);
      add(name);
      await waves.refresh(name);
      const reel = files.has(name) && await reels.load(name);
      if (!reel) return;
      const before = await files.get(name);
      const spare = spares.get(name) ?? [];
      const urls = soundsOf(reel).map((sound, n) => refill(spare[n], sound) ? spare[n] : addressOf(sound));
      await Promise.all(urls.map((_, n) => globalThis.getSampleBufferSource?.({ s: name, n }, urls).catch(() => {
      })));
      files.set(name, Promise.resolve(urls));
      spares.set(name, before);
      const old = spare.filter((url) => !urls.includes(url));
      setTimeout(() => old.forEach((url) => URL.revokeObjectURL(url)), 1e4);
    };
    reels.names().then(
      (names2) => names2.forEach(add),
      () => {
      }
      // no storage: then there are none
    );
    rt.onCleanup(() => {
      if (!rt.reinstalling) added.forEach(remove);
    });
    let last = Promise.resolve();
    return (name) => {
      last = last.then(() => changed(name)).catch((err) => console.warn(`looper: the sound of "${name}":`, err));
    };
  }

  // src/effects/loops.ts
  var watchLayers = (node) => {
    node.port.addEventListener("message", ({ data }) => {
      if ("layer" in data) node.layer = data.layer;
      if ("over" in data && node.values) extensions().forEach((x) => x.sendBack?.(node.values, "looprecord"));
    });
    node.port.start();
    return node;
  };
  var setByHand = (node, v) => {
    node.isByHand = v.looprecord !== void 0 || Number(v.looprounds) > 0;
    node.values = v;
  };
  var ask = (node, message, answer) => new Promise((resolve) => {
    const hear = ({ data }) => {
      if (!(answer in data)) return;
      node.port.removeEventListener("message", hear);
      resolve(data[answer]);
    };
    node.port.addEventListener("message", hear);
    node.port.start();
    node.port.postMessage(message);
  });
  function installLoops(rt, nodeOn) {
    const { say, latest } = createMessages();
    const mixLoop = () => extensions().find((x) => x.mixLoop)?.mixLoop();
    const find2 = (track) => {
      if (track === 0) return { name: "master", nodes: [mixLoop()].filter((node) => !!node) };
      const { name, orbits } = extensions().find((x) => x.orbitsOf)?.orbitsOf(track) ?? {
        name: String(track),
        orbits: [Number(track)]
      };
      return { name, nodes: orbits.map(nodeOn).filter((node) => !!node) };
    };
    const undo = async (track) => {
      const { name, nodes } = find2(track);
      const answers = await Promise.all(nodes.map((node) => ask(node, { undo: true }, "undone")));
      say(answers.includes(true) ? `${name}: last layer undone` : `${name}: no layer to undo`);
    };
    let last = null;
    const setMarkers = async (name, markers2) => {
      const before = await reels.setMarkers(name, markers2);
      if (!before) return say(`${name}: no such reel`);
      last = { at: performance.now(), name, markers: before };
      const count2 = ((await reels.load(name))?.markers ?? []).length + 1;
      say(`${name}: ${count2} splice${count2 > 1 ? "s" : ""}`, UNDO);
    };
    const undoMarkers = async () => {
      const { name, markers: markers2 } = last;
      await setMarkers(name, markers2);
      last = null;
      say(`${name}: marker undone`);
    };
    const mark = async (track) => {
      const { name, nodes } = find2(track);
      const node = nodes.find(reelOf);
      if (!node) return say(`${name}: only a loop with a name has splices, see loopreel`);
      const reel = reelOf(node);
      const context = node.context;
      const heard = context.currentTime - (context.outputLatency || 0);
      saveNow(node);
      const place = await ask(node, { mark: heard }, "marked");
      if (place !== null) await setMarkers(reel, [...(await reels.load(reel))?.markers ?? [], place]);
    };
    const exportReels = async () => {
      say(await reels.exportAll() ? "reels exported" : "no reels to export");
    };
    const importReels = async () => {
      const { added, left } = await reels.importFiles();
      const parts = Object.entries({ reels: added, "not a sound": left }).filter(([, names2]) => names2.length);
      if (parts.length) say(parts.map(([what, names2]) => `${what}: ${names2.join(", ")}`).join(", "));
    };
    const arm = {
      code: "KeyL",
      label: "L",
      doc: "loops of looper()",
      more: [
        ["+1-9", "undo the last layer of a track"],
        ["+Shift+1-9", "start a splice"],
        ["+0", "the same for master"],
        ["+E", "export the reels"],
        ["+I", "import"]
      ],
      hint: () => ({
        title: "LOOP",
        keys: [
          ["1-9", "undo layer"],
          ["0", "of master"],
          [SHIFT, "splice"],
          ["E", "export"],
          ["I", "import"]
        ]
      }),
      digit: (n, e) => void (e.shiftKey ? mark(n) : undo(n)),
      keys: { KeyE: () => void exportReels(), KeyI: () => void importReels() },
      message: latest
    };
    const layerOf = (node, name) => {
      if (!node?.isByHand || !node.layer) return [];
      const { number: number2, start, seconds } = node.layer;
      const left = Math.max(0, start + seconds - node.context.currentTime) * cps();
      return [`layer ${number2} of ${name}: ${left.toFixed(1)} left`];
    };
    const status = (isSilent) => {
      const now = Object.keys(audioController()?.nodes ?? {}).flatMap((orbit) => {
        const names2 = extensions().find((x) => x.tracksOn)?.tracksOn(+orbit) ?? [];
        return isSilent(+orbit) ? [] : layerOf(nodeOn(+orbit), names2.join(" + "));
      });
      return [.../* @__PURE__ */ new Set([...now, ...layerOf(mixLoop(), "master")])];
    };
    const markers = async (name) => (await reels.load(name))?.markers ?? [];
    globalThis.loops = { undo, reels: reels.names, clearReel: reels.clear, markers, setMarkers, exportReels, importReels };
    rt.onCleanup(
      extend("loops", {
        arms: [arm],
        status,
        undo: () => last && { at: last.at, run: undoMarkers },
        reelChanged: installReelSounds(rt)
      })
    );
    rt.onCleanup(() => Reflect.deleteProperty(globalThis, "loops"));
  }

  // src/effects/per-grain.ts
  var MANY = 128;
  var CHECK = 30;
  var PROBE = 4;
  var LATER = 37e-4;
  var COUNTED = 64;
  var PATTERN = /* @__PURE__ */ Symbol.for("strudel-scripts.perGrain");
  var patternOf = (value) => value && typeof value === "object" ? value[PATTERN] : void 0;
  function installPerGrain(rt) {
    Pattern.prototype.perGrain = function() {
      const value = Object.defineProperty({ toString: () => "per grain" }, PATTERN, { value: this });
      return signal(() => value);
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "perGrain"));
  }
  var ask2 = (pat, begin, end2) => pat.queryArc(begin, end2, { heard: true });
  var stepsIn = (pat, cycle) => ask2(pat, cycle, cycle + 1).filter(({ whole, part }) => whole && whole.begin.valueOf() === part.begin.valueOf()).sort((a, b) => a.part.begin.valueOf() - b.part.begin.valueOf()).map(({ value }) => Number(value));
  var counts = /* @__PURE__ */ new WeakMap();
  var countsOf = (pat) => {
    if (!counts.has(pat)) {
      const moves = ask2(pat, 0, 1).some(({ whole }) => !whole);
      counts.set(pat, moves ? null : Array.from({ length: COUNTED }, (_, cycle) => stepsIn(pat, cycle).length));
    }
    return counts.get(pat);
  };
  function valuesOf(pat, from, many, apart, later = 0) {
    const steps = countsOf(pat);
    if (!steps)
      return Array.from({ length: many }, (_, i) => {
        const at = (from + i) * apart + later;
        return Number(ask2(pat, at, at)[0]?.value);
      });
    const all2 = steps.reduce((sum, count2) => sum + count2, 0);
    if (!all2) return [];
    let skip = from - Math.floor(from / all2) * all2;
    let cycle = 0;
    while (skip >= steps[cycle]) skip -= steps[cycle++];
    cycle += Math.floor(from / all2) * COUNTED;
    const values = [];
    for (const last = cycle + MANY * COUNTED; values.length < skip + many && cycle < last; cycle++)
      values.push(...stepsIn(pat, cycle));
    return values.slice(skip, skip + many);
  }
  var createFeed = (node) => {
    let patterns = {};
    let since = 0;
    let density = 0;
    let first = 0;
    let probe = "";
    let timer;
    const read = (from, many) => {
      const { cycle, origin } = grainClock();
      const other = Math.round(((startOf(0) ?? 0) - origin) / cycle * density);
      const values = {};
      EACH.forEach((name, i) => {
        const pat = patterns[name];
        if (!pat) return;
        const list = valuesOf(pat, from - other, many, 1 / (density || 1), i * LATER);
        if (list.length) values[name] = list.map((value) => grainLimits(name, value));
      });
      return values;
    };
    const send = (from) => {
      first = from;
      try {
        const message = { at: since, from, density, values: read(from, MANY) };
        node.port.postMessage(message);
        probe = JSON.stringify(read(from, PROBE));
      } catch (err) {
        console.warn("perGrain:", err);
      }
    };
    const check = () => {
      try {
        if (JSON.stringify(read(first, PROBE)) !== probe) node.port.postMessage({ again: true });
      } catch (_) {
      }
    };
    node.port.onmessage = ({ data }) => {
      if (!("grain" in data)) return;
      density = data.density;
      send(data.grain);
    };
    return {
      set(v, at) {
        const now = Object.fromEntries(EACH.map((name) => [name, patternOf(v[name])]));
        if (EACH.every((name) => now[name] === patterns[name])) return;
        patterns = now;
        since = at;
        density = Math.fround(grainLimits("graindensity", Number(v.graindensity ?? NaN)));
        const { cycle, origin } = grainClock();
        send(density ? Math.floor((at - origin) / cycle * density) - 1 : 0);
        clearInterval(timer);
        timer = EACH.some((name) => patterns[name]) ? setInterval(check, CHECK) : void 0;
      },
      stop() {
        clearInterval(timer);
        node.port.onmessage = null;
      }
    };
  };
  var isWarned = false;
  var feedGrains = (node, v, at) => {
    const wrong = GRAIN_CONTROLS.filter((name) => patternOf(v[name]) && !EACH.includes(name));
    if (wrong.length && !isWarned) console.warn(`perGrain: ${wrong.join(", ")} can't be different for each grain`);
    isWarned = wrong.length > 0;
    if (node.perGrain || EACH.some((name) => patternOf(v[name]))) (node.perGrain ??= createFeed(node)).set(v, at);
  };
  var stopFeeding = (node) => {
    node.perGrain?.stop();
    delete node.perGrain;
  };

  // src/effects/diode.ts
  var SETTINGS3 = {
    diode: [0, 0, 1],
    // default, from, to
    diodefreq: [800, 10, 18e3],
    // Hz
    diodeq: [0.5, 0, 1],
    diodesalt: [0, 0, 1],
    diodelp: [1, 0, 3],
    // what goes in
    diodehp: [0, 0, 3]
  };
  var DIODE_CONTROLS = Object.keys(SETTINGS3);
  var diodeDefault = (control) => SETTINGS3[control][0];
  function createDiode(rate) {
    const VOLT = 0.0455;
    const INPUT = 0.0163 / 0.3 / VOLT;
    const GAIN = 1 + 68 / 3.9;
    const SINGS = 7.598;
    const MOST3 = 10 ** (-5.5 / 20) * GAIN;
    const MARK = 0.9;
    const CLIP = 0.56;
    const PITCH = 0.317;
    const OUT = 1.3;
    const SALT = 1.85;
    const OCTAVES = 12.6;
    const TOP = 4e4;
    const SMOOTH2 = 1 - Math.exp(-1 / (2e-3 * rate));
    const FADE5 = 1 - Math.exp(-1 / (0.01 * rate));
    const pace = (times) => {
      const seconds = 1 / (rate * times);
      const [average, before, amplifier, after] = [9, 18500, 10600, 23e3].map(
        (hz) => 1 - Math.exp(-2 * Math.PI * hz * seconds)
      );
      return { times, seconds, average, before, amplifier, after };
    };
    const [PLAIN, SALTED] = [pace(2), pace(4)];
    const clip = (x) => {
      const by = Math.abs(x / CLIP);
      return by < 0.01 ? x : x / (1 + by * by * by * by * by) ** 0.2;
    };
    const resonance = (q) => q < MARK ? SINGS * (1 - (1 - q / MARK) ** 1.5) : SINGS + (MOST3 - SINGS) * (q - MARK) / (1 - MARK);
    const QUIET = 0.5;
    const limited = (x) => Math.min(30, Math.max(-30, x));
    const createCore = () => {
      const held = new Float64Array(7);
      const v = new Float64Array(7);
      const flow = new Float64Array(7);
      const pass = new Float64Array(8).fill(1);
      const rest = new Float64Array(7);
      rest[0] = 1;
      const [diag, rhs, column, above] = [0, 0, 0, 0].map(() => new Float64Array(7));
      const step = (low, high, half, k) => {
        for (let i = 0; i < 7; i++) rhs[i] = 0;
        for (let tries = 0; tries < 8; tries++) {
          if (tries > 0) for (let i = 1; i < 7; i++) pass[i] = Math.exp(limited(v[i - 1] - v[i]));
          pass[0] = Math.exp(limited(low - v[0]));
          pass[7] = Math.exp(limited(v[6] - low));
          for (let i = 0; i < 7; i++) {
            const on = i === 0 || i === 6 ? k * v[3] : high;
            const off = v[i] - on - held[i] - half * (flow[i] + pass[i] - pass[i + 1]);
            rhs[i] = -off;
            diag[i] = 1 + half * (pass[i] + pass[i + 1]);
            column[i] = i === 0 || i === 6 ? k : 0;
          }
          for (let i = 0; i < 7; i++) {
            const below = i ? -half * pass[i] : 0;
            const pivot = diag[i] - (i ? below * above[i - 1] : 0);
            above[i] = -half * pass[i + 1] / pivot;
            rhs[i] = (rhs[i] - (i ? below * rhs[i - 1] : 0)) / pivot;
            column[i] = (column[i] - (i ? below * column[i - 1] : 0)) / pivot;
          }
          for (let i = 5; i >= 0; i--) {
            rhs[i] -= above[i] * rhs[i + 1];
            column[i] -= above[i] * column[i + 1];
          }
          const middle = rhs[3] / (1 - column[3]);
          let most = 0;
          for (let i = 0; i < 7; i++) {
            const by = rhs[i] + column[i] * middle;
            v[i] += Math.min(2, Math.max(-2, by));
            most = Math.max(most, Math.abs(by));
          }
          if (most < 2e-3) break;
        }
        for (let i = 0; i < 8; i++) pass[i] = Math.exp(limited((i === 0 ? low : v[i - 1]) - (i === 7 ? low : v[i])));
        for (let i = 0; i < 7; i++) {
          held[i] = v[i] - (i === 0 || i === 6 ? k * v[3] : high);
          flow[i] = pass[i] - pass[i + 1];
        }
      };
      return {
        // returns volts
        run(low, high, hz, k, salt) {
          const { times, seconds, average, before, amplifier, after } = salt > 1e-6 || Math.abs(rest[4]) > 1e-6 ? SALTED : PLAIN;
          let fed = rest[0];
          let mean = rest[1];
          let smooth = rest[2];
          let louder = rest[3];
          let salted = rest[4];
          const lastLow = rest[5];
          const lastHigh = rest[6];
          let sum = 0;
          for (let n = 1; n <= times; n++) {
            const part = n / times;
            const now2 = Math.min(TOP, Math.max(5, hz * 2 ** (-OCTAVES * salted)));
            step(
              lastLow + (low - lastLow) * part,
              lastHigh + (high - lastHigh) * part,
              2 * Math.PI * now2 / PITCH * (seconds / 2),
              k * fed
            );
            const out = GAIN * VOLT * v[3];
            const cut2 = clip(out);
            fed = Math.abs(out) < 1e-3 ? 1 : cut2 / out;
            smooth += (2 * Math.abs(cut2) - smooth) * before;
            mean += (smooth - mean) * average;
            louder += (salt * SALT * (smooth - mean) - louder) * amplifier;
            salted += (clip(louder) - salted) * after;
            sum += cut2;
          }
          rest[0] = fed;
          rest[1] = mean;
          rest[2] = smooth;
          rest[3] = louder;
          rest[4] = salted;
          rest[5] = low;
          rest[6] = high;
          return sum / times;
        },
        all: [held, v, flow, pass, rest],
        become(other) {
          this.all.forEach((list, i) => list.set(other[i]));
        },
        clear() {
          for (const list of this.all) list.fill(0);
          pass.fill(1);
          rest[0] = 1;
        }
      };
    };
    const cores = [createCore(), createCore()];
    const now = { freq: 0, q: 0, salt: 0, lp: 0, hp: 0 };
    let last;
    let amount = 0;
    let isStereo = false;
    const NONE = [0];
    return function play(input, output, p) {
      const { diodefreqby: by = NONE, open: open2 = 1 } = p;
      if (p.diode > 0) last = { ...p };
      for (let i = 0; i < output[0].length; i++) {
        const left = input[0]?.[i] ?? 0;
        const right = (input[1] ?? input[0])?.[i] ?? 0;
        const isNew = amount === 0;
        amount += (p.diode - amount) * FADE5;
        if (p.diode === 0 && amount < 1e-5) amount = 0;
        let a = left;
        let b = right;
        if (last && amount > 0) {
          const speed = isNew ? 1 : SMOOTH2;
          now.freq += (Math.log2(last.diodefreq) - now.freq) * speed;
          now.q += ((open2 > 0.5 ? last.diodeq : Math.min(last.diodeq, QUIET)) - now.q) * speed;
          now.salt += (last.diodesalt - now.salt) * speed;
          now.lp += (last.diodelp - now.lp) * speed;
          now.hp += (last.diodehp - now.hp) * speed;
          if (!isStereo && left !== right) {
            isStereo = true;
            cores[1].become(cores[0].all);
          }
          const hz = Math.min(18e3, Math.max(10, 2 ** now.freq + by[by.length > 1 ? i : 0]));
          const filter = (x, c) => {
            const hiss = (Math.random() - 0.5) * 1e-5;
            return OUT * cores[c].run(x * INPUT * now.lp + hiss, x * INPUT * now.hp, hz, resonance(now.q), now.salt ** 2);
          };
          a = filter(left, 0);
          b = isStereo ? filter(right, 1) : a;
        } else if (!isNew) {
          cores.forEach((core) => core.clear());
          isStereo = false;
        }
        output[0][i] = left + (a - left) * amount;
        if (output[1]) output[1][i] = right + (b - right) * amount;
      }
    };
  }
  var diode = defineWorklet(
    "diode",
    [
      ...DIODE_CONTROLS.map((name) => {
        const [defaultValue, minValue, maxValue] = SETTINGS3[name];
        return { name, defaultValue, minValue, maxValue };
      }),
      byMod("diodefreqby"),
      { name: "open", defaultValue: 1, minValue: 0, maxValue: 1 }
    ],
    { createDiode },
    `createDiode(sampleRate)`
  );

  // src/synths/resonator.ts
  function createFilter() {
    let [g, r, h] = [0, 1, 1];
    const held = new Float64Array(2);
    return {
      tune(f, q) {
        g = Math.tan(Math.PI * Math.min(0.497, f));
        r = 1 / q;
        h = 1 / (1 + r * g + g * g);
      },
      lowpass(x) {
        const a = held[0];
        const b = held[1];
        const high = (x - r * a - g * a - b) * h;
        const band = g * high + a;
        const low = g * band + b;
        held[0] = g * high + band;
        held[1] = g * band + low;
        return low;
      }
    };
  }
  function createModes(rate) {
    const COUNT = 60;
    const [g, r, h, a, b, gain] = Array.from({ length: 6 }, () => new Float64Array(COUNT));
    let count2 = COUNT;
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
      for (let i = 0; i < count2; i++) {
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
          for (let i = 0; i < count2; i++) gain[i] = (i % 2 ? -0.5 : 0.5) * (1 + Math.cos(2 * Math.PI * position * i));
          at = position;
        }
        if (now !== was) tune(f, structure, brightness, seconds);
        was = now;
      },
      add(input, output, length, isStruck) {
        for (let i = 0; i < count2; i++) {
          if (!g[i]) continue;
          const [gi, ri, hi, level2] = [g[i], r[i], h[i], gain[i]];
          let [x, y] = [a[i], b[i]];
          for (let j = 0; j < length; j++) {
            const high = (0.125 * input[j] - ri * x - gi * x - y) * hi;
            const band = gi * high + x;
            x = gi * high + band;
            y += 2 * gi * band;
            output[j] += level2 * band;
          }
          a[i] = x;
          b[i] = y;
        }
        if (!isStruck) while (count2 && Math.abs(a[count2 - 1]) + Math.abs(b[count2 - 1]) < 1e-7) count2--;
      }
    };
  }
  function createString(rate, filter) {
    const size = 2 ** Math.ceil(Math.log2(rate / 11));
    const line = new Float32Array(size);
    const total = new Float64Array(size);
    const last = size - 1;
    const KICK = 0.04;
    let now = 0;
    const from = [NaN, 0, 0, 0, 0, 0];
    const by = [0, 0, 0, 0, 0, 0];
    const state = { added: 0, x1: 0, x2: 0, loud: 0, most: 0, touch: 0, level: 0, limit: 0 };
    const PARTS = [0.17, 0.22];
    const passes = PARTS.map(() => new Float32Array(0));
    let lengths = [0, 0];
    const read = (delay) => {
      const whole = Math.floor(delay);
      const f = delay - whole;
      const at = now - whole;
      const y0 = line[at + 1 & last];
      const y1 = line[at & last];
      const y2 = line[at - 1 & last];
      const y3 = line[at - 2 & last];
      const c = (y2 - y0) * 0.5;
      const v = y1 - y2;
      const w = c + v;
      const d = w + v + (y3 - y1) * 0.5;
      return ((d * f - w - d) * f + c) * f + y1;
    };
    const around = (delay, wide) => {
      const from2 = Math.min(last - 1, Math.round(delay + wide));
      const to = Math.max(1, Math.round(delay - wide));
      return (total[now - to & last] - total[now - from2 - 1 & last]) / (from2 - to + 1);
    };
    return function add(input, output, length, [f, buzz, brightness, damping, position, clang = 0], sum) {
      const delay = Math.min(size - 4, Math.max(4, 1 / f));
      const seconds = 0.07 * 2 ** (8 * damping * (2 - damping));
      const cutoff = Math.min(24 + 48 * damping * damping + 24 * brightness * brightness, 96);
      const edge = Math.min(0.497, f * 2 ** (cutoff / 12));
      filter.tune(edge, 0.5);
      const late = f + Math.atan(Math.tan(Math.PI * f) / Math.tan(Math.PI * edge)) / Math.PI;
      const amounts = [clang, -clang];
      const wanted = PARTS.map((part) => clang ? Math.max(1, Math.round(part * delay)) : 0);
      const isOther = wanted.some((length2, i) => Math.abs(length2 - lengths[i]) > 0.15 * length2 || !length2 !== !lengths[i]);
      if (isOther) lengths = wanted;
      const passed = lengths.reduce((sum2, length2, i) => {
        const least = (1 + amounts[i]) / (1 - amounts[i]);
        return sum2 + (length2 && Math.atan(least * Math.tan(Math.PI * f * length2)) / (Math.PI * f));
      }, 0);
      const to = [
        Math.max(3, delay * (1 - late) - passed),
        0.5 - 0.9 * Math.abs(position - 0.5),
        // not all the way to the end, where it would hardly sound
        buzz,
        delay,
        10 ** (-3 * delay / (seconds * rate)),
        Math.min(1, brightness) ** 2
      ];
      const isNew = isNaN(from[0]);
      if (isOther && !isNew) from[0] = to[0];
      if (isOther && clang) {
        passes.forEach((pass, n) => {
          if (!pass.length) passes[n] = new Float32Array(size);
          for (let i = 1; i <= lengths[n]; i++) passes[n][now - i & last] = read(to[0] + i + (n ? lengths[0] : 0));
        });
      }
      for (let i = 0; i < to.length; i++) {
        if (isNew) from[i] = to[i];
        by[i] = (to[i] - from[i]) / length;
      }
      let [time, pluck, buzzing, cycle, loss, light] = from;
      let { added, x1, x2, loud, most, touch, level: level2, limit } = state;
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
          level2 = Math.max(Math.abs(s), level2 * (1 - 0.3 / cycle));
          if (Math.abs(input[j]) > 1e-4) limit = Math.max(limit, level2);
          limit *= loss ** (1 / cycle);
          s += (now2 - touch) * cycle * KICK * buzzing * Math.sqrt(calm) * Math.max(0, 1 - level2 / (limit + 1e-9));
          touch = now2;
        }
        if (lengths[0])
          for (let i2 = 0; i2 < 2; i2++) {
            const old = passes[i2][now - lengths[i2] & last];
            const back2 = s + amounts[i2] * old;
            passes[i2][now & last] = back2;
            s = old - amounts[i2] * back2;
          }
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
        const p = line[now - i & last];
        const q = line[now - i - 1 & last];
        const heard = s - (p + (q - p) * (back - i));
        output[j] += heard;
        if (sum) sum[j] = heard;
      }
      for (let i = 0; i < to.length; i++) from[i] = to[i];
      Object.assign(state, { added, x1, x2, loud, most, touch, level: level2, limit });
    };
  }
  function tightenString(structure) {
    const slack = Math.max(0, 1 - 2 * structure);
    const tight = Math.max(0, 2 * structure - 1);
    return { sag: 4 * slack ** 2, buzz: slack, clang: 0.5 * tight };
  }
  function tuneStrings(structure) {
    const NOTES2 = [-24, -12, -7.01955, 0, 7.01955, 12, 19.01955, 24, 24];
    const strings = [0];
    for (let x = structure; strings.length < 5; x += (1 - x) * 0.2) {
      const i = Math.min(7, Math.floor(x * 7));
      const f = x * 7 - i;
      const near = f < 0.5 ? 0.5 * (2 * f) ** 16 : 1 - 0.5 * (2 - 2 * f) ** 16;
      strings.push(NOTES2[i] + (NOTES2[i + 1] - NOTES2[i]) * near);
    }
    return [...strings, strings[0] + 0.013, strings[1] + 0.011, strings[2] + 7e-3];
  }
  var STRUCTURE = { modal: 0.78, string: 0.5, sympathetic: 0.4 };
  var POSITION = { modal: 0.3, string: 0.2, sympathetic: 0.3 };
  function createBody(rate, model, parts) {
    const isModal = model === "modal";
    const modes = parts.createModes(isModal ? rate : 1);
    const strings = Array.from(
      { length: isModal ? 0 : model === "string" ? 1 : 8 },
      () => parts.createString(rate, parts.createFilter())
    );
    const SPEEDS = [0.5, 0.4, 0.35, 0.23, 0.211, 0.2, 0.171, 0.171];
    const DRIFT = 0.3;
    const burst = parts.createFilter();
    let along = new Float64Array(0);
    let time = 0;
    return {
      // Makes what strikes it softer or harder. `force` makes up for that, or dark notes are hard to hear.
      soften(f, brightness) {
        const cutoff = Math.min(0.499, f * 2 ** (8 * (brightness * (2 - brightness) - 0.5)));
        burst.tune(isModal ? cutoff : cutoff * 8, isModal ? 1.5 : 1);
        return { cutoff, force: 1 + 7 * (1 - brightness) ** 3 };
      },
      burst: burst.lowpass,
      // Adds to the output. `pull` is how far a slack string is pulled from its pitch, from 0 to 1. With `isStruck`, all of its
      // partials stay, as it can be struck again.
      ring(input, output, length, f, { structure, brightness, damping, position }, pull, isStruck) {
        if (isModal) {
          modes.set(f, structure, brightness, 0.07 * 2 ** (8 * damping * (2 - damping)), position);
          modes.add(input, output, length, isStruck);
        } else if (model === "string") {
          const { sag, buzz, clang } = parts.tightenString(structure);
          const rattle = buzz * Math.min(1, Math.sqrt(300 / (f * rate)));
          const own = Math.min(0.45, f * 2 ** (sag * pull / 12));
          const light = 1 - (1 - brightness) ** 2.5;
          const moved = position + 0.3 * (0.5 - position) * (0.5 - 0.5 * Math.cos(2 * Math.PI * DRIFT * time / rate));
          strings[0](input, output, length, [own, rattle, light, 0.95 * damping, moved, clang]);
        } else {
          if (along.length < length) along = new Float64Array(length);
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
        time += length;
      }
    };
  }
  function createLeveler() {
    const LOUDNESS = 0.6;
    let loudest = 0.5;
    return (sample) => {
      const now = Math.abs(sample);
      loudest += (now > loudest ? 0.05 : 2e-5) * (now - loudest);
      const x = 0.8 * sample / Math.max(1, loudest);
      return LOUDNESS * x * (27 + x * x) / (27 + 9 * x * x);
    };
  }
  function createResonator(rate, start, model, parts) {
    const BLOCK = 32;
    const PICK = 0.8;
    const isModal = model === "modal";
    const body = parts.createBody(rate, model, parts);
    const limit = parts.createLeveler();
    const SAG = 0.09 * rate;
    const [input, output] = Array.from({ length: 2 }, () => new Float64Array(BLOCK));
    let level2 = 1;
    let time = -1;
    let quiet = 0;
    let isOver = false;
    let [click, repeat] = [0, 0];
    let noise = new Float64Array(0);
    let [pick, release] = [0, 1];
    let [dcIn, dcOut] = [0, 0];
    const echo = new Float64Array(256);
    let wait = 1;
    const strike = (f, brightness, position) => {
      const { cutoff, force } = body.soften(f, brightness);
      if (isModal) {
        click = 0.175 * force * 2 ** (2 * cutoff * cutoff) / cutoff;
        return;
      }
      wait = (position * 0.9 + 0.05) / f;
      noise = new Float64Array(Math.max(1, Math.floor(wait))).map(() => 2 * Math.random() - 1);
      const strength = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length);
      noise = noise.map((x) => 0.577 * force * x / (strength || 1));
      while (wait >= 255) wait /= 2;
      repeat = (1 - position) * 0.8;
      if (model !== "string") return;
      pick = PICK;
      release = 0.08 / f * 2 ** (3 * (0.5 - brightness));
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
        x = body.burst(x) * Math.sqrt(1 - pick);
        if (pick) x += pick * Math.exp(-(time + i) / release);
        if (!isModal) {
          dcOut = dcOut * (1 - 10 / rate) + x - dcIn;
          dcIn = x;
          x = dcOut;
        }
        input[i] = x;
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
      const step = (between(params.level) - level2) / out.length;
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
          strike(f, brightness, position);
          time = 0;
        }
        excite(length);
        output.fill(0);
        const settings = { structure, brightness, damping, position };
        body.ring(input, output, length, f, settings, Math.exp(-time / SAG), time < rate / 10);
        for (let j = 0; j < length; j++) {
          level2 += step;
          const y = level2 * limit(output[j]);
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
    { createFilter, createModes, createString, tuneStrings, tightenString, createBody, createLeveler, createResonator },
    `createResonator(sampleRate, options.start * sampleRate, options.model, { createFilter, createModes, createString, tuneStrings, tightenString, createBody, createLeveler })`
  );

  // src/effects/glow.ts
  var MODELS = ["modal", "string", "sympathetic"];
  var SETTINGS4 = {
    glow: [0, 0, 1],
    // default, from, to
    glowstructure: [-1, -1, 1],
    // below 0, it is what suits the model
    glowbrightness: [0.5, 0, 1],
    glowdamping: [0.5, 0, 1],
    glowposition: [-1, -1, 1]
    // the same
  };
  var GLOW_CONTROLS = Object.keys(SETTINGS4);
  var glowDefault = (control) => SETTINGS4[control][0];
  var DEFAULT_NOTE = 48;
  var NOTES = ["note0", "note1", "note2", "note3"];
  var EACH2 = MODELS.map((model) => ({ model, structure: STRUCTURE[model], position: POSITION[model] }));
  function createGlow(rate, parts, models) {
    const BLOCK = 32;
    const RINGING = [8, 8, 6];
    const GAIN = [1.6, 1, 0.6];
    const SMOOTH2 = 1 - Math.exp(-1 / (0.01 * rate));
    const LOWS = 1 - Math.exp(-2 * Math.PI * 10 / rate);
    const SAG = Math.exp(-1 / (0.09 * rate));
    const FADE5 = BLOCK / (0.01 * rate);
    const QUIET = 1e-5;
    let voices = [];
    let last;
    let was = "";
    let [amount, offset, pull] = [0, 0, 0];
    const limit = parts.createLeveler();
    const [struck, input, output, sum] = Array.from({ length: 4 }, () => new Float64Array(BLOCK));
    const create = (model, note) => ({
      model,
      note,
      isStruck: true,
      level: 1,
      quiet: 0,
      body: parts.createBody(rate, models[model].model, parts)
    });
    const choose2 = (p) => {
      const notes = [p.note0, p.note1, p.note2, p.note3].filter((note) => note >= 0);
      if (was === (was = [p.model, ...notes].join())) return;
      const before = voices.filter((voice) => voice.level === 1 && voice.model === p.model);
      voices.forEach((voice) => voice.isStruck = false);
      const isFree = (voice) => !voice.isStruck;
      for (const note of notes) {
        const same = before.filter(isFree).find((voice2) => voice2.note === note);
        const near = same ?? before.filter(isFree).find((voice2) => Math.abs(voice2.note - note) < 1);
        const voice = near ?? create(p.model, note);
        if (!near) voices.push(voice);
        voice.note = note;
        voice.isStruck = true;
      }
      const others = voices.filter((voice) => !voice.isStruck && voice.level === 1);
      const most = Math.max(0, RINGING[p.model] - notes.length);
      others.slice(0, Math.max(0, others.length - most)).forEach((voice) => voice.level -= FADE5);
    };
    const ring = (voice, p, length) => {
      const { model, note, body } = voice;
      const between = (x) => 0.9995 * Math.min(1, Math.max(0, x));
      const settings = {
        structure: between(p.glowstructure < 0 ? models[model].structure : p.glowstructure),
        brightness: between(p.glowbrightness),
        damping: between(p.glowdamping),
        position: between(p.glowposition < 0 ? models[model].position : p.glowposition)
      };
      const f = Math.min(0.45, Math.max(8 / rate, 440 * 2 ** ((note - 69) / 12) / rate));
      const force = GAIN[model] * body.soften(f, settings.brightness).force;
      for (let i = 0; i < length; i++) input[i] = body.burst(voice.isStruck ? struck[i] * force : 0);
      output.fill(0);
      body.ring(input, output, length, f, settings, Math.min(1, pull), true);
      let peak = 0;
      const step = voice.level < 1 ? -FADE5 / BLOCK : 0;
      for (let j = 0; j < length; j++) {
        const x = output[j] * Math.max(0, voice.level);
        voice.level += step;
        peak = Math.max(peak, Math.abs(x));
        sum[j] += x;
      }
      voice.quiet = peak > QUIET ? 0 : voice.quiet + length;
    };
    return function play(from, to, p) {
      if (p.glow > 0) {
        if (!last) amount = p.glow;
        last = { ...p };
        choose2(last);
      }
      const size = to[0].length;
      for (let i = 0; i < size; i += BLOCK) {
        const length = Math.min(BLOCK, size - i);
        let isHeard = false;
        const before = amount;
        for (let j = 0; j < length; j++) {
          amount += (p.glow - amount) * SMOOTH2;
          if (p.glow === 0 && amount < 1e-5) amount = 0;
          const left = from[0]?.[i + j] ?? 0;
          const x = (left + ((from[1] ?? from[0])?.[i + j] ?? 0)) / 2;
          offset += (x - offset) * LOWS;
          struck[j] = (x - offset) * amount * (2 - amount);
          isHeard ||= Math.abs(struck[j]) > QUIET;
          pull = Math.max(Math.abs(struck[j]), pull * SAG);
        }
        sum.fill(0);
        if (last) {
          for (const voice of voices)
            if (isHeard && voice.isStruck || voice.quiet < 0.1 * rate) ring(voice, last, length);
        }
        voices = voices.filter((voice) => voice.level > 0 && (voice.isStruck || voice.quiet < 0.1 * rate));
        let now = before;
        for (let j = 0; j < length; j++) {
          now += (p.glow - now) * SMOOTH2;
          if (p.glow === 0 && now < 1e-5) now = 0;
          const wet = limit(sum[j]);
          const dry = (1 - now) * (1 + now);
          const [left, right] = [from[0]?.[i + j] ?? 0, (from[1] ?? from[0])?.[i + j] ?? 0];
          to[0][i + j] = left * dry + wet;
          if (to[1]) to[1][i + j] = right * dry + wet;
        }
      }
    };
  }
  var resonatorOf = ({ glownote = DEFAULT_NOTE, glowmodel }) => {
    const midi = [glownote].flat().map((note) => {
      const name = isControls(note) ? note.note : note;
      const number2 = typeof name === "string" && Number.isNaN(Number(name)) ? globalThis.noteToMidi?.(name) : Number(name);
      return Number.isFinite(number2) ? number2 : -1;
    });
    return {
      model: Math.max(0, MODELS.indexOf(glowmodel)),
      ...Object.fromEntries(NOTES.map((name, i) => [name, midi[i] ?? -1]))
    };
  };
  var param3 = (name, [defaultValue, minValue, maxValue]) => ({
    name,
    defaultValue,
    minValue,
    maxValue
  });
  var glow = defineWorklet(
    "glow",
    [
      ...GLOW_CONTROLS.map((name) => param3(name, SETTINGS4[name])),
      ...NOTES.map((name) => param3(name, [-1, -1, 150])),
      param3("model", [0, 0, MODELS.length - 1])
    ],
    { createFilter, createModes, createString, tightenString, tuneStrings, createBody, createLeveler, createGlow },
    `createGlow(sampleRate, { createFilter, createModes, createString, tightenString, tuneStrings, createBody, createLeveler }, ${JSON.stringify(EACH2)})`
  );

  // src/effects/level.ts
  function createLevel(rate) {
    const SMOOTH2 = 1 - Math.exp(-1 / (5e-3 * rate));
    let now = -1;
    return function play(input, output, { level: level2, levelby: by = [0] }) {
      if (now < 0 || input.every((side) => side.every((x) => x === 0))) now = level2;
      const from = now;
      output.forEach((side, c) => {
        const x = input[c] ?? input[0];
        now = from;
        for (let i = 0; i < side.length; i++) {
          now += (level2 - now) * SMOOTH2;
          side[i] = (x?.[i] ?? 0) * (now + by[by.length > 1 ? i : 0]);
        }
      });
      if (Math.abs(level2 - now) < 1e-5) now = level2;
    };
  }
  var level = defineWorklet(
    "level",
    [{ name: "level", defaultValue: 1, minValue: 0, maxValue: 10 }, byMod("levelby")],
    { createLevel },
    `createLevel(sampleRate)`
  );

  // src/effects/shimmer.ts
  var SETTINGS5 = {
    shimmer: [0, 0, 1],
    // default, from, to
    shimmersize: [0.7, 0, 1],
    shimmerfeedback: [0.5, 0, 1],
    shimmerpitch: [12, -24, 24]
    // semitones
  };
  var SHIMMER_CONTROLS = Object.keys(SETTINGS5);
  var shimmerDefault = (control) => SETTINGS5[control][0];
  function createShimmer(rate, parts) {
    const SMOOTH2 = 1 - Math.exp(-1 / (0.02 * rate));
    const PIECE = Math.round(0.16 * rate);
    const SPREAD = 0.04 * rate;
    const SIZE = 2 ** Math.ceil(Math.log2(4 * PIECE + SPREAD + 4));
    const pole = (hz) => 1 - Math.exp(-2 * Math.PI * hz / rate);
    const LOWS = pole(40);
    const QUIET = 1e-5;
    const REST = 0.5 * rate;
    const reverb = parts.createReverb(rate);
    const limit = parts.createLimiter(1 / (4 * rate), 0.9);
    const tape2 = new Float32Array(SIZE);
    let head = 0;
    const pieces = [0, PIECE >> 1].map((at) => ({ at, delay: 1, speed: 1 }));
    let [amount, size, feedback] = [0, 0, 0];
    let last;
    let [low, dull, duller] = [0, 0, 0];
    let quiet = REST;
    const wet = [0, 0];
    return function play(input, output, p) {
      if (!last) [amount, size, feedback] = [p.shimmer, p.shimmersize, p.shimmerfeedback];
      if (!last || p.shimmer > 0) last = { ...p };
      const { shimmersize, shimmerfeedback, shimmerpitch } = last;
      const speed = 2 ** (shimmerpitch / 12);
      const highs = pole(Math.min(9e3, 0.4 * rate / speed));
      for (let i = 0; i < output[0].length; i++) {
        amount += (p.shimmer - amount) * SMOOTH2;
        if (p.shimmer === 0 && amount < 1e-5) amount = 0;
        size += (shimmersize - size) * SMOOTH2;
        feedback += (shimmerfeedback - feedback) * SMOOTH2;
        const left = input[0]?.[i] ?? 0;
        const right = (input[1] ?? input[0])?.[i] ?? 0;
        const send = amount * (2 - amount);
        const isHeard = Math.max(Math.abs(left), Math.abs(right)) * send > QUIET;
        quiet = isHeard || Math.max(Math.abs(wet[0]), Math.abs(wet[1])) > QUIET ? 0 : quiet + 1;
        if (quiet > REST) wet[0] = wet[1] = 0;
        else {
          let shifted = 0;
          for (const piece of pieces) {
            if (piece.at === 0) {
              piece.speed = speed;
              piece.delay = 2 + Math.max(0, speed - 1) * PIECE + Math.random() * SPREAD;
            }
            const place = head - 1 - piece.delay + SIZE;
            const whole = Math.floor(place);
            const [a, b] = [tape2[whole & SIZE - 1], tape2[whole + 1 & SIZE - 1]];
            shifted += (a + (b - a) * (place - whole)) * Math.sin(Math.PI * piece.at / PIECE);
            piece.delay += 1 - piece.speed;
            piece.at = (piece.at + 1) % PIECE;
          }
          const tail = 0.3 + 0.62 * size;
          const even = Math.sqrt(1 - tail * tail);
          const around = 0.9 * feedback;
          const again = shifted * around * (even / 0.62);
          wet[0] = left * send + again / 2;
          wet[1] = right * send + again / 2;
          reverb(wet, tail);
          const sum = (wet[0] + wet[1]) * limit(wet[0], wet[1]) ** 2;
          low += (sum - low) * LOWS;
          dull += (sum - low - dull) * highs;
          duller += (dull - duller) * highs;
          tape2[head] = duller;
          head = head + 1 & SIZE - 1;
          const level2 = 1.2 * even * Math.sqrt(1 - around * around);
          wet[0] *= level2;
          wet[1] *= level2;
        }
        const dry = (1 - amount) * (1 + amount);
        output[0][i] = left * dry + wet[0];
        if (output[1]) output[1][i] = right * dry + wet[1];
      }
    };
  }
  var shimmer = defineWorklet(
    "shimmer",
    SHIMMER_CONTROLS.map((name) => {
      const [defaultValue, minValue, maxValue] = SETTINGS5[name];
      return { name, defaultValue, minValue, maxValue };
    }),
    { createReverb, createLimiter, createShimmer },
    `createShimmer(sampleRate, { createReverb, createLimiter })`
  );

  // src/effects/stutter.ts
  function createStutter(rate, start) {
    const LONGEST = Math.ceil(4 * rate);
    const EARLY = Math.round(5e-3 * rate);
    const FADE5 = Math.round(3e-3 * rate);
    const SIZE = LONGEST + 2 * (EARLY + FADE5);
    const tape2 = [new Float32Array(SIZE), new Float32Array(SIZE)];
    let now = 0;
    let begin = -1;
    let at = -1;
    let before = 0;
    let fading = 0;
    return function play(input, output, seconds, frame) {
      const length = Math.min(LONGEST, Math.max(FADE5, seconds * rate));
      for (let i = 0; i < output[0].length; i++, now++) {
        const on = seconds > 0 && frame + i >= start;
        if (!on) begin = -1;
        else if (begin < 0) begin = Math.max(0, now - EARLY);
        const since = now - begin;
        const isWriting = !on || since < SIZE;
        const to = on && since >= length ? begin + Math.floor(since % length) : now;
        if (to !== at + 1) {
          before = at + 1;
          fading = at < 0 ? 0 : FADE5;
        }
        at = to;
        for (let c = 0; c < output.length; c++) {
          const x = (input[c] ?? input[0])?.[i] ?? 0;
          if (isWriting) tape2[c][now % SIZE] = x;
          const y = at === now ? x : tape2[c][at % SIZE];
          const old = before === now ? x : tape2[c][before % SIZE];
          output[c][i] = y + (old - y) * fading / FADE5;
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
    [
      { name: "seconds", defaultValue: 0, minValue: 0, maxValue: 60 },
      { name: "open", defaultValue: 1, minValue: 0, maxValue: 1 }
      // 0 while the track is muted, which would go on
    ],
    { createStutter },
    `(play => (input, output, { seconds, open }, frame) => play(input, output, open > 0.5 ? seconds : 0, frame))(
    createStutter(sampleRate, (options.start || 0) * sampleRate))`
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

  // src/effects/sway.ts
  var SETTINGS6 = {
    sway: [0, 0, 1],
    // default, from, to
    swayrate: [0.5, 0.05, 10],
    // Hz
    swaydepth: [8, 0, 100],
    // cents
    swaywidth: [1, 0, 1]
  };
  var SWAY_CONTROLS = Object.keys(SETTINGS6);
  var swayDefault = (control) => SETTINGS6[control][0];
  function createSway(rate, line) {
    const SHORTEST = 12e-4 * rate;
    const LONGEST = 8e-3 * rate;
    const STEP2 = 8;
    const FADE5 = 1 - Math.exp(-1 / (0.01 * rate));
    const settle = 1 - Math.exp(-STEP2 / (0.3 * rate));
    const w = 2 * Math.PI * 12e3 / rate;
    const alpha = Math.sin(w) / Math.SQRT2;
    const [b0, a1, a2] = [(1 - Math.cos(w)) / 2, -2 * Math.cos(w), 1 - alpha].map((x) => x / (1 + alpha));
    const createFilter2 = () => {
      let [s1, s2] = [0, 0];
      return (x) => {
        const y = b0 * x + s1;
        s1 = 2 * b0 * x - a1 * y + s2;
        s2 = b0 * x - a2 * y;
        return y;
      };
    };
    const sides = [0, 1].map(() => ({
      line: line(Math.ceil(SHORTEST + 2 * LONGEST) + 4),
      filters: [createFilter2(), createFilter2()],
      delay: 0,
      slope: 0
    }));
    let now;
    let [amount, turns] = [0, 0];
    const shape = (turn, hz) => {
      const at = turn - Math.floor(turn);
      const round = Math.min(1, Math.max(0, Math.log2(hz) / 2));
      const triangle = 1 - 4 * Math.abs(at - 0.5);
      return triangle + (-(2 / Math.PI) * Math.cos(2 * Math.PI * at) - triangle) * round;
    };
    const look = ({ swayrate, swaydepth, swaywidth }, side) => {
      const reach = Math.min(LONGEST, (2 ** (swaydepth / 1200) - 1) / (4 * swayrate) * rate);
      return SHORTEST + reach * (1 + shape(turns + side * swaywidth / 2, swayrate));
    };
    return function play(input, output, wanted, frame) {
      if (!now && wanted.sway > 0) {
        now = { ...wanted };
        turns = frame / rate * now.swayrate;
        sides.forEach((side, c) => side.delay = look(now, c));
      }
      for (let i = 0; i < output[0].length; i++) {
        if (now && i % STEP2 === 0) {
          now.swayrate *= (wanted.swayrate / now.swayrate) ** settle;
          now.swaydepth += (wanted.swaydepth - now.swaydepth) * settle;
          now.swaywidth += (wanted.swaywidth - now.swaywidth) * settle;
          turns += now.swayrate * STEP2 / rate;
          for (let c = 0; c < 2; c++) sides[c].slope = (look(now, c) - sides[c].delay) / STEP2;
        }
        amount += (wanted.sway - amount) * FADE5;
        if (wanted.sway === 0 && amount < 1e-5) {
          amount = 0;
          now = void 0;
        }
        const dry = Math.cos(amount * Math.PI / 2);
        const wet = Math.sin(amount * Math.PI / 2);
        for (let c = 0; c < 2; c++) {
          const side = sides[c];
          const x = (input[c] ?? input[0])?.[i] ?? 0;
          side.line.write(x);
          side.delay += side.slope;
          const copy = now ? side.filters[1](side.filters[0](side.line.read(side.delay))) : 0;
          if (output[c]) output[c][i] = now ? x * dry + copy * wet : x;
        }
      }
    };
  }
  var sway = defineWorklet(
    "sway",
    SWAY_CONTROLS.map((name) => {
      const [defaultValue, minValue, maxValue] = SETTINGS6[name];
      return { name, defaultValue, minValue, maxValue };
    }),
    { createLine, createSway },
    `createSway(sampleRate, createLine)`
  );

  // src/effects/peaks.ts
  var SETTINGS7 = {
    peaks: [0, 0, 1],
    // default, from, to
    peaksfreq: [800, 20, 2e4],
    // Hz, halfway between the two
    peaksspread: [1, 0, 8],
    // octaves
    peakswidth: [0, 0, 1],
    peaksq: [0.5, 0, 1]
  };
  var PEAKS_CONTROLS = Object.keys(SETTINGS7);
  var peaksDefault = (control) => SETTINGS7[control][0];
  var TYPES = ["bp", "lp", "hp", "smile"];
  function createPeaks(rate) {
    const BLOCK = 32;
    const CEILING = 0.9;
    const [Q_FROM, Q_TO] = [0.8, 40];
    const [LEVEL2, BAND_LEVEL] = [1.2, 1.4];
    const SMOOTH2 = 1 - Math.exp(-BLOCK / (8e-3 * rate));
    const FADE5 = 1 - Math.exp(-1 / (0.01 * rate));
    const LET_GO = Math.exp(-1 / (0.2 * rate));
    const QUIET = 1e-15;
    const createCore = () => {
      let [one, two] = [0, 0];
      const core = {
        low: 0,
        band: 0,
        // 1 at its peak
        high: 0,
        run(x, g, k2, a) {
          core.high = a * (x - (g + k2) * one - two);
          const v = g * core.high + one;
          one = g * core.high + v;
          core.low = g * v + two;
          two = g * v + core.low;
          core.band = k2 * v;
        },
        settle(isOff) {
          if (isOff || Math.abs(one) < QUIET) one = 0;
          if (isOff || Math.abs(two) < QUIET) two = 0;
        }
      };
      return core;
    };
    const sides = [0, 1].map(() => ({
      lower: { core: createCore(), g: 0, a: 0 },
      upper: { core: createCore(), g: 0, a: 0 },
      last: createCore(),
      // the second one of a row, for the band between the peaks
      band: 0
      // its level
    }));
    const now = { freq: 0, spread: 0, width: 0, q: 0 };
    const types = [0, 0, 0, 0];
    const wet = [0, 0];
    let last;
    let [amount, loudest, k, boost, level2] = [0, 0, 1, 0, 0];
    const tune = (p, isNew) => {
      const by = isNew ? 1 : SMOOTH2;
      now.freq += (Math.log2(p.peaksfreq) - now.freq) * by;
      now.spread += (p.peaksspread - now.spread) * by;
      now.width += (p.peakswidth - now.width) * by;
      now.q += (p.peaksq - now.q) * by;
      types.forEach((share, i) => types[i] += ((i === p.type ? 1 : 0) - share) * by);
      const q = Q_FROM * (Q_TO / Q_FROM) ** now.q;
      k = 1 / q;
      boost = Math.max(0, q - 1);
      level2 = LEVEL2 / Math.sqrt(Math.max(1, q));
    };
    const inRange = (hz) => Math.min(0.45 * rate, Math.max(20, hz));
    const place = (peak, hz) => {
      peak.g = Math.tan(Math.PI * hz / rate);
      peak.a = 1 / (1 + peak.g * (peak.g + k));
    };
    const placeAll = (hz, octaves) => {
      const middle = inRange(2 ** now.freq + hz);
      const spread = Math.max(0, now.spread + octaves);
      sides.forEach((side, c) => {
        const apart = 2 ** (spread * (1 + (c ? 1 : -1) * now.width) / 2);
        const [low, high] = [inRange(middle / apart), inRange(middle * apart)];
        place(side.lower, low);
        place(side.upper, high);
        const ratio = low / high;
        const q = 1 / k;
        const both = q / Math.hypot(1 - ratio ** 2, ratio * k);
        side.band = BAND_LEVEL / Math.sqrt(Math.max(1, both));
      });
    };
    const filter = (x, { lower, upper, last: last2, band }) => {
      lower.core.run(x, lower.g, k, lower.a);
      upper.core.run(x, upper.g, k, upper.a);
      last2.run(lower.core.high, upper.g, k, upper.a);
      return types[0] * band * last2.low + types[1] * level2 * (upper.core.low + boost * lower.core.band) + types[2] * level2 * (lower.core.high + boost * upper.core.band) + types[3] * level2 * (lower.core.low + upper.core.high);
    };
    const NONE = [0];
    return function play(input, output, p) {
      const { peaksfreqby: freqBy = NONE, peaksspreadby: spreadBy = NONE } = p;
      const isFast = freqBy.length > 1 || spreadBy.length > 1;
      const at = (by, i) => by[by.length > 1 ? i : 0];
      if (p.peaks > 0) last = { ...p };
      const size = output[0].length;
      for (let start = 0; start < size; start += BLOCK) {
        if (last && (p.peaks > 0 || amount > 0)) {
          tune(last, amount === 0);
          placeAll(at(freqBy, start), at(spreadBy, start));
        }
        for (let i = start; i < Math.min(size, start + BLOCK); i++) {
          amount += (p.peaks - amount) * FADE5;
          if (p.peaks === 0 && amount < 1e-5) amount = 0;
          const left = input[0]?.[i] ?? 0;
          const right = (input[1] ?? input[0])?.[i] ?? 0;
          if (amount > 0) {
            if (isFast) placeAll(at(freqBy, i), at(spreadBy, i));
            wet[0] = filter(left, sides[0]);
            wet[1] = filter(right, sides[1]);
            loudest = Math.max(Math.abs(wet[0]), Math.abs(wet[1]), loudest * LET_GO);
          }
          const limit = 1 / Math.max(1, loudest / CEILING);
          output[0][i] = amount > 0 ? left + (wet[0] * limit - left) * amount : left;
          if (output[1]) output[1][i] = amount > 0 ? right + (wet[1] * limit - right) * amount : right;
        }
      }
      for (const { lower, upper, last: last2 } of sides)
        for (const core of [lower.core, upper.core, last2]) core.settle(amount === 0);
    };
  }
  var typeOf = ({ peakstype }) => ({ type: Math.max(0, TYPES.indexOf(String(peakstype))) });
  var param4 = (name, [defaultValue, minValue, maxValue]) => ({
    name,
    defaultValue,
    minValue,
    maxValue
  });
  var peaks = defineWorklet(
    "peaks",
    [
      ...PEAKS_CONTROLS.map((name) => param4(name, SETTINGS7[name])),
      param4("type", [0, 0, TYPES.length - 1]),
      byMod("peaksfreqby"),
      byMod("peaksspreadby")
    ],
    { createPeaks },
    `createPeaks(sampleRate)`
  );

  // src/effects/tape.ts
  var SETTINGS8 = {
    wow: [0, 0, 1],
    // default, from, to
    wowrate: [1, 0.1, 10],
    // Hz
    flutter: [0, 0, 1],
    flutterrate: [12, 10, 100]
  };
  var TAPE_CONTROLS = Object.keys(SETTINGS8);
  var tapeDefault = (control) => SETTINGS8[control][0];
  function createTape(rate, line) {
    const [WOW, FLUTTER] = [70, 35];
    const LONGEST = 0.015;
    const MIDDLE = 2;
    const LEAST = 2;
    const STEP2 = 8;
    const settle = 1 - Math.exp(-STEP2 / (0.5 * rate));
    const random = (n) => {
      const x = Math.sin(n * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };
    let shift = 0;
    const createWander = () => {
      const from = shift += 1e3;
      let [n, a, b, c, d] = [NaN, 0, 0, 0, 0];
      return (at) => {
        const whole = Math.floor(at);
        if (whole !== n) {
          n = whole;
          [a, b, c, d] = [0, 1, 2, 3].map((i) => 2 * random(n + i + from) - 1);
        }
        const t = at - n;
        const u = 1 - t;
        return (u * u * u * a + (4 - 6 * t * t + 3 * t * t * t) * b + (4 - 6 * u * u + 3 * u * u * u) * c + t * t * t * d) / 6;
      };
    };
    const [speed, depth, drift] = [createWander(), createWander(), createWander()];
    const wowing = (turns2) => {
      const angle = 2 * Math.PI * (turns2 + 0.6 * speed(turns2 * 0.5));
      return Math.sin(angle) * (0.7 + 0.5 * depth(turns2 * 0.4)) + 0.1 * Math.sin(2 * angle + 1) + 0.7 * drift(turns2 * 0.9);
    };
    const [hurry, strength, shiver] = [createWander(), createWander(), createWander()];
    const fluttering = (turns2) => {
      const angle = 2 * Math.PI * (turns2 + 0.4 * hurry(turns2 * 0.35));
      const shape = Math.sin(angle) + 0.25 * Math.sin(2 * angle + 2) + 0.12 * Math.sin(3 * angle + 4);
      return shape * (0.8 + 0.4 * strength(turns2 * 0.11)) + 0.35 * shiver(turns2 * 1.3);
    };
    const reach = (cents, hz) => Math.min(LONGEST, Math.LN2 / 1200 * cents / (2 * Math.PI * hz)) * rate;
    const curve = (amount) => amount * (0.4 + 0.6 * amount * amount);
    const lines = [line(Math.ceil(4 * MIDDLE * LONGEST * rate)), line(Math.ceil(4 * MIDDLE * LONGEST * rate))];
    let now;
    const turns = { wow: 0, flutter: 0 };
    const look = ({ wow, wowrate, flutter, flutterrate }) => LEAST + (wow > 0 ? wow * reach(WOW, wowrate) * (MIDDLE + wowing(turns.wow)) : 0) + (flutter > 0 ? flutter * reach(FLUTTER, flutterrate) * (MIDDLE + fluttering(turns.flutter)) : 0);
    let [delay, slope] = [0, 0];
    return function play(input, output, wanted, frame) {
      const to = { ...wanted, wow: curve(wanted.wow), flutter: curve(wanted.flutter) };
      if (!now) {
        now = { ...to };
        turns.wow = frame / rate * now.wowrate;
        turns.flutter = frame / rate * now.flutterrate;
        delay = look(now);
      }
      for (let i = 0; i < output[0].length; i++) {
        if (i % STEP2 === 0) {
          now.wowrate *= (to.wowrate / now.wowrate) ** settle;
          now.flutterrate *= (to.flutterrate / now.flutterrate) ** settle;
          for (const name of ["wow", "flutter"]) {
            now[name] += (to[name] - now[name]) * settle;
            if (to[name] === 0 && now[name] < 1e-5) now[name] = 0;
          }
          turns.wow += now.wowrate * STEP2 / rate;
          turns.flutter += now.flutterrate * STEP2 / rate;
          slope = (look(now) - delay) / STEP2;
        }
        delay += slope;
        for (let c = 0; c < 2; c++) {
          lines[c].write((input[c] ?? input[0])?.[i] ?? 0);
          if (output[c]) output[c][i] = lines[c].read(delay);
        }
      }
    };
  }
  var tape = defineWorklet(
    "tape",
    TAPE_CONTROLS.map((name) => {
      const [defaultValue, minValue, maxValue] = SETTINGS8[name];
      return { name, defaultValue, minValue, maxValue };
    }),
    { createLine, createTape },
    `createTape(sampleRate, createLine)`
  );

  // src/effects/tape-speed.ts
  function createTapeSpeed(rate) {
    const SIZE = 2 ** Math.ceil(Math.log2(40 * rate));
    const SLIDE = 0.05 * rate;
    const FADE5 = Math.round(5e-3 * rate);
    const EDGE = 3;
    const FARTHEST = SIZE - 2 * FADE5 - 8;
    const SHORTEST = 0.02 * rate;
    const ON_TIME = 0.01 * rate;
    const tape2 = [new Float32Array(SIZE), new Float32Array(SIZE)];
    let head = 0;
    let isLive = true;
    let speed = 1;
    let delay = 0;
    let piece = NaN;
    let last = 1;
    let old = [];
    const levelNow = () => old.reduce((rest, { level: level2 }) => rest - level2, 1);
    const jump = (to, live = false) => {
      old.push({ delay, speed, isLive, level: levelNow() });
      isLive = live;
      delay = live ? 0 : Math.min(FARTHEST, Math.max(EDGE, to));
    };
    const at = (data, delay2) => {
      const place = head - delay2 + SIZE;
      const whole = Math.floor(place);
      const part = place - whole;
      const a = data[whole - 1 & SIZE - 1];
      const b = data[whole & SIZE - 1];
      if (part === 0) return b;
      const c = data[whole + 1 & SIZE - 1];
      const d = data[whole + 2 & SIZE - 1];
      return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
    };
    const read = (data, { delay: delay2, speed: speed2, isLive: isLive2 }) => {
      if (isLive2) return data[head];
      const steps = Math.max(1, Math.ceil(Math.abs(speed2)));
      let sum = 0;
      for (let i = 0; i < steps; i++) sum += at(data, delay2 + i * speed2 / steps);
      return sum / steps * Math.min(1, Math.abs(speed2) * 5);
    };
    return function play(input, output, p, frame) {
      const target = p.open > 0.5 ? p.tapespeed : 1;
      let length = Math.max(SHORTEST, p.tapelength * p.cycle * rate);
      while (length * Math.abs(1 - target) > FARTHEST - SLIDE) length /= 2;
      for (let i = 0; i < output[0].length; i++) {
        head = head + 1 & SIZE - 1;
        for (let c = 0; c < 2; c++) tape2[c][head] = (input[c] ?? input[0])?.[i] ?? 0;
        const time = (frame + i - p.origin * rate) / length;
        const now = Math.floor(time + 1e-6);
        const since = Math.max(0, time - now) * length;
        if (target === 1) {
          if (!isLive) jump(0, true);
          speed = 1;
        } else {
          const isOnTime = target !== last && since < ON_TIME;
          if (isOnTime || now !== piece && !isLive) {
            jump(target > 1 ? (target - 1) * (length - since) : (1 - target) * since);
            if (isOnTime) speed = target;
          } else if (isLive) jump(EDGE);
          speed += (target - speed) / SLIDE;
          delay += 1 - speed;
          if (delay < EDGE) {
            if (target > 1 && speed > 1) jump((target - 1) * (length - since));
            delay = Math.max(EDGE, delay);
          }
          if (delay > FARTHEST) jump(EDGE);
        }
        piece = now;
        last = target;
        const current = { delay, speed, isLive };
        const level2 = old.length ? levelNow() : 1;
        for (let c = 0; c < output.length; c++) {
          let y = read(tape2[c], current) * level2;
          for (const head2 of old) y += read(tape2[c], head2) * head2.level;
          output[c][i] = y;
        }
        if (old.length) {
          for (const head2 of old) {
            head2.level -= 1 / FADE5;
            if (!head2.isLive) head2.delay = Math.max(EDGE, head2.delay + 1 - head2.speed);
          }
          old = old.filter(({ level: level3 }) => level3 > 1e-6);
        }
      }
    };
  }
  var tapeSpeed = defineWorklet(
    "tape-speed",
    [
      { name: "tapespeed", defaultValue: 1, minValue: -4, maxValue: 4 },
      { name: "tapelength", defaultValue: 1, minValue: 0, maxValue: 1e3 },
      { name: "cycle", defaultValue: 2, minValue: 0.01, maxValue: 1e3 },
      { name: "origin", defaultValue: 0, minValue: 0, maxValue: 1e5 },
      { name: "open", defaultValue: 1, minValue: 0, maxValue: 1 }
    ],
    { createTapeSpeed },
    `createTapeSpeed(sampleRate)`
  );

  // src/effects/tape-stop.ts
  function createTapeStop(rate, start) {
    const LONGEST = Math.ceil(16 * rate);
    const SIZE = LONGEST / 2 + 4;
    const FADE5 = Math.round(5e-3 * rate);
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
        } else mix = Math.min(1, Math.max(0, mix + (on ? 1 : -1) / FADE5));
        if (mix === 0) since = -1;
        const speed = since < 0 ? 0 : Math.max(0, 1 - since / length || 0);
        const level2 = Math.min(1, speed * 4) * mix;
        const from = Math.floor(at);
        const part = at - from;
        for (let c = 0; c < output.length; c++) {
          const x = (input[c] ?? input[0])?.[i] ?? 0;
          if (since >= 0 && since < SIZE) tape2[c][since] = x;
          const y = tape2[c][from] + (part ? (tape2[c][from + 1] - tape2[c][from]) * part : 0);
          output[c][i] = y * level2 + x * (1 - mix);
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

  // src/effects/wear.ts
  function createWear(rate) {
    const SMOOTH2 = 1 - Math.exp(-1 / (0.02 * rate));
    const [BRIGHT, DULL] = [18e3, 2500];
    const LOUD2 = 0.25;
    const [HISS, HOLD, FADE5] = [0.03, rate, rate];
    const HEARD = 1e-4;
    const amounts = { wear: 0, hiss: 0 };
    let isNew = true;
    const pole = (hz) => 1 - Math.exp(-2 * Math.PI * Math.min(hz, rate / 2) / rate);
    const createWander = (seconds) => {
      let [from, to, at] = [Math.random(), Math.random(), Math.random()];
      return (samples) => {
        at += samples / (seconds * rate);
        if (at >= 1) [from, to, at] = [to, Math.random(), at % 1];
        return from + (to - from) * at * at * (3 - 2 * at);
      };
    };
    const [tone, volume] = [createWander(0.7), createWander(0.4)];
    let wait = Infinity;
    let [since, length, depth] = [0, 0, 0];
    const next = (dropout) => -Math.log(1 - Math.random()) * 4 * 0.05 ** dropout * rate;
    let silent = Infinity;
    let gate2 = 0;
    const channels = [0, 1].map(() => ({ low: 0, dull: 0, duller: 0, gone: 0, noise: 0 }));
    return function play(input, output, wanted) {
      const size = output[0].length;
      if (isNew) Object.assign(amounts, { wear: wanted.wear, hiss: wanted.hiss });
      isNew = false;
      const { dropout } = wanted;
      if (dropout === 0) wait = Infinity;
      else if (wait === Infinity) wait = next(dropout);
      else if (wait > 4 * 4 * 0.05 ** dropout * rate) wait = next(dropout);
      const highs = pole(BRIGHT * (DULL / BRIGHT) ** amounts.wear * 2 ** (-1.5 * amounts.wear * tone(size)));
      const lows = pole(20 + 100 * amounts.wear);
      const uneven = 1 - 0.3 * volume(size);
      const drive = 8 * Math.max(amounts.wear, 1e-3);
      const level2 = LOUD2 / Math.tanh(drive * LOUD2);
      for (let i = 0; i < size; i++) {
        for (const name of ["wear", "hiss"]) {
          amounts[name] += (wanted[name] - amounts[name]) * SMOOTH2;
          if (wanted[name] === 0 && amounts[name] < 1e-5) amounts[name] = 0;
        }
        const isWorn = Math.min(1, amounts.wear * 20);
        const loudness = 1 + (uneven - 1) * amounts.wear;
        if (length === 0 && --wait <= 0) {
          length = Math.round((0.5 + Math.random()) * 0.5 * 0.12 ** dropout * rate);
          depth = 0.6 + 0.4 * Math.random();
          since = 0;
        }
        let gone = 0;
        if (length > 0) {
          gone = depth * (0.5 - 0.5 * Math.cos(2 * Math.PI * ++since / length));
          if (since >= length) {
            length = 0;
            wait = dropout > 0 ? next(dropout) : Infinity;
          }
        }
        const near = gone > 0 ? pole(BRIGHT * (800 / BRIGHT) ** gone) : 1;
        const left = input[0]?.[i] ?? 0;
        silent = Math.abs(left) > HEARD || Math.abs(input[1]?.[i] ?? 0) > HEARD ? 0 : silent + 1;
        gate2 = Math.min(1, Math.max(0, gate2 + (silent < HOLD ? 1 / (0.02 * rate) : -1 / FADE5)));
        for (let c = 0; c < output.length; c++) {
          const s = channels[c];
          const x = (input[c] ?? input[0])?.[i] ?? 0;
          let y = x;
          if (isWorn > 0) {
            s.low += (x - s.low) * lows;
            s.dull += (Math.tanh((x - s.low) * drive) * level2 - s.dull) * highs;
            s.duller += (s.dull - s.duller) * highs;
            y += (s.duller * loudness - y) * isWorn;
          }
          if (amounts.hiss > 0 && gate2 > 0) {
            const white = 2 * Math.random() - 1;
            s.noise += (white - s.noise) * 0.1;
            y += (white - s.noise) * HISS * amounts.hiss * amounts.hiss * gate2;
          }
          s.gone += (y - s.gone) * near;
          output[c][i] = gone > 0 ? s.gone * (1 - 0.95 * gone) : y;
        }
      }
    };
  }
  var WEAR_CONTROLS = ["wear", "dropout", "hiss"];
  var wear = defineWorklet(
    "wear",
    WEAR_CONTROLS.map((name) => ({ name, defaultValue: 0, minValue: 0, maxValue: 1 })),
    { createWear },
    `createWear(sampleRate)`
  );

  // src/effects/running.ts
  var curved = (x) => (globalThis.applyGainCurve ?? ((x2) => x2))(x);
  var canModulate = (effects, v) => (name) => effects.some(({ on, controls }) => {
    const isOn = [on].flat().some((control) => v[control] !== void 0);
    return isOn && controls[name] && !controls[name].isFixed;
  });
  var paramValue = ({ def, to = (x) => x }, param5, value) => {
    const given = Number(value ?? def);
    return Math.min(param5.maxValue, Math.max(param5.minValue, to(Number.isFinite(given) ? given : def)));
  };
  var STEREO = {
    channelCount: 2,
    channelCountMode: "explicit",
    outputChannelCount: [2]
  };
  var latencyOf = (v) => Math.max(0, ...extensions().map((x) => x.latency?.(v) ?? 0));
  var RUNNING = [
    {
      on: "glow",
      controls: Object.fromEntries(
        GLOW_CONTROLS.map((name) => [name, { param: name, def: glowDefault(name), jumps: true }])
      ),
      names: ["glownote", "glowmodel"],
      also: resonatorOf,
      make: (context) => glow.create(context, STEREO),
      prepare: glow.prepare
    },
    {
      on: "peaks",
      controls: Object.fromEntries(
        PEAKS_CONTROLS.map((name) => [
          name,
          {
            param: name,
            def: peaksDefault(name),
            jumps: true,
            by: ["peaksfreq", "peaksspread"].includes(name) ? name + "by" : void 0
          }
        ])
      ),
      names: ["peakstype"],
      also: typeOf,
      make: (context) => peaks.create(context, STEREO),
      prepare: peaks.prepare
    },
    {
      on: "diode",
      controls: Object.fromEntries(
        DIODE_CONTROLS.map((name) => [
          name,
          {
            param: name,
            def: diodeDefault(name),
            jumps: true,
            by: name === "diodefreq" ? "diodefreqby" : void 0
          }
        ])
      ),
      endless: ["diodeq"],
      make: (context) => diode.create(context, STEREO),
      prepare: diode.prepare
    },
    {
      on: "sway",
      controls: Object.fromEntries(
        SWAY_CONTROLS.map((name) => [name, { param: name, def: swayDefault(name), jumps: true }])
      ),
      make: (context) => sway.create(context, STEREO),
      prepare: sway.prepare
    },
    {
      on: ["looper", "grains"],
      controls: Object.fromEntries(
        GRAIN_CONTROLS.map((name) => [
          name,
          { param: name, def: grainDefault(name), jumps: true, springs: name === "loopclear" }
        ])
      ),
      // only for the loop: grains on their own play what you sing as soon as it is there
      also: (v) => ({ ...grainClock(), latency: v.looper === void 0 ? 0 : latencyOf(v) }),
      endless: ["grainfreeze", "grainfeedback", "looper", "looprecord"],
      make: (context) => watchLayers(grains.create(context, STEREO)),
      prepare: grains.prepare,
      names: ["loopreel"],
      follow(node, v, at) {
        feedGrains(node, v, at);
        setReel(node, v, at);
        setByHand(node, v);
      },
      off: (node, at) => setReel(node, {}, at),
      end(node) {
        stopFeeding(node);
        endReel(node);
      }
    },
    {
      on: "haze",
      controls: Object.fromEntries(
        HAZE_CONTROLS.map((name) => [name, { param: name, def: hazeDefault(name), jumps: true }])
      ),
      also: grainClock,
      endless: ["hazedecay", "hazeq"],
      make: (context) => haze.create(context, STEREO),
      prepare: haze.prepare
    },
    {
      on: "shimmer",
      controls: Object.fromEntries(
        SHIMMER_CONTROLS.map((name) => [name, { param: name, def: shimmerDefault(name), jumps: true }])
      ),
      make: (context) => shimmer.create(context, STEREO),
      prepare: shimmer.prepare
    },
    {
      on: ["wow", "flutter"],
      controls: Object.fromEntries(
        TAPE_CONTROLS.map((name) => [name, { param: name, def: tapeDefault(name), jumps: true }])
      ),
      make: (context) => tape.create(context, STEREO),
      prepare: tape.prepare
    },
    {
      on: "tapespeed",
      controls: {
        tapespeed: { param: "tapespeed", def: 1, jumps: true },
        tapelength: { param: "tapelength", def: 1, jumps: true }
        // cycles
      },
      also: grainClock,
      endless: ["tapespeed"],
      make: (context) => tapeSpeed.create(context, STEREO),
      prepare: tapeSpeed.prepare
    },
    {
      on: WEAR_CONTROLS,
      controls: Object.fromEntries(WEAR_CONTROLS.map((name) => [name, { param: name, def: 0 }])),
      make: (context) => wear.create(context, STEREO),
      prepare: wear.prepare
    },
    {
      on: "stutter",
      // repeats a cycle
      controls: {
        stutter: { param: "seconds", def: 0, to: (n) => n > 0 ? 1 / n / cps() : 0, jumps: true, isFixed: true }
      },
      endless: ["stutter"],
      make: (context, _, start) => stutter.create(context, { ...STEREO, processorOptions: { start } }),
      prepare: stutter.prepare
    },
    {
      on: "tapestop",
      // cycles
      controls: { tapestop: { param: "seconds", def: 0, to: (cycles) => cycles / cps(), jumps: true, isFixed: true } },
      make: (context, _, start) => tapeStop.create(context, { ...STEREO, processorOptions: { start } }),
      prepare: tapeStop.prepare
    },
    {
      on: "level",
      isLast: true,
      controls: {
        level: { param: "level", def: 1, to: curved, jumps: true, by: "levelby" }
      },
      make: (context) => level.create(context, STEREO),
      prepare: level.prepare
    }
  ];
  var ENDLESS = Object.fromEntries(
    RUNNING.flatMap(({ endless = [], controls }) => endless.map((name) => [name, controls[name].def]))
  );
  var turnsOn = ({ on }, names2) => [on].flat().some((name) => names2.has(name));
  var NEUTRAL = Object.fromEntries(
    RUNNING.flatMap(({ on, controls }) => [on].flat().map((name) => [name, controls[name].def]))
  );
  var ALIASES = {
    fxbusgain: ["fxbgain"],
    // as Strudel has bgain
    grainfeedback: ["grainfb"],
    // and delayfb
    shimmerfeedback: ["shimmerfb"],
    looprecord: ["looprec"],
    loopwear: ["grainwear"]
    // what it was before
  };
  var RUNNING_CONTROLS = [
    ...RUNNING.flatMap(({ controls, names: names2 = [] }) => [...Object.keys(controls), ...names2]),
    "fxorder"
    // see order.ts
  ];
  var LISTS = {
    glow: ["glownote", "glowmodel", "glowstructure", "glowbrightness", "glowdamping", "glowposition"],
    peaks: ["peaksfreq", "peaksspread", "peakswidth", "peaksq", "peakstype"],
    diode: ["diodefreq", "diodeq", "diodesalt", "diodelp", "diodehp"],
    sway: ["swayrate", "swaydepth", "swaywidth"],
    grains: [
      ...["graindensity", "grainjitter", "graindelay", "grainsize", "grainpitch", "grainshape", "grainfeedback"],
      ...["grainfreeze", "grainseek"]
    ],
    looper: ["looptime", "looplevel", "looprecord", "looprounds", "loopclear", "loopreel"],
    haze: ["hazetime", "hazedecay", "hazedensity", "hazewidth", "hazefilter", "hazeq", "hazedegrade", "hazeself"],
    shimmer: ["shimmersize", "shimmerfeedback", "shimmerpitch"],
    wow: ["wowrate"],
    flutter: ["flutterrate"],
    tapespeed: ["tapelength"]
  };
  function registerRunning(controls) {
    for (const name of controls)
      globalThis.registerControl(LISTS[name] ? [name, ...LISTS[name]] : name, ...ALIASES[name] ?? []);
    return () => controls.flatMap((name) => [name, ...ALIASES[name] ?? []]).forEach((name) => Reflect.deleteProperty(Pattern.prototype, name));
  }

  // src/effects/reference.ts
  var DOCS = {
    glow: {
      text: "Lets the sound strike something that rings: a bar, a string or a chord. So drums play notes.",
      args: { amount: ["from 0 (only the sound) to 1 (only what rings)"] },
      example: 's("bd*2, hh*8").glow(.6).glownote("<c3 eb3 g2 bb2>")'
    },
    glownote: {
      text: 'The note that `glow` rings at, or up to four of them, as in `"c3:eb3:g3"`.',
      args: { note: ["a name or a MIDI number", "c3", "string | number | Pattern"] },
      example: 's("hh*8").glow(.9).glowmodel("sympathetic").glownote("<c3:eb3:g3 ab2:c3:eb3>")'
    },
    glowmodel: {
      text: 'What is struck by `glow`: `"modal"` for bars, plates and bells, `"string"`, or `"sympathetic"` for a string with seven others that ring along.',
      args: { model: ['"modal", "string" or "sympathetic"', "modal", "string | Pattern"] },
      example: 's("bd*2, ~ sd").glow(.7).glowmodel("string").glownote("<c2 c2 eb2 g1>")'
    },
    glowstructure: {
      text: "What the thing that rings in `glow` is made of, as `structure` for the synth of that name. Unless you set it, it is what suits the model.",
      args: { amount: ["from 0 to 1"] },
      example: 's("bd*2, ~ sd").glow(.7).glowmodel("string").glowstructure(.1).glownote("<c2 c2 eb2 g1>")'
    },
    glowbrightness: {
      text: "How bright `glow` is: from wood and nylon to glass and steel.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 's("bd*2, hh*8").glow(.6).glowbrightness("<.2 .5 .8>")'
    },
    glowdamping: {
      text: "How long `glow` rings, and higher is longer: from about 0.2 to 15 seconds.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 's("bd*2, hh*8").glow(.6).glowdamping("<.2 .5 .8>")'
    },
    glowposition: {
      text: "Where `glow` is struck: hollow in the middle, at 0.5, and thin near the ends. Unless you set it, it is what suits the model.",
      args: { place: ["from 0 to 1"] },
      example: 's("hh*8").glow(.8).glowmodel("string").glowposition("<.1 .3 .5>")'
    },
    peaks: {
      text: "A stereo filter with two peaks on each side, which you can pull apart, up to vowels.",
      args: { amount: ["from 0 (only the sound) to 1 (only the filter)"] },
      example: 'note("c2*4").s("sawtooth").peaks(1).peaksfreq("<400 800 1600>").peaksq(.7)'
    },
    peaksfreq: {
      text: "The frequency halfway between the two peaks of `peaks`.",
      args: { frequency: ["in Hz, from 20 to 20000", 800] },
      example: 'note("c2*4").s("sawtooth").peaks(1).peaksfreq(sine.rangex(200, 4000).slow(4))'
    },
    peaksspread: {
      text: "How far the two peaks of `peaks` are from each other. At 0 they are one.",
      args: { octaves: ["from 0 to 8", 1] },
      example: 'note("c2*5").s("sawtooth").peaks(1).peaksq(.7).peaksfreq("860 890 710 590 480").peaksspread(".8 2 2.8 .9 .8")'
    },
    peakswidth: {
      text: "How different left and right are in `peaks`. The peaks get closer on the left and move further apart on the right.",
      args: { amount: ["from 0 to 1", 0] },
      example: 's("white*8").decay(.15).sustain(0).peaks(1).peaksq(.8).peakswidth(.6)'
    },
    peaksq: {
      text: "The resonance of `peaks`: from a soft color to peaks that ring.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 'note("c2*4").s("sawtooth").peaks(1).peaksq("<.2 .5 .8>")'
    },
    peakstype: {
      text: 'What else gets through `peaks`: `"bp"` for what is between the peaks, `"lp"` for all that is below too, `"hp"` for all that is above, or `"smile"` for what is below and above, but not between.',
      args: { type: ['"bp", "lp", "hp" or "smile"', "bp", "string | Pattern"] },
      example: 'note("c2*4").s("sawtooth").peaks(1).peakstype("<bp lp hp smile>")'
    },
    diode: {
      text: "A dirty filter made of diodes, which sings by itself and can fall apart. A short click makes it ring, as a kick.",
      args: { amount: ["from 0 (only the sound) to 1 (only the filter)"] },
      example: 's("square*4").freq(1).decay(.01).sustain(0).diode(1).diodefreq(50).diodeq(.82)'
    },
    diodefreq: {
      text: "The frequency of `diode`, which is also the pitch that it rings at.",
      args: { frequency: ["in Hz, from 10 to 18000", 800] },
      example: 'note("c2*4").s("sawtooth").diode(1).diodeq(.7).diodefreq(sine.rangex(100, 3000).slow(4))'
    },
    diodeq: {
      text: "The resonance of `diode`. It rings longer and longer up to 0.9, and from there it sings by itself.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 's("square*4").freq(1).decay(.01).sustain(0).diode(1).diodefreq(50).diodeq("<.6 .72 .82 .85>")'
    },
    diodesalt: {
      text: "Lets the sound of `diode` shake its own frequency: from grit to chaos, and more so with a high `diodeq`.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c2*4").s("sawtooth").diode(1).diodeq(.8).diodesalt("<0 .1 .3 1>")'
    },
    diodelp: {
      text: "How loud the sound goes into `diode`, which takes away what is above its frequency. Softer is cleaner, and lets it ring more.",
      args: { level: ["from 0 to 3", 1] },
      example: 'note("c2*4").s("sawtooth").diode(1).diodeq(.8).diodelp("<.3 1 3>")'
    },
    diodehp: {
      text: "The same for a second way in, which takes away what is below its frequency instead.",
      args: { level: ["from 0 to 3", 0] },
      example: 's("white*8").decay(.1).sustain(0).diode(1).diodelp(0).diodehp(1).diodefreq("<500 2000>")'
    },
    sway: {
      text: "From a chorus to a vibrato: a copy of the sound whose pitch goes up and down.",
      args: { amount: ["0 is only the sound, 0.5 the fullest chorus, and 1 only the copy, which is a vibrato"] },
      example: 'note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("sawtooth").lpf(1200).sway(.5)'
    },
    swayrate: {
      text: "How many times a second `sway` goes up and down.",
      args: { frequency: ["in Hz, from 0.05 to 10", 0.5] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").sway(1).swayrate(6).swaydepth(30)'
    },
    swaydepth: {
      text: "How far `sway` bends the pitch each way. A slow one can't go as far.",
      args: { cents: ["from 0 to 100", 8] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").sway(1).swayrate(6).swaydepth("<10 30 60>")'
    },
    swaywidth: {
      text: "How different left and right are in `sway`. At 1 they move in opposite directions, and at 0 together.",
      args: { amount: ["from 0 to 1", 1] },
      example: 'note("<c3 ab2>").s("sawtooth").sway(.5).swaywidth("<0 1>")'
    },
    grains: {
      text: "Records the sound all the time, and plays many short pieces of it at once: a cloud or a rhythm.",
      args: { amount: ["from 0 (only the sound) to 1 (only the grains)"] },
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.5).grainpitch(12).grainjitter(1)'
    },
    graindensity: {
      text: "How many `grains` there are in a cycle.",
      args: { count: ["from 0 to 256", 16] },
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.7).graindensity("<8 32 128>")'
    },
    grainjitter: {
      text: "How irregular the `grains` are: from on the beat to random.",
      args: { amount: ["from 0 to 1", 0] },
      example: 's("bd*2, hh*8").grains(.6).grainsize(.06).graindelay(.25).grainjitter("<0 1>")'
    },
    graindelay: {
      text: "How long ago the `grains` play from, up to 40 seconds.",
      args: { cycles: ["0 is now", 0] },
      example: 's("bd*2, hh*8").grains(.6).grainsize(.06).grainshape(0).graindelay("<.25 .5>")'
    },
    grainsize: {
      text: "How long the `grains` are, up to 4 seconds. Below 0, they play backwards.",
      args: { cycles: ["such as .5, or -.5 for backwards", 0.25] },
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.7).graindelay(.5).grainsize("<.1 .4 -.4>")'
    },
    grainpitch: {
      text: "How much higher the `grains` play.",
      args: { semitones: ["from -48 to 48", 0] },
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.7).grainpitch("0 7 12".perGrain())'
    },
    grainshape: {
      text: "How each of the `grains` starts and ends: from even, through a sharp attack and a bell, to a slow attack that ends at once.",
      args: { shape: ["from 0 to 1, where 0.5 is a bell", 0.5] },
      example: 's("bd*2, hh*8").grains(.6).grainsize(.06).graindelay(.25).grainshape("<0 .3 1>")'
    },
    grainfeedback: {
      text: "How much of the `grains` is recorded again. With `grainpitch`, they climb each time around.",
      args: { amount: ["from 0 to 1", 0] },
      example: 's("bd*2, hh*8").grains(.5).grainsize(.0625).grainshape(0).graindelay(.1875).grainfeedback(.6).grainpitch(12)'
    },
    grainfreeze: {
      text: "Stops the recording, so that the `grains` go on with what is there.",
      args: { freeze: ["1 to freeze, 0 to record", 0] },
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.8).grainjitter(1).grainfreeze("<0 1 1 1>")'
    },
    grainseek: {
      text: "Where the `grains` play from in a loop of `looper`, instead of `graindelay`.",
      args: { place: ["from 0, where the loop starts, to 1"] },
      example: 'n(irand(8).segment(2)).scale("C:minor").s("sawtooth").looper(.8).grains(.8).grainseek("0 .5 .25 .75".perGrain())'
    },
    loopwear: {
      text: "How fast the sound of a `looper` or of frozen `grains` wears out each time around.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.5).looper(.95).loopwear(.4)'
    },
    perGrain: {
      text: "Gives each grain a value of its own, rather than each note. It goes at the end of a pattern for `graindelay`, `grainseek`, `grainsize`, `grainpitch` or `grainshape`.",
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.7).grainsize(rand.range(.1, .4).perGrain()).grainpitch("0 7 12".perGrain())'
    },
    looper: {
      text: "A loop that everything new is added to, so that a track builds up out of its own past.",
      args: { amount: ["how much of the old sound stays each time around, from 0 to 1, where everything piles up"] },
      example: 'n(irand(12).segment(4)).scale("C:minor").degradeBy(.6).s("triangle").gain(.5).looper(.85)'
    },
    looptime: {
      text: "How long the loop of `looper` is, up to about 40 seconds. A longer one is halved until it fits.",
      args: { cycles: ["such as 2", 4] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(.7).looptime(2)'
    },
    looplevel: {
      text: "How loud you hear the loop of `looper` next to what is new. It doesn't change what stays in it.",
      args: { level: ["from 0 to 2", 1] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(.8).looplevel("<1 .3>")'
    },
    looprecord: {
      text: "Whether `looper` adds what is new to its loop. When it doesn't, the loop plays on as it is.",
      args: { record: ["1 to record, 0 to only play", 1] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(1).looprecord("<1 0!3>")'
    },
    looprounds: {
      text: "How many times around `looper` records before it stops by itself.",
      args: { count: ["0 for as long as it is on", 0] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(1).looprounds(2)'
    },
    loopclear: {
      text: "Empties the loop of `looper` at once, each time that it gets to 1.",
      args: { clear: ["1 to empty it", 0] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(1).loopclear("<1 0!7>")'
    },
    loopreel: {
      text: "A name for the loop of `looper`. It is then kept in your browser for all patterns, and is a sound with that name too.",
      args: { name: ['such as "pads"', void 0, "string | Pattern"] },
      example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(.9).loopreel("pads")'
    },
    haze: {
      text: "Echoes that blur into a room, and get darker and dirtier each time around, up to a drone.",
      args: { amount: ["from 0 (only the sound) to 1 (only the echoes)"] },
      example: 'note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(".4:.1875:.7")'
    },
    hazetime: {
      text: "The time between the echoes of `haze`, or the size of the room. Up to about 5 seconds.",
      args: { cycles: ["from 0 to 8", 0.1875] },
      example: 'note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazetime("<.1875 .25>")'
    },
    hazedecay: {
      text: "How much of `haze` is left after each time around. From about 0.95, it goes on forever.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 'note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazedecay("<.3 .8>")'
    },
    hazedensity: {
      text: "How many echoes `haze` has: one on each side at 0, then more in rhythm. From about 0.4 they blur, and at 1 they are a room.",
      args: { amount: ["from 0 to 1", 0.3] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").haze(.5).hazedensity("<0 .3 .6 1>")'
    },
    hazewidth: {
      text: "Makes the echoes of `haze` on the left faster than those on the right.",
      args: { amount: ["from 0 to 1, where they are twice as fast", 0] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").haze(.5).hazedensity(0).hazewidth("<0 .33 1>")'
    },
    hazefilter: {
      text: "The filter that the echoes of `haze` go through each time around: it takes the highs below 0.5, and the lows above it.",
      args: { amount: ["from 0 to 1", 0.4] },
      example: 'note("c3 ~ eb3 ~").s("sawtooth").haze(.5).hazedecay(.8).hazefilter("<.3 .5 .7>")'
    },
    hazeq: {
      text: "The resonance of `hazefilter`. It colors the echoes, then rings, and whistles from about 0.9.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c3 ~ eb3 ~").s("sawtooth").haze(.5).hazedecay(.8).hazeq("<0 .6>")'
    },
    hazedegrade: {
      text: "How cheap the delay of `haze` is: clean at 0, then warmer and duller. From about 0.4, you hear its clock, and it hisses.",
      args: { amount: ["from 0 to 1", 0.2] },
      example: 'note("c3 ~ eb3 ~").s("sawtooth").haze(.5).hazedecay(.8).hazedegrade("<0 .4 .8>")'
    },
    hazeself: {
      text: "How much the echoes of `haze` influence themselves. From about 0.2, a drone keeps moving by itself, and from about 0.6, the pitch goes all over the place.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("<c2 g2>").s("sawtooth").clip(.2).haze(.8).hazedecay(.96).hazedegrade(.8).hazeself(.3)'
    },
    shimmer: {
      text: "A reverb of which the tail goes around again an octave higher, and then another, so that it climbs.",
      args: { amount: ["from 0 (only the sound) to 1 (only the reverb)"] },
      example: 'note("<c3 eb3>").s("sawtooth").lpf(2000).shimmer(.5)'
    },
    shimmersize: {
      text: "How large `shimmer` is, and how long it lasts.",
      args: { amount: ["from 0 to 1", 0.7] },
      example: 'note("c3 eb3 g3 ~").s("triangle").shimmer(.5).shimmersize("<.3 .9>")'
    },
    shimmerfeedback: {
      text: "How much of the tail of `shimmer` climbs again. At 0, it is a plain reverb.",
      args: { amount: ["from 0 to 1", 0.5] },
      example: 's("bd*2, hh*8").shimmer(.2).shimmerfeedback(0)'
    },
    shimmerpitch: {
      text: "How far `shimmer` climbs each time: 7 for fifths, and below 0 to go down.",
      args: { semitones: ["from -24 to 24", 12] },
      example: 'note("<c3 eb3>").s("sawtooth").lpf(2000).shimmer(.5).shimmerpitch("<12 7 -12>")'
    },
    wow: {
      text: "Bends the pitch slowly, as a tape machine that turns unevenly.",
      args: { amount: ["from 0 to 1"] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").wow(.6)'
    },
    wowrate: {
      text: "How many times a second `wow` bends the pitch.",
      args: { frequency: ["in Hz, from 0.1 to 10", 1] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").wow(.6).wowrate("<.5 3>")'
    },
    flutter: {
      text: "Bends the pitch fast, as the tremble of a tape machine.",
      args: { amount: ["from 0 to 1"] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").flutter(.5)'
    },
    flutterrate: {
      text: "How many times a second `flutter` bends the pitch. It is rough from about 30.",
      args: { frequency: ["in Hz, from 10 to 100", 12] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").flutter(.5).flutterrate("<12 40>")'
    },
    tapespeed: {
      text: "Plays the sound slower, faster or backwards, and its pitch goes along. It plays in pieces that start over on the beat.",
      args: { speed: ["from -4 to 4. Below 0 is backwards, and at 0 it stands still.", 1] },
      example: 's("bd hh sd hh").tapespeed("<1 1 -1 .5>")'
    },
    tapelength: {
      text: "How long the pieces are that `tapespeed` plays.",
      args: { cycles: ["such as .25 for a beat", 1] },
      example: 's("bd hh sd hh").tapespeed(-1).tapelength(.25)'
    },
    wear: {
      text: "Ages the tape: the highs fade, loud parts saturate, and the level is uneven.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c4 eb4 g4 bb4").s("sawtooth").wear("<0 .5 1>")'
    },
    dropout: {
      text: "Loses the sound for a moment, at random, as a worn tape does.",
      args: { amount: ["from now and then, close to 0, to several times a second at 1", 0] },
      example: 'note("c4 eb4 g4 bb4").s("sawtooth").dropout(.5)'
    },
    hiss: {
      text: "Adds the noise of a tape.",
      args: { amount: ["from 0 to 1", 0] },
      example: 'note("c4 eb4 g4 bb4").s("triangle").hiss(.3)'
    },
    stutter: {
      text: "Repeats the first bit of sound that it hears.",
      args: { count: ["how many of them fit in a cycle: 16 repeats a 1/16, and 0 brings the sound back"] },
      example: 's("bd hh sd hh").stutter("<0 0 0 [8 16]>")'
    },
    tapestop: {
      text: "Slows the sound down until it stands still.",
      args: { cycles: ["how long that takes. 0 brings the sound back."] },
      example: 's("bd hh sd hh").tapestop("<0 0 0 1>")'
    },
    level: {
      text: "Turns the whole track up or down, after all of its effects. So it also fades out what still rings.",
      args: { level: ["0 is silent", 1] },
      example: 'note("c2 ~ eb2 ~").s("sawtooth").haze(.7).level("<1 .5>")'
    },
    fxorder: {
      text: "Changes the order of the effects of strudel-scripts and of `djf`. The first one that it names stays where it is, and each of the others comes right after the one before it.",
      args: { names: ['separated by a colon, as in "haze:peaks"', void 0, "string | Pattern"] },
      example: 'note("c3 eb3 g3 bb3").s("sawtooth").haze(.5).peaks(1).peaksfreq("<300 900 2000>").fxorder("haze:peaks")'
    }
  };
  var ON_TRACKS = {
    lpg: {
      text: "A low-pass gate, which turns any sound into a woody pluck: the level and the brightness of each note close together. Loud notes, by `velocity`, ring longer.",
      args: { ring: ["how long it rings, from 0 to 1"] },
      example: 'note("c3 eb3 g3 bb3").fast(2).s("sawtooth").lpg(.5)'
    },
    fxbus: {
      text: 'Sends the finished sound of a track, with all of its effects, to a bus. Another track can play it with `s("bus:1")`.',
      args: { bus: ['the number of a bus, or several, as in "1:2"'] },
      example: 'stack(s("bd*2, hh*8").glow(.6).orbit(1).fxbus(1), s("bus:1").orbit(2).attack(.01).distort(2).lpf(800))'
    },
    fxbusgain: {
      text: "How much goes to the bus of `fxbus`.",
      args: { gain: ["0 is nothing", 1] },
      example: 'stack(s("hh*8").haze(.3).orbit(1).fxbus(1).fxbusgain(.3), s("bus:1").orbit(2).attack(.01).shimmer(1))'
    }
  };
  var complete = (docs) => Object.fromEntries(
    Object.entries(docs).map(([name, doc]) => {
      const list = LISTS[name] && `
Takes its settings in one string too, in this order: \`${[name, ...LISTS[name]].join(":")}\``;
      return [name, { ...doc, text: doc.text + (list ?? ""), synonyms: ALIASES[name] }];
    })
  );
  var RUNNING_DOCS = complete(DOCS);
  var EFFECT_DOCS = { ...RUNNING_DOCS, ...complete(ON_TRACKS) };

  // src/effects/low-pass-gate.ts
  var FAST = 0.5;
  var FILLED = 0.35;
  var SPEED = 4;
  var ringOf = (lpg) => 0.1 * 2 ** (5.5 * Math.min(1, Math.max(0, lpg || 0)));
  var openOf = ({ fast, slow }) => FAST * fast + (1 - FAST) * slow;
  function createMemory() {
    const REMEMBERED = 8;
    const orbits = /* @__PURE__ */ new Map();
    return (orbit, start, lpg, velocity) => {
      let hits = orbits.get(orbit) ?? [];
      if ((hits.at(-1)?.start ?? 0) > start + 10) hits = [];
      orbits.set(orbit, hits);
      const last = hits.filter((hit2) => hit2.start < start - 1e-3).at(-1);
      const fade = (speed) => last ? Math.exp(-(start - last.start) * speed / last.seconds) : 0;
      const left = { fast: (last?.fast ?? 0) * fade(SPEED), slow: (last?.slow ?? 0) * fade(1) };
      const hit = Math.min(1, Math.max(0, velocity));
      const opening = {
        start,
        rest: openOf(left),
        fast: Math.max(left.fast, hit),
        slow: left.slow + Math.max(0, hit - left.slow) * FILLED,
        seconds: ringOf(lpg) / 3.8 * (0.5 + 0.5 * hit)
        // soft ones are shorter
      };
      hits.push(opening);
      hits.sort((a, b) => a.start - b.start);
      if (hits.length > REMEMBERED) hits.shift();
      return opening;
    };
  }
  function createGate(rate, { start, rest, fast, slow, seconds, share, speed }) {
    const RISE = 15e-4;
    const STEP2 = 16;
    const peak = share * fast + (1 - share) * slow || 1;
    const [fade, fadeFast] = [Math.exp(-1 / (seconds * rate)), Math.exp(-speed / (seconds * rate))];
    const rise = 1 - Math.exp(-1 / (RISE * rate));
    const first = Math.round(start * rate);
    let open2 = rest;
    let smooth = 0;
    const a = [0, 0];
    const b = [0, 0];
    return (input, output, _, frame) => {
      for (let i = 0; i < output[0].length; i++) {
        if (frame + i >= first) {
          const target = share * fast + (1 - share) * slow;
          fast *= fadeFast;
          slow *= fade;
          open2 = target > open2 ? open2 + (target - open2) * rise : target;
        }
        if (i % STEP2 === 0) {
          smooth = 1 - Math.exp(-2 * Math.PI * Math.min(0.45 * rate, 80 * 2 ** (8 * open2 ** 0.5)) / rate);
        }
        const level2 = Math.min(1, open2 / peak) ** 1.2;
        for (let c = 0; c < output.length; c++) {
          const x = input[c]?.[i] ?? input[0]?.[i] ?? 0;
          a[c] += (x - a[c]) * smooth;
          b[c] += (a[c] - b[c]) * smooth;
          output[c][i] = b[c] * level2;
        }
      }
    };
  }
  var gate = defineWorklet("low-pass-gate", [], { createGate }, "createGate(sampleRate, options)");
  function installLowPassGate(rt) {
    const isReady = preload(rt, "effects", [gate]);
    globalThis.registerControl("lpg");
    const { lpg: control } = Pattern.prototype;
    Pattern.prototype.lpg = function(ring) {
      return control.call(this, ring).withValue(
        (v) => isControls(v) && v.lpg !== void 0 ? { ...v, sustain: v.sustain ?? 1, release: v.release ?? ringOf(Number(v.lpg)) } : v
      );
    };
    const open2 = createMemory();
    globalThis.registerChainEffect("lpg", ({ value, audioContext, start }) => {
      if (!isReady(audioContext)) return new GainNode(audioContext, { gain: 0 });
      const v = value;
      const opening = open2(v.orbit, start, Number(v.lpg), Number(v.velocity ?? 1));
      return gate.create(audioContext, { processorOptions: { ...opening, share: FAST, speed: SPEED } });
    });
    rt.onCleanup(() => {
      globalThis.registerChainEffect("lpg", () => void 0);
      Reflect.deleteProperty(Pattern.prototype, "lpg");
    });
  }

  // src/effects/bypass.ts
  var FADE2 = 0.01;
  var STEREO2 = { channelCount: 2, channelCountMode: "explicit" };
  function createEntry(context, ...to) {
    const input = new GainNode(context, STEREO2);
    const second = new GainNode(context, { ...STEREO2, gain: 0 });
    for (const node of to) for (const way of [input, second]) way.connect(node);
    return { input, second };
  }
  function createBypass(context, node) {
    const [output, around] = [0, 1].map(() => new GainNode(context, STEREO2));
    const through = new GainNode(context, { ...STEREO2, gain: 0 });
    const entry = createEntry(context, node, around);
    node.connect(through);
    through.connect(output);
    around.connect(output);
    return {
      ...entry,
      output,
      // returns when it is done
      turn(on, at) {
        for (const [gain, value] of [[through.gain, on ? 1 : 0], [around.gain, on ? 0 : 1]]) {
          gain.setValueAtTime(1 - value, at);
          gain.linearRampToValueAtTime(value, at + FADE2);
        }
        return at + FADE2;
      },
      remove: () => [entry.input, entry.second, node, around, through, output].forEach((x) => {
        x.disconnect();
      })
    };
  }

  // src/effects/wire.ts
  function createWireEnd(wires, { id, isStart, isLimited }, tell2) {
    const [SOFT, MOST3] = [0.7, 1];
    const limit = (x) => {
      const over = Math.abs(x) - SOFT;
      return over > 0 ? Math.sign(x) * (SOFT + (MOST3 - SOFT) * Math.tanh(over / (MOST3 - SOFT))) : x;
    };
    const blocks = wires.get(id) ?? [];
    if (wires.has(id)) wires.delete(id);
    else wires.set(id, blocks);
    let isRunning = false;
    return function play(input, output, _, frame) {
      if (isStart) {
        blocks.push({ frame, sides: output.map((silence, c) => (input[c] ?? input[0] ?? silence).slice()) });
        if (blocks.length > 3) blocks.shift();
        return;
      }
      const block = blocks.find((x) => x.frame === frame - output[0].length);
      if (!block) return;
      output.forEach((side, c) => side.set(isLimited ? block.sides[c].map(limit) : block.sides[c]));
      if (!isRunning) tell2();
      isRunning = true;
    };
  }
  var end = defineWorklet(
    "wire",
    [],
    { createWireEnd },
    `createWireEnd(globalThis.__wires ??= new Map(), options, () => this.port.postMessage(1))`
  );
  var prepareWire = end.prepare;
  var count = 0;
  function createWire(context, isLimited = false) {
    const id = `${Date.now()}-${count++}`;
    const [start, out] = [true, false].map(
      (isStart) => end.create(context, {
        channelCount: 2,
        channelCountMode: "explicit",
        outputChannelCount: [2],
        processorOptions: { id, isStart, isLimited }
      })
    );
    start.connect(context.destination);
    const awake = new ConstantSourceNode(context, { offset: 0 });
    awake.connect(start);
    awake.start();
    const wire = {
      start,
      out,
      isRunning: false,
      remove() {
        awake.stop();
        awake.disconnect();
        for (const node of [start, out]) {
          node.disconnect();
          node.port.postMessage(0);
        }
      }
    };
    out.port.onmessage = () => wire.isRunning = true;
    return wire;
  }

  // src/effects/cables.ts
  var asList = (value) => value === void 0 ? [] : [value].flat().map(String);
  function createPatchBay() {
    const goes = /* @__PURE__ */ new Map();
    const cables = /* @__PURE__ */ new Map();
    let back = /* @__PURE__ */ new Set();
    const link = (from, to) => {
      const all2 = goes.get(from) ?? /* @__PURE__ */ new Set();
      if (all2.has(to)) return false;
      goes.set(from, all2.add(to));
      return true;
    };
    const reaches = (from, to, by, seen = /* @__PURE__ */ new Set()) => {
      if (from === to) return true;
      if (seen.has(from)) return false;
      seen.add(from);
      return [goes, by].some((links) => [...links.get(from) ?? []].some((next) => reaches(next, to, by, seen)));
    };
    return {
      see(v) {
        const track = `track ${String(v.orbit ?? 1)}`;
        const modulators = v.bmod ?? {};
        const plays = v.s === "bus" ? asList(v.n ?? 0) : [];
        const hears = [...plays, ...asList(v.vocoderbus), ...Object.values(modulators).flatMap(({ bus }) => asList(bus))];
        let isNew = false;
        for (const bus of hears) {
          isNew = link("bus " + bus, track) || isNew;
          for (const to of asList(v.bus)) isNew = link("bus " + bus, "bus " + to) || isNew;
        }
        for (const bus of asList(v.fxbus)) {
          const id = track + " " + bus;
          if (!cables.has(id)) isNew = true;
          cables.set(id, [track, "bus " + bus]);
        }
        if (!isNew) return false;
        back = /* @__PURE__ */ new Set();
        const straight = /* @__PURE__ */ new Map();
        for (const [id, [from, to]] of cables) {
          if (reaches(to, from, straight)) back.add(id);
          else straight.set(from, (straight.get(from) ?? /* @__PURE__ */ new Set()).add(to));
        }
        return true;
      },
      isBack: (orbit, bus) => back.has(`track ${orbit} ${bus}`)
    };
  }
  var FADE3 = 0.01;
  var START = 0.03;
  function createCables(from) {
    const { context } = from;
    const amount = new GainNode(context, { channelCount: 2, channelCountMode: "explicit" });
    from.connect(amount);
    let cables = [];
    const add = (bus, isBack) => {
      const to = audioController()?.getBus?.(bus);
      if (!to) return;
      const gain = new GainNode(context, { gain: 0 });
      const wire = isBack ? createWire(context, true) : void 0;
      amount.connect(gain);
      if (wire) gain.connect(wire.start);
      (wire?.out ?? gain).connect(to);
      const remove = () => {
        amount.disconnect(gain);
        gain.disconnect();
        wire?.remove();
      };
      const cable = { bus, isBack, isOn: false, until: 0, gain, remove };
      cables.push(cable);
      return cable;
    };
    return {
      amount: amount.gain,
      set(buses, isBack, start) {
        const isRight = (cable) => buses.includes(cable.bus) && cable.isBack === isBack(cable.bus);
        const wanted = [...new Set(buses)].map(
          (bus) => cables.find((cable) => cable.bus === bus && isRight(cable)) ?? add(bus, isBack(bus))
        );
        const changed = cables.filter((cable) => cable.isOn !== wanted.includes(cable));
        const wait = changed.some((cable) => cable.isBack) ? START : 5e-3;
        const at = Math.max(start - FADE3, context.currentTime + wait);
        for (const cable of changed) {
          cable.isOn = !cable.isOn;
          cable.until = at + FADE3;
          cable.gain.gain.setValueAtTime(cable.isOn ? 0 : 1, at);
          cable.gain.gain.linearRampToValueAtTime(cable.isOn ? 1 : 0, at + FADE3);
        }
      },
      // takes out those that are off
      tidy() {
        const isOver = (cable) => !cable.isOn && context.currentTime > cable.until + 1;
        cables.filter(isOver).forEach((cable) => cable.remove());
        cables = cables.filter((cable) => !isOver(cable));
      },
      isEmpty: () => !cables.length,
      remove() {
        cables.forEach((cable) => cable.remove());
        cables = [];
        from.disconnect(amount);
      }
    };
  }

  // src/effects/look-ahead.ts
  var AHEAD = 8;
  var STEP = 1 / 4;
  var MOST2 = 4;
  function createLookAhead() {
    let pattern;
    let next = 0;
    let isDone = false;
    return function look(pat, now, see) {
      if (pat !== pattern) isDone = false;
      if (pat !== pattern || next < now || next > now + AHEAD + 1) next = Math.floor(now);
      pattern = pat;
      for (const end2 = performance.now() + MOST2; next < now + AHEAD && performance.now() < end2; ) {
        const from = next;
        next += STEP;
        for (const { value } of pat.queryArc(from, next)) if (isControls(value)) see(value);
      }
      isDone ||= next >= now + AHEAD;
      return isDone;
    };
  }

  // src/effects/modulate.ts
  var SAME = 1e-3;
  var FADE4 = 5e-3;
  var SMOOTH = 5e-3;
  var BUS_UNIT = 0.3;
  var ENDLESS2 = 1e9;
  var TYPES2 = ["lfo", "env", "bmod"];
  var num = (value, otherwise) => {
    const given = Number(value ?? otherwise);
    return Number.isFinite(given) ? given : otherwise;
  };
  var PARAMS = {
    lfo: {
      "": "frequency",
      rate: "frequency",
      sync: "frequency",
      depth: "depth",
      depthabs: "depth",
      skew: "skew",
      curve: "curve",
      dcoffset: "dcoffset"
    },
    env: { "": "depth", depth: "depth", depthabs: "depth" },
    bmod: {}
  };
  function takeModulations(v, isOurs, types = TYPES2) {
    const all2 = types.flatMap((type) => {
      const group = v[type];
      return [...group?.__ids ?? []].map((id) => ({ type, id, name: `${type}_${id}`, settings: group[id] }));
    });
    const taken = /* @__PURE__ */ new Set();
    const take = ({ type, name, settings }, param5) => {
      taken.add(name);
      const by = all2.flatMap((other) => {
        const param6 = PARAMS[type][String(other.settings.subControl ?? "")];
        return other.settings.control === name && param6 && !taken.has(other.name) ? [take(other, param6)] : [];
      });
      return { type, name, settings, param: param5, by };
    };
    const on = /* @__PURE__ */ new Map();
    for (const modulator of all2) {
      const control = String(modulator.settings.control);
      if (isOurs(control)) on.set(control, [...on.get(control) ?? [], take(modulator)]);
    }
    const rest = {};
    for (const type of types) {
      const [own, left] = [all2, all2.filter(({ name }) => !taken.has(name))].map((x) => x.filter((y) => y.type === type));
      if (left.length === own.length) continue;
      rest[type] = left.length ? { ...v[type], __ids: new Set(left.map(({ id }) => id)) } : void 0;
    }
    return { on, rest };
  }
  var CORNERS = 65;
  function envelopeOf(settings, held) {
    const time = (value, otherwise) => Math.max(0, num(value, otherwise));
    const [attack, decay] = [time(settings.attack, 5e-3), time(settings.decay, 0.14)];
    const sustain = Math.min(1, time(settings.sustain, 0));
    const stage = (at, seconds, from, to, curve) => {
      const bend = Math.min(1, Math.max(-1, num(curve, 0)));
      const warp = (x) => bend > 0 ? 1 - (1 - x) ** (1 + 8 * bend) : x ** (1 - 8 * bend);
      const values = Float32Array.from({ length: CORNERS }, (_, i) => from + (to - from) * warp(i / (CORNERS - 1)));
      return { at, seconds, values };
    };
    return [
      stage(0, attack, 0, 1, settings.acurve),
      stage(attack, decay, 1, sustain, settings.dcurve),
      stage(Math.max(attack + decay, held), time(settings.release, 0.1), sustain, 0, settings.rcurve)
    ];
  }
  var depthOf = ({ depth, depthabs }, value) => depthabs != null ? num(depthabs, 0) : num(depth, 1) * (value || 1);
  var SHAPES = { tri: 0, triangle: 0, sine: 1, ramp: 2, saw: 3, square: 4 };
  var shapeOf = (shape) => typeof shape === "number" ? shape % 5 : SHAPES[String(shape ?? "tri")] ?? 0;
  var lfo = {
    plan({ settings, by }, value) {
      const { rate, sync, shape, phaseoffset, retrig } = settings;
      const frequency = sync !== void 0 ? num(sync, 1) * cps() : num(rate, 1);
      const depth = depthOf(settings, value);
      const dcoffset = num(settings.dcoffset, -0.5);
      const ends = [dcoffset * depth, (dcoffset + 1) * depth].sort((a, b) => a - b);
      const [min, max] = by.some(({ param: param5 }) => param5 === "depth" || param5 === "dcoffset") ? [-ENDLESS2, ENDLESS2] : ends;
      return {
        // one in cycles stays with those, and one in Hz goes on from where it was
        is: [shape, phaseoffset, sync !== void 0 && frequency],
        values: { frequency, depth, dcoffset, skew: num(settings.skew, 0.5), curve: num(settings.curve, 1), min, max },
        isPerNote: num(retrig, 0) > 0.5
      };
    },
    make(context, { settings }, { values, isPerNote }, at) {
      const parameterData = {
        ...values,
        begin: at,
        end: ENDLESS2,
        time: isPerNote ? 0 : at - (startOf(0) ?? at),
        phaseoffset: num(settings.phaseoffset, 0),
        shape: shapeOf(settings.shape)
      };
      const node = new AudioWorkletNode(context, "lfo-processor", { parameterData });
      const gate2 = new GainNode(context, { gain: 0 });
      node.connect(gate2);
      const params = Object.fromEntries(node.parameters);
      return {
        out: gate2,
        gate: gate2,
        params,
        end: (at2) => params.end?.setValueAtTime(0, at2),
        // while it is still connected, or it would never end
        remove: () => node.disconnect()
      };
    }
  };
  var env = {
    plan: ({ settings }, value) => ({ is: [], values: { depth: depthOf(settings, value) }, isPerNote: true }),
    make(context, { settings }, { values }, at, held) {
      const node = new ConstantSourceNode(context, { offset: 0 });
      const [gate2, depth] = [new GainNode(context, { gain: 0 }), new GainNode(context, { gain: values.depth })];
      let end2 = at;
      for (const stage of envelopeOf(settings, held)) {
        const start = at + stage.at;
        end2 = start + stage.seconds;
        if (stage.seconds > 1e-3) node.offset.setValueCurveAtTime(stage.values, start, stage.seconds - 1e-4);
        else node.offset.setValueAtTime(stage.values[CORNERS - 1], start);
      }
      node.connect(gate2).connect(depth);
      node.start();
      node.stop(end2 + 0.01);
      return { out: depth, gate: gate2, params: { depth: depth.gain }, remove: () => node.disconnect() };
    }
  };
  var bmod = {
    plan: ({ settings }, value) => ({
      is: [settings.bus],
      values: { depth: depthOf(settings, value) / BUS_UNIT, dc: num(settings.dc, 0) }
    }),
    make(context, { settings }, { values }, at) {
      const bus = audioController()?.getBus?.(settings.bus);
      const dc = new ConstantSourceNode(context, { offset: values.dc });
      const [gate2, depth] = [
        new GainNode(context, { gain: 0, channelCount: 1, channelCountMode: "explicit" }),
        new GainNode(context, { gain: values.depth })
      ];
      bus?.connect(gate2);
      dc.connect(gate2);
      gate2.connect(depth);
      dc.start(at);
      const remove = () => {
        dc.stop();
        dc.disconnect();
        try {
          bus?.disconnect(gate2);
        } catch (_) {
        }
      };
      return { out: depth, gate: gate2, params: { depth: depth.gain, dc: dc.offset }, remove };
    }
  };
  var KINDS = { lfo, env, bmod };
  function createModulators(context) {
    let all2 = [];
    const end2 = (running, at) => {
      const { source, start } = running;
      const { gain } = source.gate;
      const from = Math.max(at, context.currentTime);
      gain.cancelScheduledValues(from);
      if (from <= start + SAME) gain.setValueAtTime(0, from);
      else gain.setValueAtTime(1, from).linearRampToValueAtTime(0, from + FADE4);
      running.over = from + FADE4;
      source.end?.(running.over);
      const params = Object.values(source.params);
      all2.filter(({ target, over }) => over === void 0 && params.includes(target)).forEach((on) => end2(on, from));
    };
    const drop = ({ source }) => {
      source.remove();
      source.gate.disconnect();
      source.out.disconnect();
    };
    const tidy = () => {
      const isOver = ({ over = Infinity }) => context.currentTime > over + 0.1;
      all2.filter(isOver).forEach(drop);
      all2 = all2.filter((running) => !isOver(running));
    };
    const set = (target, value, wanted, start, noteEnd) => {
      const at = Math.max(start, context.currentTime);
      const now = all2.filter((running) => running.target === target && running.over === void 0);
      now.filter(({ name }) => !wanted.some((modulation) => modulation.name === name)).forEach((gone) => end2(gone, at));
      for (const modulation of wanted) {
        const { name, type, by } = modulation;
        const plan = KINDS[type].plan(modulation, value);
        let running = now.find((running2) => running2.name === name);
        const isAgain = plan.isPerNote && noteEnd !== void 0 && running && at > running.start + SAME;
        if (running && (isAgain || running.plan.is.some((value2, i) => value2 !== plan.is[i]))) {
          end2(running, at);
          running = void 0;
        }
        if (!running) {
          const source2 = KINDS[type].make(context, modulation, plan, at, Math.max(0, (noteEnd ?? at) - at));
          source2.gate.gain.setValueAtTime(0, at).linearRampToValueAtTime(1, at + FADE4);
          source2.out.connect(target);
          running = { name, target, source: source2, plan, start: at };
          all2.push(running);
        }
        const { source, plan: last } = running;
        for (const [param5, value2] of Object.entries(plan.values)) {
          const to = source.params[param5];
          if (!to) continue;
          if (value2 !== last.values[param5]) to.setTargetAtTime(value2, at, SMOOTH);
          const others = by.filter((other) => other.param === param5);
          set(to, value2, others, start, noteEnd);
        }
        running.plan = plan;
      }
    };
    return {
      set,
      tidy,
      remove() {
        all2.forEach((running) => {
          if (running.over === void 0) end2(running, 0);
        });
        all2.forEach(drop);
        all2 = [];
      }
    };
  }

  // src/effects/order.ts
  var MOVABLE = [...RUNNING.map(({ on, isLast: isLast2 }) => isLast2 ? [] : [on].flat()), ["djf"]];
  var DJF = MOVABLE.length - 1;
  var TAP = MOVABLE.length;
  var isLast = (i) => RUNNING[i]?.isLast ? 2 : i === TAP ? 1 : 0;
  var USUAL = [...MOVABLE.keys(), TAP].sort((a, b) => isLast(a) - isLast(b));
  var orders = /* @__PURE__ */ new Map();
  function orderOf(value) {
    if (value === void 0) return USUAL;
    const words = String(value).split(/[\s:,]+/);
    const key = words.join(":");
    const known = orders.get(key);
    if (known) return known;
    let order = USUAL;
    const named = [];
    for (const word of words.filter((word2) => word2)) {
      const i = MOVABLE.findIndex((names2) => names2.includes(word));
      if (i < 0) console.warn(`fxorder: can't move "${word}", only ${MOVABLE.flat().join(", ")}`);
      if (i < 0 || named.includes(i)) continue;
      if (named.length) {
        order = order.filter((x) => x !== i).flatMap((x) => x === named.at(-1) ? [x, i] : [x]);
      }
      named.push(i);
    }
    orders.set(key, order);
    return order;
  }
  function rearrange(context, [from, now, then, to], done) {
    const SOON = 0.01;
    const FADE5 = 8e-3;
    const SHORT = 3e-3;
    const pairs = (row) => [from, ...row.map(({ output }) => output)].map((node, i) => [node, row[i] ?? to]);
    const without = (all2, others) => all2.filter(([a, b]) => !others.some(([c, d]) => a === c && b === d));
    const [old, fresh] = [without(pairs(now), pairs(then)), without(pairs(then), pairs(now))];
    const placeOf = (node) => now.findIndex((x) => x === node || x.output === node);
    const wires = fresh.map(([a, b]) => {
      if (b === to || placeOf(a) < placeOf(b)) return;
      const wire = createWire(context);
      a.connect(wire.start);
      return wire;
    });
    const cut2 = (a, b) => {
      try {
        a.disconnect(b);
      } catch (_) {
      }
    };
    let timer;
    let end2 = 0;
    const fade = (toSecond, isAtOnce) => {
      const at = context.currentTime + SOON;
      end2 = at + (toSecond ? FADE5 : SHORT);
      for (const [, { input, second }] of fresh)
        for (const [{ gain }, value] of [[input, toSecond ? 0 : 1], [second, toSecond ? 1 : 0]]) {
          if (isAtOnce) gain.cancelScheduledValues(0);
          gain.setValueAtTime(isAtOnce ? value : 1 - value, isAtOnce ? context.currentTime : at);
          if (!isAtOnce) gain.linearRampToValueAtTime(value, end2);
        }
    };
    const steps = [
      () => fresh.forEach(([a, { second }], i) => (wires[i]?.out ?? a).connect(second)),
      (isAtOnce) => fade(true, isAtOnce),
      (isAtOnce) => {
        old.forEach(([a, { input }]) => cut2(a, input));
        fresh.forEach(([a, { input }]) => a.connect(input));
        fade(false, isAtOnce);
      },
      () => {
        fresh.forEach(([a, { second }], i) => {
          const wire = wires[i];
          cut2(a, wire?.start ?? second);
          wire?.remove();
        });
        done();
      }
    ];
    const next = () => {
      const isBusy = context.currentTime < end2 || steps.length === 3 && wires.some((wire) => wire && !wire.isRunning);
      if (context.state === "running" && isBusy) timer = setTimeout(next, 5);
      else {
        steps.shift()(false);
        if (steps.length) timer = setTimeout(next, 5);
      }
    };
    next();
    return () => {
      clearTimeout(timer);
      while (steps.length) steps.shift()(true);
    };
  }

  // src/effects/track.ts
  var IDLE = 30;
  var SAME2 = 1e-3;
  var CABLE = { on: "fxbus", controls: { fxbusgain: { param: "gain", def: 1 } } };
  var MODULATED = [...RUNNING, CABLE];
  function installTrackEffects(rt, isReady) {
    const inserts = globalThis.__trackEffects ??= /* @__PURE__ */ new Map();
    const param5 = (slot, name) => slot?.node.parameters.get(name);
    const nodesOf = () => audioController()?.nodes ?? {};
    const row = ({ slots, djf, tap }, order) => order.flatMap((i) => (i === DJF ? djf : i === TAP ? tap : slots[i]?.bypass) ?? []);
    const before = (orbit, insert, i) => row(insert, insert.order.slice(0, insert.order.indexOf(i))).at(-1)?.output ?? orbit.summingNode;
    const after = (insert, i) => row(insert, insert.order.slice(insert.order.indexOf(i) + 1))[0]?.input ?? insert.end.input;
    const arrange = (orbit, insert, context, order) => {
      insert.wanted = order;
      if (insert.finish) return;
      const [now, then] = [row(insert, insert.order), row(insert, order)];
      if (now.every((stage, i) => stage === then[i])) {
        insert.order = order;
        return;
      }
      insert.finish = rearrange(context, [orbit.summingNode, now, then, insert.end], () => {
        insert.order = order;
        insert.finish = void 0;
        arrange(orbit, insert, context, insert.wanted);
      });
    };
    const addDjf = (orbit, insert, djf) => {
      orbit.summingNode.disconnect(djf);
      const stage = { ...createEntry(djf.context, djf), output: djf };
      const [from, to] = [before(orbit, insert, DJF), after(insert, DJF)];
      from.disconnect(to);
      from.connect(stage.input);
      djf.connect(to);
      insert.djf = stage;
    };
    const addInsert = (orbit) => {
      const end2 = createEntry(orbit.output.context, orbit.output);
      const output = new GainNode(orbit.output.context, STEREO);
      const tap = { ...createEntry(output.context, output), output };
      const insert = {
        slots: [],
        order: USUAL,
        wanted: USUAL,
        ordered: -Infinity,
        end: end2,
        tap,
        cables: createCables(output),
        modulators: createModulators(output.context),
        buses: [],
        bused: -Infinity,
        isResting: false
      };
      const first = orbit.djfNode ?? orbit.summingNode;
      first.disconnect(orbit.output);
      orbit.summingNode.connect(tap.input);
      output.connect(end2.input);
      if (orbit.djfNode) addDjf(orbit, insert, orbit.djfNode);
      if (orbit.getDjf) {
        insert.own = orbit.getDjf;
        orbit.getDjf = function(...args) {
          const isNew = !orbit.djfNode;
          while (isNew && insert.finish) insert.finish();
          const djf = insert.own.apply(orbit, args);
          if (isNew) {
            djf.disconnect(orbit.output);
            orbit.summingNode.connect(row(insert, insert.order)[0].input);
            addDjf(orbit, insert, djf);
          }
          return djf;
        };
      }
      inserts.set(orbit, insert);
      return insert;
    };
    const addSlot = (orbit, insert, i, context, v, start) => {
      const node = RUNNING[i].make(context, v, start);
      const bypass = createBypass(context, node);
      const awake = new ConstantSourceNode(context, { offset: 0 });
      awake.connect(node);
      awake.start();
      bypass.turn(true, context.currentTime + 0.02);
      while (insert.finish) insert.finish();
      const [from, to] = [before(orbit, insert, i), after(insert, i)];
      from.disconnect(to);
      from.connect(bypass.input);
      bypass.output.connect(to);
      const modulators = createModulators(context);
      const slot = { context, bypass, node, awake, modulators, latest: start, since: null };
      if (insert.isMuted) param5(slot, "open")?.setValueAtTime(0, 0);
      return insert.slots[i] = slot;
    };
    const removeSlot = (orbit, insert, i) => {
      const { bypass, awake, node, modulators } = insert.slots[i];
      modulators.remove();
      RUNNING[i].end?.(node);
      while (insert.finish) insert.finish();
      const [from, to] = [before(orbit, insert, i), after(insert, i)];
      delete insert.slots[i];
      try {
        from.connect(to);
        from.disconnect(bypass.input);
      } catch (_) {
      }
      awake.stop();
      awake.disconnect();
      bypass.remove();
    };
    const remove = (orbit, insert) => {
      insert.slots.forEach((slot, i) => slot && removeSlot(orbit, insert, i));
      while (insert.finish) insert.finish();
      insert.modulators.remove();
      insert.cables.remove();
      const { djf, end: end2, tap } = insert;
      try {
        orbit.summingNode.disconnect(row(insert, insert.order)[0].input);
        djf?.output.disconnect();
        if (djf) orbit.summingNode.connect(djf.output);
        (djf?.output ?? orbit.summingNode).connect(orbit.output);
      } catch (_) {
      }
      ;
      [...Object.values(tap), end2.input, end2.second, djf?.input, djf?.second].forEach((node) => node?.disconnect());
      if (insert.own) orbit.getDjf = insert.own;
      inserts.delete(orbit);
    };
    let bay = createPatchBay();
    const plug = (number2, { cables, buses }, start) => cables.set(buses, (bus) => bay.isBack(number2, bus), start);
    const plugAll = (start) => {
      for (const [number2, orbit] of Object.entries(nodesOf())) {
        const insert = inserts.get(orbit);
        if (insert) plug(number2, insert, start);
      }
    };
    const isOn = ({ on }, v) => [on].flat().some((name) => v[name] !== void 0);
    const see = (v, context, start) => {
      if (context instanceof OfflineAudioContext) return;
      const isNew = bay.see(v);
      const { on, rest: rest2 } = takeModulations(v, canModulate(MODULATED, v));
      Object.assign(v, rest2);
      const end2 = start + (Number(v.duration) || 0);
      const orbit = nodesOf()[v.orbit ?? 1];
      if (!orbit) return;
      let insert = inserts.get(orbit);
      const hasAny = RUNNING.some((effect) => isOn(effect, v));
      if (isNew) plugAll(start);
      if (!insert && !hasAny && v.fxbus === void 0) return;
      if (!isReady(context)) return;
      insert ??= addInsert(orbit);
      insert.isResting = false;
      RUNNING.forEach((effect, i) => {
        let slot = insert.slots[i];
        const has = isOn(effect, v);
        if (!has && (!slot || slot.since !== null || start <= slot.latest + SAME2)) return;
        slot ??= addSlot(orbit, insert, i, context, v, start);
        const set = (name, value) => param5(slot, name)?.setValueAtTime(value, start);
        if (!has && slot.since === null) effect.off?.(slot.node, start);
        slot.since = has ? null : start;
        if (has) {
          slot.latest = start;
          Object.entries(effect.also?.(v) ?? {}).forEach(([name, value]) => set(name, value));
          effect.follow?.(slot.node, v, start);
        }
        for (const [name, control] of Object.entries(effect.controls)) {
          if (!has && control.def !== 0 && name !== effect.on) continue;
          const to = param5(slot, control.param);
          if (!to) continue;
          const value = paramValue(control, to, has ? v[name] : void 0);
          set(control.param, value);
          const modulated = control.by === void 0 ? to : param5(slot, control.by);
          slot.modulators.set(modulated, value, has && on.get(name) || [], start, end2);
        }
      });
      if (hasAny && (v.fxorder !== void 0 || start > insert.ordered + SAME2)) {
        if (v.fxorder !== void 0) insert.ordered = start;
        arrange(orbit, insert, context, orderOf(v.fxorder));
      }
      if (v.fxbus === void 0 && start <= insert.bused + SAME2) return;
      if (v.fxbus !== void 0) insert.bused = start;
      if (v.fxbus !== void 0) {
        const amount = curved(Number(v.fxbusgain ?? 1)) || 0;
        insert.cables.amount.setValueAtTime(amount, start);
        insert.modulators.set(insert.cables.amount, amount, on.get("fxbusgain") ?? [], start, end2);
      }
      insert.buses = v.fxbus === void 0 ? [] : [v.fxbus].flat().map(String);
      plug(v.orbit ?? 1, insert, start);
    };
    rt.onCleanup(watchNotes(see));
    const endless = (slot, i) => {
      const { endless: endless2 = [], controls } = RUNNING[i];
      return endless2.map((name) => ({ param: param5(slot, controls[name].param), rest: controls[name].def }));
    };
    const rest = (insert) => {
      insert.isResting = true;
      insert.slots.forEach((slot, i) => {
        const now = slot.context.currentTime;
        endless(slot, i).forEach(({ param: param6, rest: rest2 }) => {
          param6?.cancelScheduledValues(now).setValueAtTime(rest2, now);
          if (param6) slot.modulators.set(param6, rest2, [], now);
        });
        if (!scheduler()) param5(slot, "playing")?.cancelScheduledValues(now).setValueAtTime(0, now);
      });
    };
    const isEndless = ({ slots }) => slots.some((slot, i) => endless(slot, i).some(({ param: param6, rest: rest2 }) => param6 && param6.value !== rest2));
    const look = createLookAhead();
    let playing3;
    let coming = /* @__PURE__ */ new Map();
    let isSearching = false;
    let nextBay = bay;
    const lookAhead = (scheduler2) => {
      const pattern = playing();
      if (!pattern) return;
      if (pattern !== playing3) {
        playing3 = pattern;
        coming = /* @__PURE__ */ new Map();
        nextBay = createPatchBay();
        isSearching = true;
      }
      let isNew = false;
      const isDone = look(pattern, scheduler2.now(), (v) => {
        nextBay.see(v);
        isNew = bay.see(v) || isNew;
        const orbit = String(v.orbit ?? 1);
        const names2 = coming.get(orbit) ?? /* @__PURE__ */ new Set();
        coming.set(orbit, names2);
        for (const name in NEUTRAL) if (v[name] !== void 0) names2.add(name);
      });
      if (isNew) plugAll(0);
      if (!isDone || !isSearching) return;
      isSearching = false;
      bay = nextBay;
      for (const [number2, orbit] of Object.entries(nodesOf())) {
        const insert = inserts.get(orbit);
        if (insert && isEndless(insert) && !coming.has(number2)) rest(insert);
      }
    };
    const prepare = () => {
      const inFills = extensions().find((x) => x.inFills)?.inFills;
      for (const [number2, orbit] of Object.entries(nodesOf())) {
        const names2 = /* @__PURE__ */ new Set([...coming.get(number2) ?? [], ...inFills?.(+number2) ?? []]);
        if (!RUNNING.some((effect) => turnsOn(effect, names2))) continue;
        const { context } = orbit.summingNode;
        if (!isReady(context)) return;
        const insert = inserts.get(orbit) ?? addInsert(orbit);
        const now = context.currentTime;
        RUNNING.forEach((effect, i) => {
          if (!turnsOn(effect, names2)) return;
          const slot = insert.slots[i];
          if (!slot) addSlot(orbit, insert, i, context, {}, now).since = now;
          else if (slot.since !== null) slot.since = Math.max(slot.since, now);
        });
      }
    };
    const timer = setInterval(() => {
      const scheduler2 = scheduler();
      try {
        if (scheduler2) lookAhead(scheduler2);
      } catch (err) {
        console.debug("effects:", err);
      }
      prepare();
      if (!inserts.size) return;
      const orbits = new Set(Object.values(nodesOf()));
      inserts.forEach((insert, orbit) => {
        if (!orbits.has(orbit)) return remove(orbit, insert);
        insert.slots.forEach((slot, i) => {
          if (slot && slot.since !== null && slot.context.currentTime > slot.since + IDLE) removeSlot(orbit, insert, i);
        });
        insert.cables.tidy();
        [insert, ...insert.slots].forEach((x) => x?.modulators.tidy());
        if (!insert.slots.some((slot) => slot) && insert.cables.isEmpty()) remove(orbit, insert);
        else if (!scheduler2 && !insert.isResting) rest(insert);
      });
    }, 100);
    const live = Object.fromEntries(
      RUNNING.flatMap(
        ({ controls }, i) => Object.entries(controls).map(([name, control]) => [
          name,
          {
            scale: control.to ?? ((value) => value),
            params: (orbit) => [param5(inserts.get(orbit)?.slots[i], control.param)],
            resets: () => true,
            jumps: control.jumps,
            springs: control.springs
          }
        ])
      )
    );
    live.fxbusgain = {
      scale: curved,
      params: (orbit) => [inserts.get(orbit)?.cables.amount],
      ready: (v) => v.fxbus !== void 0,
      resets: (v) => v.fxbus !== void 0
    };
    rt.onCleanup(
      extend("trackEffects", {
        live,
        muted(orbit, isMuted, at) {
          const insert = inserts.get(nodesOf()[orbit]);
          if (!insert || insert.isMuted === isMuted) return;
          insert.isMuted = isMuted;
          insert.slots.forEach(
            (slot) => param5(slot, "open")?.setValueAtTime(isMuted ? 0 : 1, Math.max(at ?? 0, slot.context.currentTime))
          );
        }
      })
    );
    rt.onCleanup(() => {
      clearInterval(timer);
      if (rt.reinstalling) return;
      inserts.forEach((insert, orbit) => remove(orbit, insert));
      Reflect.deleteProperty(globalThis, "__trackEffects");
    });
    return (orbit, on) => inserts.get(nodesOf()[orbit])?.slots[RUNNING.findIndex((effect) => [effect.on].flat().includes(on))]?.node;
  }

  // src/effects/index.ts
  function installEffects(rt) {
    if (!globalThis.registerControl) return;
    rt.onCleanup(registerRunning([...RUNNING_CONTROLS, "fxbus", "fxbusgain"]));
    installPerGrain(rt);
    if (globalThis.registerChainEffect) installLowPassGate(rt);
    addToReference(rt, EFFECT_DOCS);
    const nodeOn = installTrackEffects(rt, preload(rt, "effects", [...RUNNING, { prepare: prepareWire }]));
    installLoops(rt, (orbit) => nodeOn(orbit, "looper"));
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

  // src/entries/effects.ts
  installFeature("effects", installEffects);
})();
/*!
 * The envelope, panning, limiter and reverb of the grains and the shimmer are ported to TypeScript from Beads:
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
