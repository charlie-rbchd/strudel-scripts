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
      listen: (type, fn, capture2) => {
        window.addEventListener(type, fn, capture2);
        cleanups.push(() => window.removeEventListener(type, fn, capture2));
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

  // src/shared/reference.ts
  var TAG = "strudel-scripts";
  var escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  var prose = (text) => escape(text).replace(/`([^`]+)`/g, "<code>$1</code>");
  var COLORS = { string: "#C3E88D", number: "#F78C6C", call: "#82AAFF", sign: "#89DDFF", comment: "#545454" };
  var TOKENS = /(?<comment>\/\/.*)|(?<string>"[^"]*"|'[^']*')|(?<number>(?<!\w)-?(?:\d+\.?\d*|\.\d+))|(?<call>[a-z]\w*(?=\())|(?<sign>[.,:|=*/+-]|=>)/gi;
  var highlight = (code) => {
    let html = "";
    let end = 0;
    for (const { 0: text, index, groups = {} } of code.matchAll(TOKENS)) {
      const kind = Object.keys(COLORS).find((name) => groups[name] !== void 0);
      html += `${escape(code.slice(end, index))}<span style="color:${COLORS[kind]}">${escape(text)}</span>`;
      end = index + text.length;
    }
    html += escape(code.slice(end));
    return `<pre class="shiki" style="background-color:#212121;color:#EEFFFF"><code>${html}</code></pre>`;
  };
  function entryOf(name, { text, args = {}, syntax, example, synonyms = [] }, isMethod) {
    const names = [name, ...synonyms];
    const call = (name2) => `${isMethod ? "pattern." : ""}${name2}(${Object.keys(args).join(", ")})`;
    const params = Object.entries(args);
    const entry = {
      name,
      longname: (isMethod ? "Pattern#" : "") + name,
      allNames: names.join(" "),
      synonyms,
      synonyms_text: synonyms.join(", "),
      tags: [TAG],
      description: `<p>${prose(text).replace(/\n/g, "</p><p>")}</p>`,
      syntaxHtml: highlight(syntax ?? names.map(call).join("\n")),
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

  // src/live-input/reference.ts
  var LIVE_INPUT_DOCS = {
    tunescale: {
      text: "Corrects the pitch of the sound `liveinput`, or of a take, to a scale. For all twelve notes, use `tuneamount(1)` instead.",
      args: { name: ['as in scale, such as "C:minor"', void 0, "string | Pattern"] },
      example: 's("liveinput").tunescale("C:minor").tunespeed(.1)'
    },
    tuneamount: {
      text: "How much of the pitch correction of `liveinput` there is. In between, held notes stay partly out of tune.",
      args: { amount: ["from 0 to 1"] },
      example: 's("liveinput").tunescale("C:minor").tuneamount(.7)'
    },
    tunespeed: {
      text: "How long the pitch correction of `liveinput` takes to get to the note. 0 is the hard, robotic effect. From about 0.15, vibrato and slides start to come through.",
      args: { seconds: ["0 is at once", 0] },
      example: 's("liveinput").tunescale("C:minor").tunespeed(.1)'
    },
    tuneharmony: {
      text: "Moves the voice of `liveinput` by steps of the scale, an octave at most. 2 is a third above, and 0 the voice itself.",
      args: { steps: ["up, or down below 0", 0] },
      example: 's("liveinput").tunescale("C:minor").tuneharmony("[0,2,4]")'
    },
    tunetranspose: {
      text: "Moves the pitch of `liveinput`.",
      args: { semitones: ["from -12 to 12", 0] },
      example: 's("liveinput").tunetranspose(7).formant(2)'
    },
    formant: {
      text: "Moves the vowels of `liveinput`, but not the pitch: up sounds like a smaller singer, down like a larger one.",
      args: { semitones: ["such as 2.5 or -3", 0] },
      example: 's("liveinput").formant("<-3 0 3>")'
    },
    tunevibrato: {
      text: "What the pitch correction of `liveinput` does with your vibrato. Without it, vibrato is corrected like the rest.",
      args: { amount: ["0 flattens it, 1 keeps it, and up to 3 boosts it"] },
      example: 's("liveinput").tunescale("C:minor").tunespeed(.1).tunevibrato(1)'
    },
    tunehumanize: {
      text: "Slows the pitch correction of `liveinput` down on held notes, so that they start in tune and then move.",
      args: { amount: ["from 0 to 1", 0] },
      example: 's("liveinput").tunescale("C:minor").tunespeed(.05).tunehumanize(.5)'
    },
    tuneflex: {
      text: "Only corrects the pitch of `liveinput` close to a note, so that slides and bends come through.",
      args: { amount: ["from 0 (everywhere) to 1 (very close)", 0] },
      example: 's("liveinput").tunescale("C:minor").tunespeed(.1).tuneflex(.4)'
    },
    tunebreath: {
      text: "How loud everything without a pitch is in `liveinput`, mostly breaths and some consonants.",
      args: { level: ["from 0 to 1", 1] },
      example: 's("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>").tunebreath(0)'
    },
    tunedrift: {
      text: "How far the notes of a chord drift apart in `liveinput`, so that they sound like several singers.",
      args: { amount: ["from 0 to 1", 0] },
      example: 's("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>").tunedrift(.7)'
    },
    vocoder: {
      text: "Makes any sound say what you say into the live input.\nTakes its bus in one string too: `vocoder:vocoderbus`",
      args: { bands: ["from 4 to 40. More are clearer, fewer more robotic."] },
      example: 'note("<[c3,eb3,g3] [c3,f3,ab3]>").s("supersaw").vocoder(20)'
    },
    vocoderbus: {
      text: "Takes the voice for `vocoder` from a bus of Strudel, instead of the live input.",
      args: { bus: ["the number of the bus that the voice plays into"] },
      example: 'stack(s("take1").slow(4).bus(1).dry(0), note("c2").s("sawtooth").vocoder(16).vocoderbus(1))'
    }
  };

  // src/shared/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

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
  var repl = () => globalThis.strudelMirror?.repl;
  var scheduler = () => {
    const s = repl()?.scheduler;
    return s?.started ? s : void 0;
  };
  var cps = () => repl()?.scheduler?.cps ?? 0.5;
  var heardAt = (s, cycle) => s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0);
  var heardNow = (s) => s.now() - (s.latency - (s.clock?.duration ?? 0)) * s.cps;

  // src/shared/follow.ts
  var following = (pat, key, read2) => extensions().find((x) => x.follow)?.follow(pat, "heard:" + key, read2) ?? pat;

  // src/live-input/follow.ts
  function installFollow({
    rt,
    L,
    tuner
  }) {
    const { heard, notesOf } = tuner;
    const pitch = (scale) => {
      const scales = scale === void 0 ? void 0 : reify(scale);
      const scaleAt = (time) => scales?.queryArc(time, time)[0]?.value;
      let notes = scales && notesOf(scaleAt(0));
      let last = 0;
      const read2 = () => {
        const sung = heard.pitch;
        if (sung) last = notes === void 0 ? sung : closest(sung, notes, last);
        return last;
      };
      const pat = signal((time) => {
        notes = scales && notesOf(scaleAt(time));
        return heard.pitch ? read2() : void 0;
      }).filterValues((v) => v !== void 0);
      return following(pat, "pitch:" + [scaleAt(0)].flat(9).join(":"), read2);
    };
    rt.onCleanup(
      extend("heard", {
        level: (name) => name === "liveinput" ? heard.level : void 0,
        source: (name) => name === "liveinput" ? L.gain : void 0,
        pitch
      })
    );
  }
  function closest(pitch, notes, last) {
    const distance = (note) => Math.abs(note - pitch) - (note === last ? 0.15 : 0);
    return Array.from({ length: 14 }, (_, i) => Math.floor(pitch) - 6 + i).filter((note) => notes >> (note % 12 + 12) % 12 & 1).reduce((best, note) => distance(note) < distance(best) ? note : best, Infinity);
  }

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
    const { on = old.mic, boost = old.micBoost, gate, device, takeLen } = read(KEY);
    return {
      on: on === true,
      boost: typeof boost === "number" ? boost : 0,
      gate: typeof gate === "number" ? gate : void 0,
      device: typeof device === "string" ? device : void 0,
      takeLen: typeof takeLen === "number" ? takeLen : void 0
    };
  }
  function savePrefs({ on, boost, gate, device, takeLen }) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ on, boost, gate, device, takeLen }));
    } catch (e) {
    }
  }

  // src/shared/hint.ts
  var DELETE = "⌫";
  var UNDO = ["alt+z", "undo"];
  var inCycles = (n) => `${n} cycle${n === 1 ? "" : "s"}`;
  var clearHint = (what) => ({
    title: "CLEAR",
    keys: [
      ["1-9", "one"],
      [DELETE, `all ${what}`]
    ]
  });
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

  // src/shared/worklet.ts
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

  // src/shared/capture.ts
  function createTape(channels, start, send) {
    const SIZE = 4096 * channels;
    let block = new Float32Array(SIZE);
    let used = 0;
    let late = -1;
    let end = Infinity;
    const flush = () => {
      if (used) send(block.slice(0, used), Math.max(0, late));
      block = new Float32Array(SIZE);
      used = late = 0;
    };
    return {
      stopAt: (frame) => void (end = frame),
      // a block of input, of which the first sample is at `frame`. Returns whether it goes on.
      hear(input, frame, length) {
        for (let i = 0; i < length; i++) {
          const at = frame + i;
          if (at >= end) {
            flush();
            send(null, 0);
            return false;
          }
          if (at < start) continue;
          if (late < 0) late = at - start;
          for (let c = 0; c < channels; c++) block[used++] = (input[c] ?? input[0])?.[i] ?? 0;
          if (used === SIZE) flush();
        }
        return true;
      }
    };
  }
  var worklet = defineModule(
    "capture",
    `const createTape = ${createTape.toString()}
register(NAME, class extends AudioWorkletProcessor {
  constructor({ processorOptions: { channels = 1, start = 0 } }) {
    super()
    this.clock = createClock()
    this.tape = createTape(channels, start, (samples, late) =>
      this.port.postMessage({ samples, late }, samples ? [samples.buffer] : []))
    this.port.onmessage = ({ data }) => this.tape.stopAt(data)
  }
  process([input], [output]) {
    return this.tape.hear(input, this.clock(output[0].length), output[0].length)
  }
})`
  );
  var prepareCapture = worklet.prepare;
  function capture(source, { channels, start, onSamples }) {
    const { context } = source;
    const frame = (time) => Math.round(time * context.sampleRate);
    const node = new AudioWorkletNode(context, worklet.name, {
      channelCount: channels,
      channelCountMode: "explicit",
      processorOptions: { channels, start: frame(start) }
    });
    let finish = () => {
    };
    const finished = new Promise((resolve) => finish = resolve);
    let heard = 0;
    let end = Infinity;
    const add = (samples) => {
      const part = samples.subarray(0, Math.max(0, end - heard));
      heard += part.length;
      if (part.length) onSamples(part);
    };
    node.port.onmessage = ({ data }) => {
      if (data.late) add(new Float32Array(data.late * channels));
      if (data.samples) return add(data.samples);
      try {
        source.disconnect(node);
      } catch (_) {
      }
      node.port.close();
      finish();
    };
    source.connect(node);
    return {
      stopAt(time) {
        end = Math.max(0, frame(time) - frame(start)) * channels;
        node.port.postMessage(frame(time));
        return finished;
      }
    };
  }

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

  // src/live-input/take-store.ts
  var use = database("live-input", "takes");
  var saveTake = (n, file) => use("readwrite", (store) => {
    if (file) store.put(file, n);
    else store.delete(n);
    return () => {
    };
  });
  var loadTakes = () => use("readonly", (store) => {
    const [names, files] = [store.getAllKeys(), store.getAll()];
    return () => names.result.map((n, i) => [Number(n), files.result[i]]);
  });

  // src/live-input/vocoder.ts
  function createFilters(rate, count) {
    const [LOW, HIGH] = [80, 8e3];
    const apart = (HIGH / LOW) ** (1 / (count - 1));
    const q = 1 / (Math.sqrt(apart) - 1 / Math.sqrt(apart));
    const centers = Array.from({ length: count }, (_, b) => LOW * apart ** b);
    const parts = centers.map((hz) => {
      const w = 2 * Math.PI * hz / rate;
      const alpha = Math.sin(w) / (2 * q);
      return [alpha / (1 + alpha), -2 * Math.cos(w) / (1 + alpha), (1 - alpha) / (1 + alpha)];
    });
    const state = new Float64Array(count * 4);
    return {
      centers,
      // One band of a block, through two filters in a row, which separates the bands better
      split(b, input, output) {
        const [gain, a1, a2] = parts[b];
        const at = b * 4;
        let [s1, s2, t1, t2] = [state[at], state[at + 1], state[at + 2], state[at + 3]];
        for (let i = 0; i < input.length; i++) {
          const x = gain * input[i];
          const y = x + s1;
          s1 = s2 - a1 * y;
          s2 = -x - a2 * y;
          const u = gain * y;
          const z = u + t1;
          t1 = t2 - a1 * z;
          t2 = -u - a2 * z;
          output[i] = z;
        }
        state[at] = s1;
        state[at + 1] = s2;
        state[at + 2] = t1;
        state[at + 3] = t2;
      }
    };
  }
  function createEar(rate, { centers, split }) {
    const HISS = 3e3;
    const [rising, falling] = [4e-3, 0.02].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    const band = new Float32Array(128);
    const levels = new Float32Array(centers.length);
    const before = new Float32Array(centers.length);
    const ear = {
      levels,
      before,
      hiss: 0,
      // how much of a consonant without a pitch it is, from 0 to 1
      hear(input) {
        before.set(levels);
        let [high, all2] = [0, 1e-9];
        for (let b = 0; b < centers.length; b++) {
          split(b, input, band);
          let level = levels[b];
          for (let i = 0; i < band.length; i++) {
            const x = Math.abs(band[i]);
            level += (x - level) * (x > level ? rising : falling);
          }
          levels[b] = level;
          all2 += level * level;
          if (centers[b] > HISS) high += level * level;
        }
        const wanted = Math.min(1, Math.max(0, (high / all2 - 0.3) / 0.4));
        ear.hiss += (wanted - ear.hiss) * 0.4;
      }
    };
    return ear;
  }
  function createVocoder(rate, { centers, split }, ear) {
    const HISS = 3e3;
    const gains = centers.map((hz) => 65 * Math.sqrt(centers.length / 16) * Math.sqrt(hz / 1e3));
    const smooth = 1 - Math.exp(-1 / rate / 0.01);
    const hissing = new Float32Array(128);
    const band = new Float32Array(128);
    let loud = 0;
    let seed = 1;
    return function play(input, output) {
      for (let i = 0; i < input.length; i++) {
        loud += (Math.abs(input[i]) - loud) * smooth;
        seed = seed * 16807 % 2147483647;
        hissing[i] = input[i] * (1 - ear.hiss) + (seed / 10737418235e-1 - 1) * loud * ear.hiss;
      }
      output.fill(0);
      for (let b = 0; b < centers.length; b++) {
        split(b, centers[b] > HISS ? hissing : input, band);
        let level = ear.before[b] * gains[b];
        const step = (ear.levels[b] * gains[b] - level) / output.length;
        for (let i = 0; i < output.length; i++) output[i] += band[i] * (level += step);
      }
    };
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
      let best = 0;
      let below = false;
      for (let lag2 = 1; lag2 <= longest + 1; lag2++) {
        const m = alike(coarse, end, lag2, Math.max(least, lag2));
        match[lag2] = m;
        if (m < 0.3) below = true;
        if (!below) match[lag2] = 0;
        else if (lag2 >= shortest && m > highest) [highest, best] = [m, lag2];
      }
      if (highest < 0.75) return 0;
      const isAsGood = (lag2) => match[lag2] > highest * 0.92 && (lag2 >= best || alike(coarse, end, lag2, Math.max(least, best)) > highest * 0.92);
      let lag = shortest;
      while (lag <= longest && !(match[lag] >= match[lag - 1] && match[lag] >= match[lag + 1] && isAsGood(lag))) lag++;
      if (lag > longest) return 0;
      const guess = Math.round((lag + top(match[lag - 1], match[lag], match[lag + 1])) * step);
      const length = Math.max(least * step, guess);
      let closest2 = guess;
      let [before, at, after] = [0, -1, 0];
      let previous = alike(recent, time, guess - step - 1, length);
      let current = alike(recent, time, guess - step, length);
      for (let l = guess - step; l <= guess + step; l++) {
        const following2 = alike(recent, time, l + 1, length);
        if (current > at) [closest2, before, at, after] = [l, previous, current, following2];
        previous = current;
        current = following2;
      }
      return closest2 + top(before, at, after);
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
  function createSinger(rate, { ago, time, lastSung, read: read2 }, { seed = 0, behind = 0, lead = 0 } = {}) {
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
      setWait(Math.round((lead + LATEST * behind * settings.drift) * rate / HOP));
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
      let closest2 = 0;
      let distance = Infinity;
      for (let note = Math.floor(pitch) - 6; note <= pitch + 7; note++) {
        if (!(scale >> (note % 12 + 12) % 12 & 1)) continue;
        const d = Math.abs(note - pitch) - (note === goal ? 0.15 : 0);
        if (d < distance) [closest2, distance] = [note, d];
      }
      return closest2 || pitch;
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

  // src/live-input/meter.ts
  function createMeter(rate, fall = 0.1) {
    const [rising, falling] = [5e-3, fall].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    let energy = 0;
    return function hear(input) {
      for (const x of input) energy += (x * x - energy) * (x * x > energy ? rising : falling);
      return Math.min(1, Math.max(0, (10 * Math.log10(energy + 1e-12) + 50) / 40));
    };
  }
  function createSteady() {
    let steady = 0;
    let other = 0;
    let looks = 0;
    return function next(pitch) {
      if (!pitch || Math.abs(pitch - steady) < 1) {
        looks = 0;
        return steady = pitch;
      }
      looks = Math.abs(pitch - other) < 1 ? looks + 1 : 1;
      other = pitch;
      if (looks >= 6) steady = pitch;
      return steady;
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
  var CODE = `const createListener = ${createListener.toString()}
const createSinger = ${createSinger.toString()}
const createGate = ${createGate.toString()}
const createMeter = ${createMeter.toString()}
const createSteady = ${createSteady.toString()}
const createFilters = ${createFilters.toString()}
const createEar = ${createEar.toString()}
const createVocoder = ${createVocoder.toString()}
const shared = createListener(sampleRate)
const SILENCE = new Float32Array(128)
let heard = -1
register(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(
    Object.entries(NAMES).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: "k-rate" }))
  )}
  constructor({ processorOptions }) {
    super()
    this.clock = createClock()
    this.meter = processorOptions.isEar && createMeter(sampleRate)
    this.steady = createSteady()
    this.blocks = 0
    this.note = 0
    this.own = processorOptions.isOwn && createListener(sampleRate) // it hears something else than the others
    this.singer = createSinger(sampleRate, this.own || shared, processorOptions)
    this.settings = {}
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], parameters) {
    clean(input)
    if (this.own) {
      this.own.hear(input[0] ?? SILENCE)
      return this.sing(output, parameters)
    }
    // all of them get the same input, at the same time, so the first one to run listens for the others
    const now = this.clock(SILENCE.length)
    if (heard < now) {
      if (!input[0]) return !this.stopped
      shared.hear(input[0])
      heard = now
    }
    if (this.meter) {
      const level = this.meter(input[0] ?? SILENCE)
      const pitch = this.steady(shared.ago(0).pitch)
      if (this.blocks++ % 4 === 0) this.port.postMessage({ pitch, level }) // each 10 ms
      return !this.stopped
    }
    return this.sing(output, parameters)
  }
  sing(output, parameters) {
    for (const name in parameters) this.settings[name] = parameters[name][0]
    this.singer.sing(output[0], this.settings)
    this.tell(this.settings.amount > 0 ? this.singer.goal() : 0)
    return !this.stopped
  }
  // the note that it goes to, when it is another one. 0 for none.
  tell(pitch) {
    const note = Math.round(pitch)
    if (note === this.note) return
    this.note = note
    this.port.postMessage(note)
  }
})
register(NAME + '-gate', class extends AudioWorkletProcessor {
  static parameterDescriptors = [{ name: 'level', defaultValue: ${NO_GATE}, automationRate: 'k-rate' }]
  constructor() {
    super()
    this.pass = createGate(sampleRate)
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], { level }) {
    clean(input)
    if (input[0]) this.pass(input, output, level[0])
    return !this.stopped
  }
})
// notes with the same voice and number of bands share an ear
const ears = new Map()
const earFor = (bands, from) => {
  const key = from + ':' + bands
  if (!ears.has(key)) ears.set(key, { ear: createEar(sampleRate, createFilters(sampleRate, bands)), at: -1 })
  return ears.get(key)
}
register(NAME + '-vocoder', class extends AudioWorkletProcessor {
  // superdough sets the end of a note to 0 once it is done with it
  static parameterDescriptors = [{ name: 'end', defaultValue: 1, automationRate: 'k-rate' }]
  constructor({ processorOptions: { bands, from } }) {
    super()
    this.clock = createClock()
    this.voice = earFor(bands, from)
    this.both = new Float32Array(128)
    this.channels = [0, 1].map(() => createVocoder(sampleRate, createFilters(sampleRate, bands), this.voice.ear))
  }
  mono([left, right]) {
    if (!right) return left ?? SILENCE
    for (let i = 0; i < left.length; i++) this.both[i] = (left[i] + right[i]) / 2
    return this.both
  }
  process([sound, voice], [output], { end }) {
    clean(sound)
    clean(voice)
    if (end[0] <= 0) {
      this.port.postMessage('done')
      return false
    }
    const now = this.clock(SILENCE.length)
    if (this.voice.at < now) {
      this.voice.ear.hear(this.mono(voice))
      this.voice.at = now
    }
    output.forEach((channel, c) => this.channels[c](sound[c] ?? sound[0] ?? SILENCE, channel))
    return true
  }
})`;
  var worklet2 = defineModule("live-tuner", CODE);
  var LEAD = 0.03;
  var IDLE = 10;
  var LASTS2 = 80;
  var LINGER = 300;
  var NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var nameOf = (note) => NOTES[note % 12] + (Math.floor(note / 12) - 1);
  var TUNING = CONTROLS.filter((control) => !["tunespeed", "tunehumanize", "tuneflex"].includes(control));
  var uses = (controls) => (v) => controls.some((control) => v[control] !== void 0);
  var hasTarget = uses(["note", "freq"]);
  var isVoice = (v) => /^(liveinput|take[1-9])$/.test(String(v.s));
  var isTuned = (v) => uses(TUNING)(v) || isVoice(v) && hasTarget(v);
  var isCorrected = (v) => uses(["tuneamount", "tunescale"])(v) || hasTarget(v);
  var between = (min, max) => (v) => Math.min(max, Math.max(min, v));
  function createTuner({ rt, L }) {
    if (globalThis.registerControl) CONTROLS.forEach((name) => globalThis.registerControl(name));
    rt.onCleanup(() => CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name)));
    const heard = { pitch: 0, level: 0 };
    const ofTakes = /* @__PURE__ */ new Map();
    let takes = 0;
    const createNode = (context, processorOptions, on) => {
      const node = new AudioWorkletNode(context, worklet2.name, {
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: "explicit",
        processorOptions
      });
      node.port.onmessage = ({ data }) => on(data);
      return node;
    };
    const discard = (node) => {
      try {
        L.gain?.disconnect(node);
      } catch (_) {
      }
      node.port.postMessage("stop");
      node.port.close();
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
      heard.pitch = heard.level = 0;
      forget();
    };
    const setGate = () => {
      const level = L.gateNode?.parameters.get("level");
      if (level) level.value = L.gate ?? NO_GATE;
    };
    const addGate = (source, gain) => {
      L.gateNode = new AudioWorkletNode(gain.context, worklet2.name + "-gate");
      setGate();
      source.disconnect();
      source.connect(L.gateNode).connect(gain);
    };
    const added = /* @__PURE__ */ new WeakSet();
    const prepare = async (context) => {
      await worklet2.prepare(context);
      added.add(context);
    };
    const attach = async () => {
      const { gain } = L;
      if (!gain?.context.audioWorklet) return;
      await prepare(gain.context);
      if (L.gain !== gain) return;
      release();
      if (L.source) addGate(L.source, gain);
      L.tuners = /* @__PURE__ */ new Map();
      L.ear = createNode(gain.context, { isEar: true }, (now) => Object.assign(heard, now));
      gain.connect(L.ear);
    };
    const singerOf = (orbit, n) => ({
      seed: Number(orbit ?? 0) + n * 0.618,
      behind: n && 0.3 + 0.7 * (n * 0.618 % 1)
    });
    const tunerFor = (orbit, n, { context }) => {
      const key = `${orbit}:${n}`;
      const one = singerOf(orbit, n);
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
    const settingsOf = (v) => {
      const target = targetOf(v);
      const goes = v.tunescale !== void 0 || target >= 0;
      return {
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
    };
    const set = (node, v, time) => Object.entries(settingsOf(v)).forEach(([name, value]) => node.parameters.get(name).setValueAtTime(value, time));
    const control = (name, scale, ready) => ({
      scale,
      ready,
      each: isTuned,
      params: (_, orbit) => [...L.tuners ?? [], ...ofTakes].filter(([key]) => key.startsWith(orbit + ":")).map(([, { node }]) => node.parameters.get(name))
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
    let shown = { text: "", at: -Infinity };
    let next = { text: "", since: 0 };
    const forget = () => {
      shown = { text: "", at: -Infinity };
      next = { text: "", since: 0 };
    };
    const pitch = (isSilent) => {
      const now = performance.now();
      const sung = heard.level > 0 ? Math.round(heard.pitch) : 0;
      let text = "";
      if (sung) {
        const time = L.gain?.context.currentTime ?? 0;
        const singing = [...L.tuners ?? []].filter(([key, { until }]) => until > time && !isSilent(parseInt(key)));
        const goals = new Set(singing.map(([, { goal }]) => goal).filter(Boolean));
        const names = [sung, ...goals.size === 1 ? goals : []].map((note) => nameOf(note).padEnd(3, " "));
        text = names.join(" → ");
      }
      if (text !== next.text) next = { text, since: now };
      if (text && (text === shown.text || now - next.since >= LASTS2)) shown = { text, at: now };
      return { text: shown.text, isSung: now - shown.at < LINGER };
    };
    return {
      heard,
      notesOf,
      // makes a sound say what a voice says. `from` tells voices apart.
      vocoder(context, voice, bands, from) {
        const node = new AudioWorkletNode(context, worklet2.name + "-vocoder", {
          numberOfInputs: 2,
          outputChannelCount: [2],
          processorOptions: { bands, from }
        });
        voice.connect(node, 0, 1);
        node.port.onmessage = () => {
          node.port.onmessage = null;
          try {
            voice.disconnect(node);
          } catch (_) {
          }
        };
        return node;
      },
      isReady: (context) => added.has(context),
      attach,
      prepare,
      isTuned,
      // A singer for a note that plays something else than the live input. `lead` is how much earlier it plays.
      forNote(v, source, { n, lead }) {
        const key = `${v.orbit}:take${takes++}`;
        const node = createNode(source.context, { ...singerOf(v.orbit, n), isOwn: true, lead }, () => {
        });
        set(node, v, source.context.currentTime);
        source.connect(node);
        ofTakes.set(key, { node, until: Infinity, goal: 0 });
        return {
          node,
          release() {
            ofTakes.delete(key);
            discard(node);
          }
        };
      },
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
        set(tuner.node, v, time);
        return tuner.node;
      }
    };
  }

  // src/live-input/takes.ts
  var FADE = 3e-3;
  var ATTACK = 5e-4;
  var nameOf2 = (n) => "take" + n;
  var slotOf = (n) => Number.isInteger(n) && n >= 1 && n <= 9;
  function createTakes({
    rt,
    L,
    tuner,
    turnOn,
    latency,
    save
  }) {
    const takes = /* @__PURE__ */ new Map();
    const urls = /* @__PURE__ */ new Map();
    let recording = null;
    let last = null;
    let clears = false;
    const { say, latest } = createMessages();
    const length = () => L.takeLen ?? 4;
    const soloed = () => extensions().find((x) => x.soloed)?.soloed() ?? [];
    const chords = /* @__PURE__ */ new Map();
    const triggerFor = (url) => async (time, value, onended = () => {
    }) => {
      const v = isControls(value) ? value : {};
      const play = globalThis.onTriggerSample;
      const context = audioController()?.audioContext;
      if (!play || !context) return;
      if (!tuner.isTuned(v)) return play(time, v, onended, [url]);
      const { note, freq, ...rest } = v;
      await tuner.prepare(context);
      const lead = time - LEAD > context.currentTime + 5e-3 ? LEAD : 0;
      const handle = await play(time - lead, rest, () => setTimeout(done, (lead + 0.1) * 1e3), [url]);
      if (!handle) return;
      const before = chords.get(v.orbit);
      const notes = before && Math.abs(before.time - time) < 1e-3 ? before.notes : 0;
      chords.set(v.orbit, { time, notes: notes + 1 });
      const singer = tuner.forNote({ ...rest, note, freq }, handle.node, { n: notes, lead });
      const done = () => {
        singer.release();
        onended();
      };
      return { ...handle, node: singer.node };
    };
    const letGo = (n) => {
      if (urls.has(n)) URL.revokeObjectURL(urls.get(n));
      urls.delete(n);
    };
    const put = (n, file) => {
      letGo(n);
      takes.set(n, file);
      const url = URL.createObjectURL(file);
      urls.set(n, url);
      registerSound(nameOf2(n), triggerFor(url), { type: "take" });
      if (audioController()?.audioContext?.state === "running")
        globalThis.getSampleBufferSource?.({ s: nameOf2(n) }, [url]).catch(() => {
        });
    };
    const drop = (n) => {
      letGo(n);
      takes.delete(n);
      globalThis.soundMap?.setKey(nameOf2(n), void 0);
    };
    const change = async (files) => {
      last = { at: performance.now(), replaced: files.map(([n]) => [n, takes.get(n)]) };
      files.forEach(([n, file]) => file ? put(n, file) : drop(n));
      await Promise.all(files.map(([n, file]) => saveTake(n, file))).catch((err) => {
        console.warn("live input: the takes only stay like this until you reload the page:", err);
      });
    };
    const cancel = () => {
      if (!recording) return;
      say(`take ${recording.n} canceled`);
      recording.canceled = true;
      void recording.capture?.stopAt(0);
      recording = null;
    };
    const lost = () => {
      if (recording?.capture && !recording.tracks.length) cancel();
    };
    const sourceOf = async ({ tracks }) => {
      if (tracks.length) {
        const mix = audioController()?.output?.channelMerger;
        if (!mix || !scheduler()) throw new Error("nothing plays");
        return { source: mix, latency: 0, channels: 2 };
      }
      await turnOn();
      const { gain } = L;
      if (!gain) throw new Error("the live input is not running");
      return { source: gain, latency: latency(), channels: 1 };
    };
    const record = async (n, cycles = length()) => {
      if (!slotOf(n)) return console.warn("live input: takes go from 1 to 9");
      const again = recording?.n === n;
      cancel();
      if (again) return;
      const r = { n, tracks: soloed(), start: Infinity, end: Infinity, canceled: false };
      recording = r;
      try {
        const { source, latency: latency2, channels } = await sourceOf(r);
        const context = r.context = source.context;
        await prepareCapture(context);
        if (r.canceled) return;
        const s = scheduler();
        const first = s && Math.ceil((heardNow(s) + 0.02 * s.cps) / cycles) * cycles;
        r.start = s ? heardAt(s, first) : context.currentTime + 0.05;
        r.end = r.start + cycles / cps();
        const blocks = [];
        r.capture = capture(source, { channels, start: r.start + latency2, onSamples: (block) => blocks.push(block) });
        await r.capture.stopAt(r.end + latency2);
        if (r.canceled) return;
        recording = null;
        const rate = context.sampleRate;
        const samples = new Float32Array(blocks.reduce((sum, block) => sum + block.length, 0));
        blocks.reduce((at, block) => (samples.set(block, at), at + block.length), 0);
        const fades = [r.tracks.length ? ATTACK : FADE, FADE].map((seconds) => Math.round(seconds * rate) * channels);
        for (let i = 0; i < samples.length; i++) {
          const frame = i - i % channels;
          const left = samples.length - channels - frame;
          samples[i] *= Math.min(1, frame / fades[0], left / fades[1]);
        }
        await change([[n, wav([samples], { channels, rate })]]);
        say(`s("${nameOf2(n)}") is ready`);
      } catch (err) {
        if (recording === r) recording = null;
        console.warn("live input: could not record a take:", err);
        say("could not record, see the console");
      }
    };
    const undo = async () => {
      if (!last) return;
      const { replaced } = last;
      const done = change(replaced);
      last = null;
      await done;
      say(replaced.map(([n, file]) => `take ${n} is ${file ? "back" : "gone"}`).join(", "));
    };
    const clear = async (...numbers) => {
      const there = numbers.filter((n) => takes.has(n));
      if (!there.length) return say("no take to clear");
      await change(there.map((n) => [n, void 0]));
      say(there.length > 1 ? "all takes cleared" : `take ${there[0]} cleared`, UNDO);
    };
    const clearAll = () => clear(...takes.keys());
    const exportAll = () => {
      if (!takes.size) return say("no takes to export");
      const typeOf = (file) => file instanceof File && /\.\w+$/.exec(file.name)?.[0] || ".wav";
      downloadAll([...takes].map(([n, file]) => [nameOf2(n) + typeOf(file), file]));
      say("takes exported");
    };
    const importFiles = async () => {
      const files = await choose("audio/*", true);
      const added = /* @__PURE__ */ new Map();
      for (const file of files) {
        const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n2) => !takes.has(n2) && !added.has(n2));
        const n = Number(/^take([1-9])\b/i.exec(file.name)?.[1] ?? free);
        if (slotOf(n)) added.set(n, file);
      }
      if (added.size) await change([...added]);
      const left = files.length - added.size;
      const names = [...added.keys()].map((n) => `s("${nameOf2(n)}")`);
      say(
        [names.length && "ready: " + names.join(" "), left && `no room for ${left} of the files`].filter(Boolean).join(", ")
      );
    };
    const setLength = (cycles) => {
      L.takeLen = Math.min(64, Math.max(1, Math.round(cycles) || 1));
      save();
    };
    loadTakes().then((all2) => all2.forEach(([n, file]) => !takes.has(n) && put(n, file))).catch(() => {
    });
    rt.onCleanup(cancel);
    rt.onCleanup(() => [...urls.keys()].forEach(letGo));
    const clearStep = () => {
      if (clears) void clearAll();
      clears = !clears;
    };
    const keepAll = () => {
      clears = false;
    };
    const arm = {
      code: "KeyT",
      label: "T",
      doc: "takes",
      more: [
        ["+1-9", "record the input or what is soloed, again to cancel"],
        ["- =", "how many cycles"],
        ["+Delete", "clear (twice = all)"],
        ["+E", "export"],
        ["+I", "import"]
      ],
      hint: () => clears ? clearHint("takes") : {
        title: "TAKE",
        keys: [
          ["1-9", `record ${soloed().join(" + ") || "the input"}`],
          ["- =", inCycles(length())],
          [DELETE, "clear"],
          ["E", "export"],
          ["I", "import"]
        ]
      },
      digit(n) {
        const clearing = clears;
        clears = false;
        if (n > 0) return clearing ? clear(n) : record(n);
      },
      keys: {
        Minus: () => setLength(length() / 2),
        Equal: () => setLength(length() * 2),
        Backspace: clearStep,
        Delete: clearStep,
        KeyE: exportAll,
        KeyI: () => void importFiles()
      },
      repeats: ["Minus", "Equal"],
      up: keepAll,
      reset: keepAll,
      stray: keepAll,
      // any other key cancels a pending clear
      message: latest
    };
    return {
      arm,
      undo: () => last && { at: last.at, run: undo },
      lost,
      cancel,
      // for the mode line
      status() {
        if (!recording) return "";
        const { n, tracks, context, start, end } = recording;
        const now = context?.currentTime ?? 0;
        const take = [`take ${n}`, ...tracks.length ? [`of ${tracks.join(" + ")}`] : []].join(" ");
        const cycles = (seconds) => (Math.max(0, seconds) * cps()).toFixed(1);
        if (start === Infinity) return take;
        return now < start ? `${take} in ${cycles(start - now)}` : `${take}: ${cycles(end - now)} left`;
      },
      api: {
        recordTake: record,
        setTakeLen: setLength,
        clearTake: (n) => clear(n),
        clearTakes: clearAll,
        undoTake: undo,
        exportTakes: exportAll,
        importTakes: importFiles,
        takes: () => [...takes.keys()].sort()
      }
    };
  }

  // src/live-input/vocoder-effect.ts
  var CONTROLS2 = ["vocoder", "vocoderbus"];
  function installVocoder({
    rt,
    L,
    tuner
  }) {
    const register = globalThis.registerChainEffect;
    if (!register || !globalThis.registerControl) return;
    globalThis.registerControl(CONTROLS2);
    globalThis.registerControl("vocoderbus");
    register("vocoder", ({ audioContext, fx }) => {
      const { vocoder, vocoderbus } = fx;
      const bands = Math.round(Math.min(40, Math.max(4, Number(vocoder) || 16)));
      const bus = vocoderbus === void 0 ? void 0 : audioController()?.getBus?.(vocoderbus);
      const voice = bus ?? (vocoderbus === void 0 ? L.gain : void 0);
      if (!tuner.isReady(audioContext)) tuner.prepare(audioContext).catch((err) => console.warn("live input:", err));
      if (!voice || voice.context !== audioContext || !tuner.isReady(audioContext))
        return new GainNode(audioContext, { gain: 0 });
      return tuner.vocoder(audioContext, voice, bands, bus ? "bus" + String(vocoderbus) : "input");
    });
    rt.onCleanup(() => {
      register("vocoder", () => void 0);
      CONTROLS2.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name));
    });
  }

  // src/live-input/index.ts
  function installLiveInput(rt) {
    const FADE2 = 5e-3;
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
      voice.tap.gain.setTargetAtTime(0, end, FADE2);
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
      tap.gain.linearRampToValueAtTime(1, time + FADE2);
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
      takes.lost();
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
    const open2 = (device) => navigator.mediaDevices.getUserMedia({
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
      if (!L.device) return open2();
      let chosen = await findChosen();
      if (chosen) return open2(chosen.deviceId);
      const other = await open2();
      chosen = await findChosen();
      if (!chosen) {
        console.warn(`live input: "${L.device}" is not there, so this is the default device`);
        return other;
      }
      other.getTracks().forEach((t) => t.stop());
      return open2(chosen.deviceId);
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
          L.stream = await open2(isDefault ? void 0 : deviceId);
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
    const inputLatency = () => L.stream?.getAudioTracks?.()[0]?.getSettings().latency;
    const latency = () => (ctxOf()?.outputLatency || 0) + (inputLatency() ?? 0);
    const takes = createTakes({ rt, L, tuner, turnOn, latency, save: () => savePrefs(L) });
    installFollow({ rt, L, tuner });
    installVocoder({ rt, L, tuner });
    if (running()) addTuner();
    registerSound("liveinput", trigger, { type: "synth", prebake: true });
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
        latency: inputLatency()
      }),
      devices: async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput").map((d) => ({ id: d.deviceId, label: d.label })),
      ...takes.api
    };
    globalThis.liveInput = api;
    addToReference(rt, LIVE_INPUT_DOCS);
    rt.onCleanup(
      extend("live input", {
        status(isSilent) {
          const take = takes.status();
          const { text, isSung } = tuner.pitch(isSilent);
          const mic = text && isSung ? { text: "mic " + text } : { text: "mic", faint: text };
          return [take ? { text: take, stop: takes.cancel } : [], running() ? { ...mic, stop: turnOff } : []].flat();
        },
        arms: [takes.arm],
        undo: takes.undo,
        keys: {
          KeyM: { label: "M", doc: 'toggle live input (the microphone, as s("liveinput"))', run: () => api.toggle() }
        },
        live: tuner.live,
        latency: (v) => running() && (v.s === "liveinput" || v.vocoder && v.vocoderbus === void 0) ? latency() : 0,
        diag: () => ({ inputLatency: inputLatency() })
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
