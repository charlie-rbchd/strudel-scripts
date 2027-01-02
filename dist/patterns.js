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

  // src/shared/accents.ts
  var isAccent = (e) => e.key === "Dead" || e.keyCode === 229;
  function createFocusKeeper() {
    let unfocused = null;
    return {
      unfocus(code) {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement) || el === document.body) return;
        unfocused = { el, code };
        el.blur();
      },
      refocus() {
        if (unfocused && document.activeElement === document.body) unfocused.el.focus({ preventScroll: true });
        unfocused = null;
      },
      isFor: (code) => unfocused?.code === code,
      // the key that took the focus away
      moveTo(code) {
        if (unfocused) unfocused.code = code;
      }
    };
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

  // src/shared/hint.ts
  var SHIFT = "⇧";
  var DELETE = "⌫";
  var ENTER = "↩";
  var inCycles = (n) => `${n} cycle${n === 1 ? "" : "s"}`;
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

  // src/shared/strudel.ts
  var audioController = () => globalThis.getSuperdoughAudioController?.();
  var watched = /* @__PURE__ */ new WeakMap();
  function watchSound(name, by, see) {
    const sound = globalThis.getSound?.(name);
    if (!sound?.onTrigger || watched.get(sound)?.all.has(by)) return;
    const { onTrigger } = sound;
    const all2 = watched.get(sound)?.all ?? /* @__PURE__ */ new Map();
    if (!watched.has(sound)) {
      const done = (value, handle) => {
        if (handle) all2.forEach((see2) => see2(value, handle));
        return handle;
      };
      sound.onTrigger = (time, value, ...rest) => {
        const handle = onTrigger(time, value, ...rest);
        return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle);
      };
      watched.set(sound, { all: all2, undo: () => sound.onTrigger = onTrigger });
    }
    all2.set(by, see);
    return () => {
      all2.delete(by);
      if (all2.size) return;
      watched.get(sound)?.undo();
      watched.delete(sound);
    };
  }
  var repl = () => globalThis.strudelMirror?.repl;
  var scheduler = () => {
    const s = repl()?.scheduler;
    return s?.started ? s : void 0;
  };
  var stoppedOrNot = () => repl()?.scheduler;
  var playing = () => repl()?.scheduler?.pattern;
  var heardAt = (s, cycle) => s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0);
  var cycleAt = (s, time) => s.now() + (time - s.getTime() - s.latency + (s.clock?.duration ?? 0)) * s.cps;
  var play = (s, hap) => globalThis.getScheduleFunc?.()?.(hap, heardAt(s, hap.whole.begin.valueOf()), s.cps);
  var SOON = 0.012;
  var soonest = (s, time = 0) => cycleAt(s, Math.max(time, s.getTime() + SOON));
  function playMissed(s, cycle, isMissed) {
    if (s.lastEnd === void 0 || cycle >= s.lastEnd) return;
    for (const hap of playing()?.queryArc(cycle, s.lastEnd, { _cps: s.cps, cyclist: "cyclist" }) ?? [])
      if (hap.hasOnset() && isMissed(hap)) play(s, hap);
  }
  var heardNow = (s) => s.now() - (s.latency - (s.clock?.duration ?? 0)) * s.cps;
  function onLoad(then) {
    const mirror = globalThis.strudelMirror;
    if (!mirror?.setCode) return () => {
    };
    const { setCode } = mirror;
    mirror.setCode = (code) => {
      setCode.call(mirror, code);
      then();
    };
    return () => void Reflect.deleteProperty(mirror, "setCode");
  }
  var openCode = () => globalThis.strudelMirror?.editor?.state.doc.toString() ?? "";
  var placesOf = (what, code = openCode()) => {
    return [...code.matchAll(what)].filter(
      ({ index }) => !/(^|\s)\/\//.test(code.slice(code.lastIndexOf("\n", index) + 1, index))
    );
  };
  var isInCode = (what) => placesOf(what).length > 0;
  var isEvaluated = (what) => placesOf(what, repl()?.state?.activeCode ?? "").length > 0;
  function replaceInCode(what, insert) {
    const changes = placesOf(what).map(({ index, 0: { length } }) => ({ from: index, to: index + length, insert }));
    if (changes.length) globalThis.strudelMirror?.editor?.dispatch({ changes });
    return changes.length > 0;
  }

  // src/jam/notation.ts
  var NAMES = ["c", "c#", "d", "eb", "e", "f", "f#", "g", "ab", "a", "bb", "b"];
  var nameOf = (midi) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
  var LEGATO = 1;
  function tidy({ notes, steps, grid }) {
    const sorted = [...notes].sort((a, b) => a.step - b.step || b.length - a.length);
    const once = sorted.filter((x, i) => sorted.findIndex((y) => y.step === x.step && y.note === x.note) === i);
    const end = ({ step, length }) => Math.min(steps, step + length);
    const cut = once.map((x) => {
      const later = once.filter((y) => y.step > x.step && y.step < end(x));
      const next = later.find((y) => y.note === x.note || end(x) - y.step <= LEGATO);
      return { ...x, length: (next?.step ?? end(x)) - x.step };
    });
    return { notes: cut, steps, grid };
  }
  var divisor = (a, b) => b ? divisor(b, a % b) : a;
  function voicesOf(notes) {
    const chords = /* @__PURE__ */ new Map();
    notes.forEach((x) => {
      const key = `${x.step} ${x.length}`;
      chords.set(key, [...chords.get(key) ?? [], x]);
    });
    const voices = [];
    for (const chord of chords.values()) {
      const { step } = chord[0];
      const free = voices.find((voice) => voice.at(-1)[0].step + voice.at(-1)[0].length <= step);
      if (free) free.push(chord);
      else voices.push([chord]);
    }
    return voices;
  }
  function write(words, grid) {
    const steps = words.reduce((sum, [, length]) => sum + length, 0);
    const by = words.map(([, length]) => length).reduce(divisor, divisor(steps, grid));
    const all2 = words.map(([word, length]) => length === by ? word : `${word}@${length / by}`).join(" ");
    if (steps === grid) return all2;
    return grid === by ? `<${all2}>` : `<${all2}>*${grid / by}`;
  }
  var namesIn = (chord) => chord.length > 1 ? `[${chord.map(({ note }) => note).join(",")}]` : chord[0].note;
  var showVelocity = (velocity) => String(+velocity.toFixed(2)).replace(/^0\./, ".");
  var velocityOf = (chord) => showVelocity(Math.max(...chord.map(({ velocity }) => velocity)));
  function toCode(phrase) {
    const { notes, steps, grid } = tidy(phrase);
    const voices = voicesOf(notes);
    const notesOf = (voice) => {
      let at = 0;
      const words = voice.flatMap((chord) => {
        const { step, length } = chord[0];
        const rest = step - at;
        at = step + length;
        return [
          ["~", rest],
          [namesIn(chord), length]
        ];
      });
      return write(
        [...words, ["~", steps - at]].filter(([, length]) => length > 0),
        grid
      );
    };
    const velocitiesOf = (voice) => {
      const changes = voice.filter((chord, i) => !i || velocityOf(chord) !== velocityOf(voice[i - 1]));
      if (changes.length === 1) return velocityOf(changes[0]);
      const starts = changes.map((chord, i) => i ? chord[0].step : 0);
      return `"${write(
        changes.map((chord, i) => [velocityOf(chord), (starts[i + 1] ?? steps) - starts[i]]),
        grid
      )}"`;
    };
    const withVelocity = (code, velocity) => velocity === "1" ? code : `${code}.velocity(${velocity})`;
    const velocities = voices.map(velocitiesOf);
    if (new Set(velocities).size === 1 || voices.length === 1)
      return withVelocity(`note("${voices.map(notesOf).join(", ")}")`, velocities[0]);
    return `stack(${voices.map((voice, i) => withVelocity(`note("${notesOf(voice)}")`, velocities[i])).join(", ")})`;
  }

  // src/jam/computer-keyboard.ts
  var KEYS = "KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon".split(" ");
  var JAM = /\bjam\(\s*\)/g;
  var REPEATS = "KeyZ KeyX KeyC KeyV BracketLeft BracketRight Minus Equal Backspace Delete".split(" ");
  var TYPES = ["Enter", "Backspace", "Delete", "Tab"];
  function installComputerKeyboard(rt, player, recorder) {
    const { say, latest } = createMessages();
    let isOn = false;
    let octave = 4;
    let velocity = 1;
    const down = /* @__PURE__ */ new Set();
    const focus = createFocusKeeper();
    let unwatch = () => {
    };
    const press = (key, note) => {
      down.add(key);
      player.press(key, note, velocity);
      recorder.press(key, note, velocity);
    };
    const release = (key) => {
      if (!down.delete(key)) return;
      player.release(key);
      recorder.release(key);
    };
    const releaseAll = () => down.forEach(release);
    const turnOn = () => {
      if (!isInCode(JAM)) return say("no jam() in the code");
      if (!isEvaluated(JAM)) return say("evaluate the code first", ["ctrl+enter", "evaluate"]);
      isOn = true;
      unwatch = onLoad(() => {
        turnOff();
        if (!recorder.kind()) return;
        recorder.cancel();
        say("recording dropped");
      });
    };
    const turnOff = () => {
      releaseAll();
      isOn = false;
      unwatch();
    };
    const finish = () => {
      turnOff();
      if (recorder.kind()) write2();
    };
    const write2 = () => {
      releaseAll();
      const phrase = recorder.finish();
      if (!phrase) return say("nothing recorded");
      const code = toCode(phrase);
      if (!replaceInCode(JAM, code)) {
        console.log("jam():", code);
        return say("no jam() to write to: it is in the console");
      }
      turnOff();
      say("written into the code", ["ctrl+enter", "play it from there"]);
    };
    const record = (kind) => {
      if (recorder.kind()) return write2();
      if (!isInCode(JAM)) return say("no jam() in the code");
      if (kind === "live" && !scheduler()) return say("live recording needs the music to play");
      recorder.start(kind);
    };
    const CONTROLS2 = {
      KeyZ: () => octave = Math.max(0, octave - 1),
      KeyX: () => octave = Math.min(8, octave + 1),
      KeyC: () => velocity = Math.max(0.1, +(velocity - 0.1).toFixed(1)),
      KeyV: () => velocity = Math.min(1, +(velocity + 0.1).toFixed(1)),
      KeyR: (e) => record(e.shiftKey ? "steps" : "live"),
      Enter: () => recorder.kind() && write2(),
      Space: recorder.rest,
      Backspace: recorder.undo,
      Delete: recorder.undo,
      Digit1: () => recorder.setTiming("fit"),
      Digit2: () => recorder.setTiming("straight"),
      Digit3: () => recorder.setTiming("triplets"),
      BracketLeft: () => recorder.changeGrid(-1),
      BracketRight: () => recorder.changeGrid(1),
      Minus: () => recorder.changeCycles(-1),
      Equal: () => recorder.changeCycles(1)
    };
    const onKeyDown = (e) => {
      if (e.key === "Meta") releaseAll();
      if (!isOn || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const drops = e.code === "Escape" && !!recorder.kind();
      if (e.key.length !== 1 && !TYPES.includes(e.key) && !isAccent(e) && !drops) return;
      e.preventDefault();
      e.stopPropagation();
      if (isAccent(e)) focus.unfocus(e.code);
      if (e.repeat && !REPEATS.includes(e.code)) return;
      if (drops) {
        recorder.cancel();
        return say("recording dropped");
      }
      const step = KEYS.indexOf(e.code);
      if (step >= 0) press(e.code, (octave + 1) * 12 + step);
      else CONTROLS2[e.code]?.(e);
    };
    const onKeyUp = (e) => {
      release(e.code);
      if (focus.isFor(e.code)) focus.refocus();
    };
    const onBlur = () => {
      releaseAll();
      focus.refocus();
    };
    rt.listen("keydown", onKeyDown, true);
    rt.listen("keyup", onKeyUp, true);
    rt.listen("blur", onBlur);
    const hint = () => {
      if (!isOn) return null;
      const { size, timing, cycles, notes, step, isOpen } = recorder.settings();
      const ends = [
        [DELETE, "undo"],
        ["esc", "drop"]
      ];
      const plays = [
        ["Z X", `octave ${octave}`],
        ["C V", `velocity ${showVelocity(velocity)}`]
      ];
      const length = size === 1 ? inCycles(1) : `1/${size}`;
      const steps = timing === "fit" ? "all in 1 cycle" : length + (timing === "triplets" ? "T" : "");
      const grid = ["[ ]", steps];
      if (recorder.kind() === "live")
        return {
          title: `REC ${notes}`,
          keys: [[ENTER, "write"], ["- =", inCycles(cycles)], grid, ...ends, ...plays.slice(1)]
        };
      if (recorder.kind() === "steps")
        return {
          title: `STEP ${step}`,
          keys: [[ENTER, "write"], ["space", isOpen ? "longer" : "rest"], grid, ...ends, ...plays.slice(1)]
        };
      return {
        title: "KEYS",
        keys: [["R", "record"], [SHIFT + "R", "by step"], ...plays]
      };
    };
    const status = () => {
      if (!isOn) return [];
      const keys = `keys c${octave} ${showVelocity(velocity)}`;
      return [{ text: (recorder.kind() ? "rec " : "") + keys, stop: finish }];
    };
    rt.onCleanup(() => unwatch());
    rt.onCleanup(
      extend("computer keyboard", {
        status,
        keys: {
          KeyJ: {
            label: "J",
            doc: "jam: play jam() with the letters, until you press it again",
            more: [
              ["R", "record live"],
              ["Shift+R", "by step"],
              ["Z X", "octave"],
              ["C V", "velocity"],
              ["[ ]", "step length"],
              ["- =", "cycles"],
              ["1 2 3", "all steps in 1 cycle, straight, triplets"]
            ],
            run: () => isOn ? finish() : turnOn(),
            message: latest,
            hint
          }
        }
      })
    );
  }

  // src/jam/note-recorder.ts
  var FINEST = 32;
  var LONGEST = 16;
  function createNoteRecorder() {
    let kind = null;
    let size = 16;
    let isTriplets = false;
    let fits = false;
    let cycles = 4;
    let live = [];
    let steps = [];
    let open = null;
    const held = /* @__PURE__ */ new Set();
    let kept = null;
    const now = () => {
      const s = scheduler();
      return s ? cycleAt(s, s.getTime() - (audioController()?.audioContext.outputLatency || 0)) : null;
    };
    const coarsest = () => isTriplets ? 2 : 1;
    const sizeNow = () => Math.max(size, coarsest());
    const gridNow = () => (isTriplets ? 1.5 : 1) * sizeNow();
    const isFit = () => fits && kind !== "live";
    const ofLive = () => {
      const grid = gridNow();
      const total = cycles * grid;
      const notes = live.map(({ at, cycles: lasts, note, velocity }) => {
        const step = Math.round(at * grid);
        const length = lasts === null ? 1 : Math.max(1, Math.round((at + lasts) * grid) - step);
        const after = (step + total / 2) / grid;
        return { step: (step % total + total) % total, length, note: nameOf(note), velocity, after };
      });
      return { notes, steps: total, grid };
    };
    const ofSteps = () => {
      let at = 0;
      const notes = steps.flatMap(({ notes: notes2, length }) => {
        const step = at;
        at += length;
        return notes2.map(({ note, velocity }) => ({ step, length, note: nameOf(note), velocity, after: -Infinity }));
      });
      return { notes, steps: at, grid: isFit() ? at : gridNow() };
    };
    const phrase = () => kind === "live" ? ofLive() : ofSteps();
    const clear = () => {
      live = [];
      steps = [];
      open = null;
      kind = null;
    };
    return {
      kind: () => kind,
      start(next) {
        clear();
        kept = null;
        kind = next;
      },
      press(key, note, velocity = 1) {
        held.add(key);
        if (kind === "live") {
          const at = now();
          if (at !== null) live.push({ key, at, cycles: null, note, velocity });
        } else if (kind === "steps") {
          if (!open) steps.push(open = { notes: [], length: 1 });
          open.notes.push({ note, velocity });
        }
      },
      release(key) {
        held.delete(key);
        if (!held.size) open = null;
        const note = live.find((x) => x.key === key && x.cycles === null);
        if (note) note.cycles = Math.max(0, (now() ?? note.at) - note.at);
      },
      // the next step is a rest, or the one that you hold gets longer
      rest() {
        if (open) open.length++;
        else if (kind === "steps") steps.push({ notes: [], length: 1 });
      },
      undo() {
        if (kind === "live") live.pop();
        else steps.pop();
        open = null;
      },
      setTiming(timing) {
        if (timing === "fit" && kind === "live") return;
        fits = timing === "fit";
        if (!fits) isTriplets = timing === "triplets";
      },
      // the steps get longer or shorter, and have a length of their own again
      changeGrid(by) {
        size = Math.min(FINEST, Math.max(coarsest(), sizeNow() * 2 ** by));
        fits = false;
      },
      changeCycles(by) {
        cycles = Math.min(LONGEST, Math.max(1, cycles * 2 ** by));
      },
      settings: () => {
        const taken = steps.reduce((sum, { length }) => sum + length, 0);
        const timing = isFit() ? "fit" : isTriplets ? "triplets" : "straight";
        return { size: sizeNow(), timing, cycles, notes: live.length, step: taken + (open ? 0 : 1), isOpen: !!open };
      },
      // ends it. What it returns is null without notes, and repeats until forget().
      finish() {
        const done = phrase();
        clear();
        if (!done.notes.length) return null;
        kept = done;
        return done;
      },
      cancel: clear,
      forget() {
        if (!kind) kept = null;
      },
      // the notes that start between two cycles, of what goes around
      repeated(begin, end) {
        const loop = kind === "live" ? ofLive() : kept;
        if (!loop) return [];
        const { notes, steps: steps2, grid } = loop;
        const after = new Map(notes.map((x) => [`${x.step} ${x.note}`, x.after]));
        return tidy({ notes, steps: steps2, grid }).notes.flatMap((x) => {
          const until = after.get(`${x.step} ${x.note}`) ?? -Infinity;
          const isHeard = (cycle) => cycle <= until && cycle > until - steps2 / grid;
          const from = Math.ceil((begin * grid - x.step) / steps2 - 1e-9);
          const found = [];
          for (let n = from; (x.step + n * steps2) / grid < end; n++) {
            const step = x.step + n * steps2;
            if (!isHeard(step / grid)) found.push({ ...x, step, grid });
          }
          return found;
        });
      }
    };
  }

  // src/mixer/live-envelopes.ts
  var num = (v, otherwise = 0) => v == null || isNaN(Number(v)) ? otherwise : Number(v);
  var FLOOR = 1e-3;
  var adsrOf = (v, prefix, defaults, suffix = "") => {
    const [a, d, s, r] = ["attack", "decay", "sustain", "release"].map((c) => v[prefix + c + suffix]);
    if (a == null && d == null && s == null && r == null) return defaults;
    const sustain = s != null ? num(s) : d == null ? 1 : FLOOR;
    return [Math.max(num(a), FLOOR), Math.max(num(d), FLOOR), Math.min(sustain, 1), Math.max(num(r), 0.01)];
  };
  function adsrCurve([attack, decay, sustain, release], min, max, end, exp) {
    if (exp) {
      min ||= FLOOR;
      max ||= FLOOR;
    }
    const held = min + sustain * (max - min);
    const planned = (t) => {
      const v = t < attack ? min + (max - min) * t / attack : max + (held - max) * (t - attack) / (decay || 1);
      return exp ? v || FLOOR : v;
    };
    const points = [[0, min]];
    if (attack <= end) points.push([attack, max]);
    points.push(attack + decay <= end ? [attack + decay, held] : [end, planned(end)]);
    if (end < Infinity) points.push([end, points.at(-1)[1]], [end + release, min]);
    const at = (t) => {
      const i = points.findIndex(([time]) => time > t);
      if (i <= 0) return i ? points.at(-1)[1] : min;
      const [[t0, v0], [t1, v1]] = [points[i - 1], points[i]];
      const x = (t - t0) / (t1 - t0);
      if (!exp) return v0 + (v1 - v0) * x;
      return v0 * v1 > 0 ? v0 * (v1 / v0) ** x : v0;
    };
    return { at, corners: points.map(([time]) => time) };
  }
  var clampHz = (v) => Math.min(2e4, Math.max(0, v));
  var filterCurve = (v, cutoff, prefix, end) => {
    const env = num(v[prefix + "env"], 1);
    const below = Math.abs(env) * num(v.fanchor);
    const low = clampHz(2 ** -below * num(v[cutoff]));
    const high = clampHz(2 ** (Math.abs(env) - below) * num(v[cutoff]));
    const adsr = adsrOf(v, prefix, [5e-3, 0.14, 0, 0.1]);
    return env < 0 ? adsrCurve(adsr, high, low, end, true) : adsrCurve(adsr, low, high, end, true);
  };

  // src/shared/controls.ts
  var isControls = (value) => !!value && typeof value === "object";

  // src/jam/player.ts
  var LONGEST2 = 30;
  var RELEASE = 0.01;
  var SMALL = 1e-6;
  var STOPPED = 0.01;
  var UNIT = 0.3;
  var FILTERS = [
    ["cutoff", "lp"],
    ["hcutoff", "hp"],
    ["bandf", "bp"]
  ];
  function installPlayer(rt, recorder) {
    let count = 0;
    let notes = [];
    let asking = null;
    const held = /* @__PURE__ */ new Map();
    const end = (note, ending) => {
      const now = audioController()?.audioContext.currentTime ?? 0;
      ending(Math.max(now, note.start + 5e-3));
    };
    const whenReleased = (note, ending) => {
      note.endings.push(ending);
      if (note.isReleased) end(note, ending);
    };
    const stop = ({ node, stop: stop2 }, release2) => (at) => {
      if (node instanceof GainNode) {
        if (node.gain.cancelAndHoldAtTime) node.gain.cancelAndHoldAtTime(at);
        else node.gain.cancelScheduledValues(at).setValueAtTime(node.gain.value, at);
        node.gain.setTargetAtTime(0, at, release2 / 5);
      }
      stop2(at + release2 + 0.01);
    };
    const unwatch = [];
    const watch = (v) => {
      const name = [v.bank, v.s ?? "triangle"].filter(Boolean).join("_");
      const undo = watchSound(name, "jam", (value, handle) => {
        const note = isControls(value) && notes.find(({ id }) => id === value.jamid);
        if (note) whenReleased(note, stop(handle, Math.max(RELEASE, Number(value.release) || 0)));
      });
      if (undo) unwatch.push(undo);
    };
    const releaseFilters = (note, v, n) => {
      const ctrl = audioController();
      const added = {};
      for (const [cutoff, prefix] of FILTERS) {
        const stages = ["env", "attack", "decay", "sustain", "release"].map((stage) => v[prefix + stage]);
        if (!ctrl?.buses || v[cutoff] == null || stages.every((stage) => stage == null)) continue;
        const bus = `jam:${prefix}:${note.id}:${n}`;
        const node = new ConstantSourceNode(ctrl.audioContext, { offset: 0 });
        node.start();
        ctrl.buses[bus] = node;
        const drop = () => {
          node.disconnect();
          if (ctrl.buses?.[bus] === node) Reflect.deleteProperty(ctrl.buses, bus);
        };
        node.onended = drop;
        node.stop(note.start + LONGEST2 + 1);
        added["jam_" + prefix] = { control: cutoff, bus, dc: 0, depthabs: UNIT };
        whenReleased(note, (at) => {
          const held2 = at - note.start;
          const release2 = Math.max(0.01, Number(v[prefix + "release"] ?? 0.1));
          const before = filterCurve(v, cutoff, prefix, LONGEST2);
          const now = filterCurve(v, cutoff, prefix, held2);
          const points = Array.from({ length: 33 }, (_, i) => held2 + release2 * i / 32);
          node.offset.setValueCurveAtTime(
            points.map((t) => now.at(t) - before.at(t)),
            at,
            release2
          );
          node.stop(at + Math.max(release2, Number(v.release) || 0) + 0.1);
        });
      }
      const names = Object.keys(added);
      if (!names.length) return v;
      const own = v.bmod;
      return { ...v, bmod: { ...own, ...added, __ids: /* @__PURE__ */ new Set([...own?.__ids ?? [], ...names]) } };
    };
    const press = (key, midi, velocity = 1) => {
      release(key);
      const s = stoppedOrNot();
      const pattern2 = playing();
      if (!s || !pattern2) return;
      const cycle = s.started ? soonest(s) : STOPPED;
      const at = Math.ceil(cycle / SMALL + 0.5) * SMALL;
      const note = {
        id: ++count,
        at,
        start: s.started ? heardAt(s, at) : s.getTime() + SOON,
        cycles: LONGEST2 * s.cps,
        value: { note: nameOf(midi), ...velocity === 1 ? {} : { velocity }, jamid: count },
        isReleased: false,
        endings: []
      };
      notes = [...notes.slice(-32), note];
      held.set(key, note);
      asking = note;
      try {
        const haps = pattern2.queryArc(cycle, cycle + 1e-4, { _cps: s.cps, ...s.started ? { cyclist: "cyclist" } : {} }).filter((hap) => hap.hasOnset() && isControls(hap.value) && hap.value.jamid === note.id).filter((hap) => Math.abs(hap.whole.begin.valueOf() - at) < 1e-4);
        note.start = Math.max(note.start, s.getTime() + SOON);
        haps.forEach((hap, n) => {
          watch(hap.value);
          const whole = hap.withValue((v) => releaseFilters(note, v, n));
          globalThis.getScheduleFunc?.()?.(whole, note.start, s.cps);
        });
      } finally {
        asking = null;
      }
    };
    const release = (key) => {
      const note = held.get(key);
      if (!note) return;
      held.delete(key);
      note.isReleased = true;
      note.endings.forEach((ending) => end(note, ending));
    };
    const event = (value, begin, length, per) => reify(value).queryArc(0, 1).map((hap) => {
      const moved = hap.withSpan(
        (whole) => whole.withTime((time) => (time === whole.begin ? time.add(begin) : time.add(begin + length - 1)).div(per))
      );
      return Object.assign(moved, { part: moved.whole });
    });
    const pattern = () => new Pattern((state) => {
      const { span, controls } = state;
      if (controls?.ahead) return reify({ note: "c4" }).query(state);
      const [begin, end2] = [span.begin.valueOf(), span.end.valueOf()];
      const isInside = ({ at }) => at >= begin && at < end2;
      const mine = asking ? [asking] : controls?._cps !== void 0 && !controls.cyclist ? notes : [];
      return [
        ...mine.filter(isInside).flatMap(({ at, cycles, value }) => event(value, at, cycles, 1)),
        ...(asking ? [] : recorder.repeated(begin, end2)).flatMap(
          ({ step, length, grid, note, velocity }) => event({ note, ...velocity === 1 ? {} : { velocity } }, step, length, grid)
        )
      ];
    });
    globalThis.jam = () => {
      recorder.forget();
      return pattern();
    };
    rt.onCleanup(() => {
      ;
      [...held.keys()].forEach(release);
      unwatch.forEach((undo) => undo());
      Reflect.deleteProperty(globalThis, "jam");
    });
    return { press, release };
  }

  // src/jam/index.ts
  function installJam(rt) {
    const recorder = createNoteRecorder();
    installComputerKeyboard(rt, installPlayer(rt, recorder), recorder);
  }

  // src/patterns/reference.ts
  var PATTERN_DOCS = {
    strum: {
      text: "Plays the notes of a chord one after the other, as a hand does on a guitar or a harp.",
      args: { seconds: ["between the first note and the last. Below 0, it starts with the last one."] },
      example: 'note("<[a2,e3,a3,c4,e4] [f2,c3,f3,a3,c4,f4]>").struct("x ~ x x").strum("[.06 -.06]*2").s("string").clip(1)'
    },
    mutate: {
      text: "Repeats the first cycle of a pattern, and replaces some of its steps by those of later cycles.",
      args: { amount: ["how far the loop has changed: 0 is the first one, and at 1 every step has been replaced once"] },
      example: 'n(irand(8).segment(8)).mutate(time.slow(8)).scale("C:minor").s("triangle")'
    },
    branch: {
      text: "Plays a cycle of a melody, and then variations of it, each made from the one before. It comes before `scale`.",
      args: {
        count: ["how many variations, up to 16"],
        path: ["which changes they go through: with 3 variations, from 0 to 7", 0]
      },
      example: 'n("0 2 4 1 5 3 2 7").branch(3, "<0 5 6>/4").scale("C:minor").s("triangle")'
    },
    lengths: {
      text: "Gives each note a length of its own, and the next one starts when it ends.",
      args: { cycles: ["how long the notes are, in cycles, one after the other"] },
      example: 'n("0 4 2 7 5").lengths("<.25 .5 .125 .75>").scale("C:minor").s("triangle")'
    },
    open: {
      text: "Sets how many notes of its scale a melody has. The most important ones come first: the root, the fifth, the third and the seventh. It comes right after `scale`.",
      args: { count: ["from 1, only the root, to 7, the whole scale"] },
      example: 'n("0 2 4 5 7 5 4 2").scale("C:minor").open("<1 3 5 7>").s("triangle")'
    },
    tie: {
      text: "Joins equal notes that follow each other into one long note, up to 4 cycles.",
      example: 'chord("<C Am F Fm>").voicing().tie().s("sawtooth").lpf(800).attack(.1).release(.3)'
    },
    trail: {
      text: "Plays each note together with those that came just before it, so that a melody makes its own chords.",
      args: {
        count: ["how many notes, with the newest, up to 8"],
        change: ["a function of the pattern and its number, where 0 is the newest (optional)", void 0, "function"]
      },
      example: 'n(irand(10).segment(4)).scale("D:dorian").trail(3).s("sawtooth").lpf(700).attack(.2).release(.5)'
    },
    lorenz: {
      text: "Signals from 0 to 1, between an LFO and randomness. They circle on one side for a while, and flip to the other when you don't expect it. The three belong together.",
      syntax: "lorenz.x\nlorenz.y\nlorenz.z",
      example: 'note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).pan(lorenz.y.slow(2))'
    },
    rossler: {
      text: "Signals from 0 to 1, between an LFO and randomness. They go around evenly, but for `rossler.z`, which stays close to 0 until it suddenly jumps up. The three belong together.",
      syntax: "rossler.x\nrossler.y\nrossler.z",
      example: 'note("c3 eb3 g3 bb3").fast(4).s("triangle").gain(rossler.z.slow(2).range(.4, 1))'
    },
    trigBy: {
      text: "Plays the next note of a pattern each time that another track makes a hit, or that you do on the microphone with `'liveinput'`. For a track, it needs the mixer.",
      args: {
        track: ["the name of the track", void 0, "string"],
        grid: ["in cycles, for the note to wait for the next place on it, such as 1/8. At 0, it plays at once.", 0],
        threshold: ["how loud a hit has to be, in dB", -40]
      },
      example: `drums: s("white*8").decay(.05).sustain(0).gain("1 0 0 .8 0 0 1 0")
keys: n("0 2 4 7 5 4").scale("C:minor").trigBy('drums').s("triangle").decay(.3).sustain(0)`
    },
    levelOf: {
      text: "Follows how loud another track is, or your voice with `'liveinput'`, to move any control. For a track, it needs the mixer.",
      args: {
        track: ["the name of the track, or its number", void 0, "string | number"],
        min: ["the value at -50 dB", 0, "number"],
        max: ["the value at -10 dB", 1, "number"],
        curve: ["'lin' or 'log'", "'lin'", "string"]
      },
      example: `drums: s("white*8").decay(.05).sustain(0).gain("1 .3 .6 .3")
pad: note("<c3 ab2>").s("sawtooth").lpf(levelOf('drums', 200, 4000, 'log'))`
    },
    jam: {
      text: "The notes that you play yourself on the letters of your keyboard, as on a piano, for as long as you hold them. It needs the mixer: Alt+J turns that on and off. R records, and writes the notes into the code.",
      example: 'lead: jam().s("sawtooth").lpf(1200).release(.2)'
    },
    pitchOf: {
      text: "The note that you sing into the live input, or without a scale the exact pitch.",
      args: {
        sound: ["only 'liveinput'", void 0, "string"],
        scale: ['such as "C:minor" (optional)', void 0, "string | Pattern"]
      },
      example: `s("supersaw*8").note(pitchOf('liveinput', "C:minor"))`
    }
  };

  // src/patterns/branch.ts
  var MOST = 16;
  var modulo = (x, by) => (x % by + by) % by;
  var stepOf = (value) => {
    if (typeof value === "number") return value;
    const { n, s } = value ?? {};
    return typeof n === "number" && s === void 0 ? n : void 0;
  };
  var move = (melody, to) => melody.withValue((value) => {
    const step = stepOf(value);
    if (step === void 0) return value;
    return typeof value === "number" ? to(step) : { ...value, n: to(step) };
  });
  var higher = (melody) => move(melody, (step) => step + 2);
  var fromMiddle = (melody, notes) => {
    const starts = notes.map(({ whole }) => whole.begin).sort((a, b) => a.valueOf() - b.valueOf());
    const times = starts.filter((time, i) => i === 0 || time.valueOf() > starts[i - 1].valueOf());
    const middle = times[Math.floor(times.length / 2)];
    return middle ? melody.early(middle) : melody;
  };
  var backwards = (melody) => melody.rev();
  var upsideDown = (melody, notes) => {
    const steps = notes.map(({ value }) => stepOf(value)).filter((step) => step !== void 0);
    const both = Math.min(...steps) + Math.max(...steps);
    return move(melody, (step) => both - step);
  };
  var CHANGES = [
    [higher, fromMiddle],
    [backwards, upsideDown]
  ];
  function installBranch(rt) {
    Pattern.prototype.branch = function(count, path = 0) {
      const [counts, paths] = [reify(count), reify(path)];
      const numberAt = (pat, cycle, controls) => Math.round(Number(pat.queryArc(cycle, cycle, controls)[0]?.value) || 0);
      const repeat = (cycle) => new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const by = Math.floor(span.begin.valueOf()) - cycle;
          return this.query(state.setSpan(span.withTime((t) => t.sub(by)))).map(
            (hap) => hap.withSpan((s) => s.withTime((t) => t.add(by)))
          );
        })
      );
      return new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const { controls } = state;
          const start = span.begin.sam();
          const cycle = start.valueOf();
          const branches = Math.min(MOST, Math.max(0, numberAt(counts, start, controls)));
          const place = modulo(cycle, branches + 1);
          const round = (cycle - place) / (branches + 1);
          let choices = modulo(numberAt(paths, start.sub(place), controls), 2 ** branches);
          let melody = repeat(round);
          for (let i = 0; i < place; i++) {
            const notes = melody.queryArc(0, 1, controls).filter((hap) => hap.whole && hap.hasOnset());
            melody = CHANGES[i % CHANGES.length][choices % 2](melody, notes);
            choices = Math.floor(choices / 2);
          }
          return melody.query(state.setSpan(span));
        })
      );
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "branch"));
  }

  // src/patterns/chaos.ts
  var LORENZ = {
    flow: ([x, y, z]) => [10 * (y - x), x * (28 - z) - y, x * y - 8 / 3 * z],
    start: [1, 1, 20],
    period: 0.75
  };
  var ROSSLER = {
    flow: ([x, y, z]) => [-y - z, x + 0.2 * y, 0.2 + z * (x - 5.7)],
    start: [1, 1, 0],
    period: 5.86
  };
  var STEPS = 64;
  var SETTLE = 20;
  var [SHORTEST, LONGEST3] = [500, 600];
  function pathOf({ flow, start, period }) {
    const d = period / STEPS;
    const along = (p2, v, by) => p2.map((x, i) => x + v[i] * by);
    const next = (p2) => {
      const a = flow(p2);
      const b = flow(along(p2, a, d / 2));
      const c = flow(along(p2, b, d / 2));
      const e = flow(along(p2, c, d));
      return p2.map((x, i) => x + (a[i] + 2 * b[i] + 2 * c[i] + e[i]) * d / 6);
    };
    let p = start;
    for (let i = 0; i < SETTLE * STEPS; i++) p = next(p);
    const path = [p];
    while (path.length <= LONGEST3 * STEPS) path.push(p = next(p));
    const ranges = [0, 1, 2].map((i) => {
      const values = path.map((p2) => p2[i]);
      const min = values.reduce((a, b) => Math.min(a, b));
      return { min, size: values.reduce((a, b) => Math.max(a, b)) - min };
    });
    const scaled = path.map((p2) => p2.map((x, i) => (x - ranges[i].min) / ranges[i].size));
    const far = (p2) => Math.hypot(...p2.map((x, i) => x - scaled[0][i]));
    let last = SHORTEST * STEPS;
    for (let i = last; i < scaled.length; i++) if (far(scaled[i]) < far(scaled[last])) last = i;
    return scaled.slice(0, last);
  }
  function signalsOf(attractor) {
    let path;
    const output = (i) => signal((time) => {
      path ??= pathOf(attractor);
      const at = time.valueOf() * STEPS;
      const before = Math.floor(at);
      const point = (n) => path[(n % path.length + path.length) % path.length][i];
      return point(before) + (at - before) * (point(before + 1) - point(before));
    });
    return { x: output(0), y: output(1), z: output(2) };
  }
  function installChaos(rt) {
    globalThis.lorenz = signalsOf(LORENZ);
    globalThis.rossler = signalsOf(ROSSLER);
    rt.onCleanup(() => ["lorenz", "rossler"].forEach((name) => Reflect.deleteProperty(globalThis, name)));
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

  // src/patterns/ears.ts
  var THRESHOLD = -40;
  var FALL = 0.04;
  var PATIENCE = 2e3;
  function createHits(rate) {
    const RISE = 3;
    const APART = 0.05 * rate;
    const [up, down, along, back] = [1e-3, 0.02, 0.06, 0.015].map((seconds) => 1 - Math.exp(-1 / rate / seconds));
    let [now, before, since] = [-1, 0, Infinity];
    let isOver = true;
    return function hear(input, threshold) {
      const least = 10 ** (threshold / 10);
      let isHit = false;
      if (now < 0) now = before = input.reduce((sum, x) => sum + x * x, 0) / input.length;
      for (const x of input) {
        const energy = x * x;
        now += (energy - now) * (energy > now ? up : down);
        before += (now - before) * (now > before ? along : back);
        since++;
        const isRise = now > least && now > RISE * before;
        if (isRise && isOver && since > APART) {
          isHit = true;
          since = 0;
        }
        isOver = !isRise && (isOver || now < 1.5 * before);
      }
      return isHit;
    };
  }
  function createEar(meter, hits, rate, fall) {
    const hear = meter(rate, fall);
    const isHit = hits(rate);
    let blocks = 0;
    let last = 0;
    return function listen([input], _output, { threshold }, frame) {
      const level = input ? hear(input) : 0;
      if (input && isHit(input, threshold)) this.port.postMessage({ hit: frame / rate });
      if (blocks++ % 4 || level === last) return;
      this.port.postMessage(last = level);
    };
  }
  var ear = defineWorklet(
    "ear",
    { threshold: [THRESHOLD, -100, 0] },
    { createMeter, createHits, createEar },
    `createEar(createMeter, createHits, sampleRate, ${FALL})`
  );
  function createEars(rt) {
    const followed = globalThis.__ears ??= /* @__PURE__ */ new Map();
    const isReady = preload(rt, "patterns", [ear]);
    const hitFns = [];
    const add = (output) => {
      const { context } = output;
      const node = ear.create(context, { channelCount: 1, channelCountMode: "explicit" });
      const awake = new ConstantSourceNode(context, { offset: 0 });
      awake.connect(node);
      awake.start();
      output.connect(node);
      return { node, awake, level: 0 };
    };
    const hear = (key, one) => {
      one.node.port.onmessage = ({ data }) => {
        if (typeof data === "number") one.level = data;
        else hitFns.forEach((fn) => fn(key, data.hit));
      };
    };
    const remove = (output, { node, awake }) => {
      node.port.close();
      awake.stop();
      awake.disconnect();
      try {
        output.disconnect(node);
      } catch (_) {
      }
    };
    const forget = (key) => {
      followed.get(key)?.ears.forEach((one, output) => remove(output, one));
      followed.delete(key);
    };
    followed.forEach(({ ears }, key) => ears.forEach((one) => hear(key, one)));
    const other = (name) => extensions().find((x) => x.source?.(name) !== void 0)?.source(name);
    const warn = (one) => {
      const { name } = one;
      if (one.warned || performance.now() < one.since + PATIENCE) return;
      const { mixer } = globalThis;
      if (mixer?.tracks.includes(name) || other(name) !== void 0) return;
      one.warned = true;
      console.warn(
        mixer ? `${one.by}: there is no track called ${name}` : `${one.by}: tracks have no names without the mixer`
      );
    };
    let wanted = /* @__PURE__ */ new Set();
    let playing2 = playing();
    rt.every(50, () => {
      if (playing2 !== (playing2 = playing())) {
        ;
        [...followed.keys()].filter((key) => !wanted.has(key)).forEach(forget);
        wanted = /* @__PURE__ */ new Set();
      }
      followed.forEach((one, key) => {
        const { name } = one;
        warn(one);
        const orbits = extensions().find((x) => x.orbitsOf)?.orbitsOf(name).orbits ?? [];
        const nodes = audioController()?.nodes ?? {};
        const outputs = new Set([other(name) ?? [], orbits.flatMap((orbit) => nodes[orbit]?.output ?? [])].flat());
        one.ears.forEach((ear2, output) => {
          if (outputs.has(output)) return;
          remove(output, ear2);
          one.ears.delete(output);
        });
        outputs.forEach((output) => {
          if (one.ears.has(output) || !isReady(output.context)) return;
          const made = add(output);
          hear(key, made);
          one.ears.set(output, made);
        });
        const threshold = one.threshold?.();
        if (threshold !== void 0) one.ears.forEach(({ node }) => node.parameters.get("threshold").value = threshold);
      });
    });
    rt.onCleanup(() => {
      if (rt.reinstalling) return;
      [...followed.keys()].forEach(forget);
      Reflect.deleteProperty(globalThis, "__ears");
    });
    return {
      follow(name, by, key = name, threshold) {
        wanted.add(key);
        if (!followed.has(key)) followed.set(key, { name, by, threshold, since: performance.now(), ears: /* @__PURE__ */ new Map() });
      },
      level: (name) => Math.max(0, ...[...followed.get(name)?.ears.values() ?? []].map(({ level }) => level)),
      onHit: (fn) => void hitFns.push(fn)
      // `time` is that of the audio
    };
  }

  // src/patterns/steps.ts
  var LOOK_AHEAD = 32;
  var SMALL2 = 1e-6;
  var startOf = (hap) => hap.whole.begin.valueOf();
  function cyclesOf(pattern, controls) {
    const cycles = /* @__PURE__ */ new Map();
    const read = (cycle) => {
      const haps = pattern.queryArc(cycle, cycle + 1, controls);
      const steps = [];
      const starts = haps.flatMap((hap) => hap.whole && hap.hasOnset() ? [{ at: startOf(hap), hap }] : []);
      for (const { at, hap } of starts.sort((a, b) => a.at - b.at)) {
        const step = steps.at(-1);
        if (step && at < step.at + SMALL2) step.notes.push(hap);
        else steps.push({ at, notes: [hap] });
      }
      return { hasSignal: haps.some((hap) => !hap.whole), steps };
    };
    return (cycle) => {
      const known = cycles.get(cycle) ?? read(cycle);
      cycles.set(cycle, known);
      return known;
    };
  }
  function stepAfter(cycles, last) {
    const from = Math.max(0, Math.floor(last));
    for (let cycle = from; cycle < from + LOOK_AHEAD; cycle++) {
      const step = cycles(cycle).steps.find(({ at }) => at > last + SMALL2);
      if (step) return step;
    }
  }

  // src/patterns/lengths.ts
  var SHORTEST2 = 1 / 64;
  var KEEPS = 64;
  function stepsOf(pattern, controls) {
    const cycles = cyclesOf(pattern, controls);
    let isSignal = false;
    return (last, time) => {
      const now = isSignal || cycles(Math.floor(time.valueOf())).hasSignal ? pattern.queryArc(time, time, controls) : [];
      isSignal = now.some((hap) => !hap.whole);
      return isSignal ? { at: last, notes: now } : stepAfter(cycles, last);
    };
  }
  function installLengths(rt) {
    Pattern.prototype.lengths = function(cycles) {
      const lengths = reify(cycles);
      const start = () => ({ steps: [], since: 0, note: -Infinity, length: -Infinity });
      let played = start();
      return new Pattern(({ span, controls }) => {
        const [from, to] = [span.begin.valueOf(), span.end.valueOf()];
        const line = from < played.since ? start() : { ...played, steps: [...played.steps] };
        const { steps } = line;
        const [nextNote, nextLength] = [stepsOf(this, controls), stepsOf(lengths, controls)];
        const zero = span.begin.sub(span.begin);
        const isFirst = !steps.length;
        let begin = steps.at(-1)?.end ?? zero;
        while (begin.valueOf() <= to) {
          if (isFirst && steps.length && begin.valueOf() <= from - KEEPS) {
            const step2 = steps.at(-1);
            played = { ...line, steps: [step2], since: step2.begin.valueOf() };
          }
          const step = nextNote(line.note, begin);
          const length = nextLength(line.length, begin);
          if (!step || !length) break;
          const end = zero.add(begin.valueOf() + Math.max(SHORTEST2, Number(length.notes[0].value) || 0));
          steps.push({ begin, end, notes: step.notes });
          Object.assign(line, { note: step.at, length: length.at });
          begin = end;
        }
        if (controls?.cyclist) {
          const first = steps.findIndex(({ end }) => end.valueOf() > to - KEEPS);
          if (first > 0) line.since = steps.splice(0, first).at(-1).end.valueOf();
          played = line;
        }
        return steps.filter(({ begin: begin2, end }) => end.valueOf() > from && (begin2.valueOf() < to || begin2.valueOf() === from)).flatMap(({ begin: begin2, end, notes }) => {
          const between = (first, last) => {
            const times = [first, last];
            return span.withTime(() => times.shift());
          };
          const whole = between(begin2, end);
          const part = between(begin2.valueOf() > from ? begin2 : span.begin, end.valueOf() < to ? end : span.end);
          return notes.map(
            (hap) => Object.assign(
              hap.withValue((value) => value),
              { whole, part }
            )
          );
        });
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "lengths"));
  }

  // src/shared/follow.ts
  var wordOf = (word) => typeof word === "string" ? word : String(word.queryArc(0, 0)[0]?.value ?? "");
  var following = (pat, key, read) => extensions().find((x) => x.follow)?.follow(pat, "heard:" + key, read) ?? pat;

  // src/shared/range.ts
  var valIn = ({ min, max, curve }, p) => curve === "log" ? min * Math.pow(max / min, p) : min + p * (max - min);
  function curveFor(who, word, min, max) {
    const curve = wordOf(word);
    if (curve === "log" && min > 0 && max > 0) return "log";
    const why = curve === "log" ? "log curve needs min > 0 and max > 0" : `unknown curve "${curve}"`;
    if (curve !== "lin") console.warn(`${who}: ${why}, using linear`);
    return "lin";
  }

  // src/patterns/level-of.ts
  function installLevelOf(rt, ears) {
    const other = (name) => extensions().find((x) => x.level)?.level(name);
    globalThis.levelOf = (track, min = 0, max = 1, shape = "lin") => {
      const name = wordOf(track);
      if (other(name) === void 0) ears.follow(name, "levelOf");
      const curve = curveFor("levelOf", shape, min, max);
      const read = () => valIn({ min, max, curve }, other(name) ?? ears.level(name));
      return following(signal(read), ["level", name, min, max, curve].join(":"), read);
    };
    rt.onCleanup(() => {
      if (!rt.reinstalling) Reflect.deleteProperty(globalThis, "levelOf");
    });
  }

  // src/patterns/mutate.ts
  var number = (value) => Number(value) || 0;
  var LOOKS = 16;
  var pointOf = (step, round) => {
    let h = Math.imul(Math.round(step * 1e4) + 1, 2654435761) ^ Math.imul(round + 1, 2246822507);
    h = Math.imul(h ^ h >>> 15, 739982445);
    h = Math.imul(h ^ h >>> 12, 695872825);
    return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
  };
  var sourceOf = (step, amount) => {
    const round = Math.floor(amount);
    return round + (amount - round > pointOf(step, round) ? 1 : 0);
  };
  function installMutate(rt) {
    Pattern.prototype.mutate = function(amount) {
      const amounts = reify(amount);
      return new Pattern(
        (state) => state.span.spanCycles.flatMap((span) => {
          const { begin, end } = span;
          const cycle = Math.floor(begin.valueOf());
          const amountAt = (time) => Math.max(0, number(amounts.queryArc(time, time, state.controls)[0]?.value));
          const sources = /* @__PURE__ */ new Set();
          const look = (time) => {
            const round = Math.floor(amountAt(time));
            sources.add(round).add(round + 1);
          };
          for (let time = begin; time.valueOf() < end.valueOf(); time = time.add(1 / LOOKS)) look(time);
          look(end);
          return [...sources].flatMap((source) => {
            const by = cycle - source;
            return this.query(state.setSpan(span.withTime((t) => t.sub(by)))).map((hap) => hap.withSpan((s) => s.withTime((t) => t.add(by)))).filter((hap) => {
              const onset = (hap.whole ?? hap.part).begin;
              const from = Math.floor(onset.valueOf());
              return sourceOf(onset.valueOf() - from, amountAt(onset)) === from - by;
            });
          });
        })
      );
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "mutate"));
  }

  // src/patterns/open.ts
  var LETTERS = "CDEFGAB";
  var ORDER = [1, 5, 3, 7, 2, 4, 6];
  var PERFECT = { 4: 5, 5: 7 };
  var parse = (name) => {
    const [, pitch, octave] = /^(.+?)(-?\d+)$/.exec(name);
    return { pitch, octave: +octave, midi: noteToMidi(name) };
  };
  function byImportance(names) {
    const notes = names.map(parse);
    const degreeOf = ({ pitch }) => (LETTERS.indexOf(pitch[0]) - LETTERS.indexOf(notes[0].pitch[0]) + 7) % 7 + 1;
    const ranks = /* @__PURE__ */ new Map();
    for (const degree of ORDER) {
      const same = notes.filter((note) => degreeOf(note) === degree);
      const main = same.find((note) => note.midi - notes[0].midi === PERFECT[degree]) ?? same[0];
      for (const note of same) ranks.set(note, ORDER.indexOf(degree) + (note === main ? 0 : ORDER.length));
    }
    return notes.sort((a, b) => ranks.get(a) - ranks.get(b));
  }
  function nearest(midi, notes) {
    let best = { name: "", distance: Infinity, midi: 0 };
    for (const note of notes) {
      const below = Math.floor((midi - note.midi) / 12);
      for (const by of [below, below + 1]) {
        const at = note.midi + 12 * by;
        const distance = Math.abs(at - midi);
        if (distance < best.distance || distance === best.distance && at > best.midi)
          best = { name: note.pitch + (note.octave + by), distance, midi: at };
      }
    }
    return best.name;
  }
  var MOST2 = 24;
  var nameOf2 = (value) => value?.note ?? value;
  function installOpen(rt) {
    const scales = /* @__PURE__ */ new Map();
    const notesOf = (scale) => {
      if (!scales.has(scale)) {
        const step = (i) => reify(i).scale(scale.replaceAll(" ", ":")).queryArc(0, 1)[0]?.value;
        const names = [step(0)];
        const isInOctave = (name) => noteToMidi(name) < noteToMidi(names[0]) + 12;
        for (let i = 1; i < MOST2 && isInOctave(step(i)); i++) names.push(step(i));
        scales.set(scale, byImportance(names));
      }
      return scales.get(scale);
    };
    Pattern.prototype.open = function(count) {
      const counts = reify(count);
      return new Pattern(
        (state) => this.query(state).map((hap) => {
          const scale = hap.context?.scale;
          if (typeof scale !== "string") throw new Error('open needs a scale before it, as in .scale("C:minor").open(3)');
          const onset = (hap.whole ?? hap.part).begin;
          const value = counts.queryArc(onset, onset, state.controls)[0]?.value;
          const amount = Math.max(1, Number(value));
          const notes = notesOf(scale);
          const name = nameOf2(hap.value);
          const midi = typeof name === "number" ? name : noteToMidi(name);
          if (!(amount < notes.length) || !Number.isFinite(midi)) return hap;
          const whole = Math.floor(amount);
          const step = onset.valueOf() - Math.floor(onset.valueOf());
          const size = whole + (amount - whole > pointOf(step, whole) ? 1 : 0);
          const note = nearest(midi, notes.slice(0, size));
          return hap.withValue((v) => typeof v === "object" ? { ...v, note } : note);
        })
      );
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "open"));
  }

  // src/patterns/pitch-of.ts
  function installPitchOf(rt) {
    globalThis.pitchOf = (sound, scale) => {
      if (wordOf(sound) !== "liveinput")
        throw new Error(`pitchOf only follows 'liveinput', as the code knows the notes of a track`);
      const pitch = extensions().find((x) => x.pitch)?.pitch;
      if (!pitch) throw new Error("pitchOf needs live-input.js");
      return pitch(scale);
    };
    rt.onCleanup(() => {
      if (!rt.reinstalling) Reflect.deleteProperty(globalThis, "pitchOf");
    });
  }

  // src/patterns/random-lfo.ts
  var SHAPES = ["steps", "drift"];
  var CONTROLS = ["lpshape", "hpshape", "bpshape", "tremoloshape", "tremshape", "warpshape", "wtshape"];
  function createRandomLfo(rate, shape) {
    const SOON2 = 5e-3;
    const SMOOTH = 1 - Math.exp(-1 / (1e-3 * rate));
    let phase;
    let value;
    const valueOf = (step) => {
      let h = Math.imul(step + 1, 2654435761);
      h = Math.imul(h ^ h >>> 15, 739982445);
      h = Math.imul(h ^ h >>> 12, 695872825);
      return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
    };
    const glide = (phase2) => {
      const step = Math.floor(phase2);
      const x = phase2 - step;
      return valueOf(step) + (valueOf(step + 1) - valueOf(step)) * x * x * (3 - 2 * x);
    };
    const at = (values, i) => values[values.length > 1 ? i : 0];
    return (_, output, p, frame) => {
      const now = frame / rate;
      if (now >= p.end) return false;
      if (now <= p.begin) return;
      phase ??= p.time * at(p.frequency, 0) + p.phaseoffset + SOON2;
      for (let i = 0; i < output[0].length; i++) {
        if (shape === "drift") value = glide(phase);
        else {
          const step = valueOf(Math.floor(phase));
          value = value === void 0 ? step : value + (step - value) * SMOOTH;
        }
        const y = ((value + at(p.dcoffset, i)) * at(p.depth, i)) ** p.curve;
        for (const channel of output) channel[i] = Math.min(p.max, Math.max(p.min, y));
        phase += at(p.frequency, i) / rate;
      }
    };
  }
  var LATER = 1e9;
  var randomLfo = defineWorklet(
    "random-lfo",
    {
      begin: [LATER, -LATER, LATER],
      end: [LATER, -LATER, LATER],
      time: [0, -LATER, LATER],
      phaseoffset: [0, -LATER, LATER],
      curve: [1, -LATER, LATER],
      min: [-LATER, -LATER, LATER],
      max: [LATER, -LATER, LATER],
      frequency: [1, -LATER, LATER, "each"],
      depth: [1, -LATER, LATER, "each"],
      dcoffset: [0, -LATER, LATER, "each"],
      // Strudel sets these on every LFO
      shape: [0, -LATER, LATER],
      skew: [0, -LATER, LATER]
    },
    { createRandomLfo },
    `createRandomLfo(sampleRate, options.shape)`
  );
  function installRandomLfo(rt) {
    const isReady = preload(rt, "patterns", [randomLfo]);
    const make = (shape) => ({
      toString() {
        const context = audioController()?.audioContext;
        if (context && isReady(context)) {
          const Original = globalThis.AudioWorkletNode;
          const Once = new Proxy(Original, {
            construct(_, args) {
              restore();
              return args[1] === "lfo-processor" ? randomLfo.create(args[0], { ...args[2], processorOptions: { shape } }) : new Original(...args);
            }
          });
          const restore = () => {
            if (globalThis.AudioWorkletNode === Once) globalThis.AudioWorkletNode = Original;
          };
          globalThis.AudioWorkletNode = Once;
          queueMicrotask(restore);
        }
        return "square";
      }
    });
    const shapes = new Map(SHAPES.map((name) => [name, make(name)]));
    const withShapes = (value) => reify(value).withValue((name) => shapes.get(name) ?? name);
    const controls = Pattern.prototype;
    for (const name of CONTROLS) {
      const original = controls[name];
      if (!original) continue;
      const control = function(value) {
        return original.call(this, value === void 0 ? value : withShapes(value));
      };
      controls[name] = control;
      rt.onCleanup(() => {
        if (controls[name] === control) controls[name] = original;
      });
    }
    const { modulate } = Pattern.prototype;
    if (!modulate) return;
    const withRandom = function(type, config, id) {
      const entries = Object.entries(config ?? {}).map(
        ([key, value]) => type === "lfo" && ["shape", "sh"].includes(key.toLowerCase()) ? [key, withShapes(value)] : [key, value]
      );
      return modulate.call(this, type, Object.fromEntries(entries), id);
    };
    Pattern.prototype.modulate = withRandom;
    rt.onCleanup(() => {
      if (Pattern.prototype.modulate === withRandom) Pattern.prototype.modulate = modulate;
    });
  }

  // src/patterns/strum.ts
  var number2 = (value) => Number(value) || 0;
  function installStrum(rt) {
    Pattern.prototype.strum = function(seconds) {
      const strokes = reify(seconds);
      return new Pattern((state) => {
        const { begin, end } = state.span;
        const cps = number2(state.controls?._cps) || 1;
        const time = (cycles) => begin.sub(begin).add(Math.round(cycles * 1e6)).div(1e6);
        const later = (value) => Math.min(1, Math.abs(number2(value)) * cps);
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

  // src/patterns/tie.ts
  var PHRASE = 4;
  var SMALL3 = 1e-6;
  var keyOf = (value) => {
    if (typeof value !== "object" || value === null) return String(value);
    const { s, n, note, freq } = value;
    return JSON.stringify([s, n, note, freq]);
  };
  var isSame = (a, b) => Math.abs(a.valueOf() - b.valueOf()) < SMALL3;
  var isBefore = (a, b) => a.valueOf() < b.valueOf() - SMALL3;
  var phraseOf = (time) => Math.floor(time.valueOf() / PHRASE + SMALL3);
  var isTied = (a, b) => a.key === b.key && isSame(a.end, b.begin) && isBefore(a.begin, b.begin) && // one without a length would go on in itself
  phraseOf(a.begin) === phraseOf(b.begin);
  var toNote = (hap) => ({ key: keyOf(hap.value), hap, ...pick(hap.whole) });
  var pick = ({ begin, end }) => ({ begin, end });
  function partOf({ hap, begin, end }, span) {
    const between = (from, to) => {
      const times = [from, to];
      return span.withTime(() => times.shift());
    };
    const part = hap.withValue((value) => value);
    part.whole = between(begin, end);
    part.part = between(
      begin.valueOf() > span.begin.valueOf() ? begin : span.begin,
      end.valueOf() < span.end.valueOf() ? end : span.end
    );
    return part;
  }
  var partsIn = (notes, span) => {
    const [from, to] = [span.begin.valueOf(), span.end.valueOf()];
    return notes.filter(({ begin, end }) => end.valueOf() > from && (begin.valueOf() < to || begin.valueOf() === from)).map((note) => partOf(note, span));
  };
  function installTie(rt) {
    Pattern.prototype.tie = function() {
      let planned = [];
      let [since, until] = [Infinity, -Infinity];
      return new Pattern((state) => {
        const { span, controls } = state;
        const [from, to] = [span.begin.valueOf(), span.end.valueOf()];
        if (from > since - SMALL3 && to < until + SMALL3) return partsIn(planned, span);
        const haps = this.query(state);
        if (haps.some((hap) => !hap.whole)) return haps;
        const cycles = /* @__PURE__ */ new Map();
        const notesIn = (cycle) => {
          if (!cycles.has(cycle)) cycles.set(cycle, this.queryArc(cycle, cycle + 1, controls).map(toNote));
          return cycles.get(cycle);
        };
        const firstOf = (note) => {
          const before = notesIn(Math.floor(note.begin.valueOf() - SMALL3)).find((other) => isTied(other, note));
          return before ? firstOf(before) : note;
        };
        const lastOf = (note) => {
          const after = notesIn(Math.floor(note.end.valueOf() + SMALL3)).find((other) => isTied(note, other));
          return after ? lastOf(after) : note;
        };
        const steps = haps.map(toNote);
        const goesOn = !!controls?.cyclist && Math.abs(from - until) < SMALL3;
        const notes = goesOn ? planned.filter(({ end }) => end.valueOf() > from - PHRASE) : [];
        for (const step of steps) {
          if (goesOn && isBefore(step.begin, span.begin)) continue;
          const first = goesOn ? step : firstOf(step);
          const isThere = notes.some(
            ({ key, begin, end }) => key === first.key && !isBefore(first.begin, begin) && isBefore(first.begin, end)
          );
          if (!isThere) notes.push({ ...first, end: lastOf(first).end });
        }
        if (controls?.cyclist) {
          planned = notes;
          since = goesOn ? Math.max(since, from - PHRASE) : from;
          until = to;
        }
        return partsIn(notes, span);
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "tie"));
  }

  // src/patterns/trail.ts
  var MOST3 = 8;
  var LOOK_BACK = 32;
  var SMALL4 = 1e-6;
  var startOf2 = (hap) => hap.whole.begin.valueOf();
  var lengthOf = ({ whole }) => whole.end.valueOf() - whole.begin.valueOf();
  function installTrail(rt) {
    Pattern.prototype.trail = function(count, change = (pattern) => pattern) {
      const counts = reify(count);
      const countAt = (time, controls) => Math.round(Number(counts.queryArc(time, time, controls)[0]?.value) || 0);
      let known = /* @__PURE__ */ new Map();
      const stepsIn = (cycle, controls) => {
        if (!known.has(cycle)) {
          const steps = [];
          const notes = this.queryArc(cycle, cycle + 1, controls).filter((hap) => hap.whole && hap.hasOnset());
          for (const note of notes.sort((a, b) => startOf2(b) - startOf2(a))) {
            const step = steps.at(-1);
            if (step && startOf2(step[0]) - startOf2(note) < SMALL4) step.push(note);
            else steps.push([note]);
          }
          known.set(cycle, steps);
        }
        return known.get(cycle);
      };
      const notesBefore = (time, steps, controls) => {
        const last = Math.ceil(time - SMALL4) - 1;
        const first = Math.max(last - LOOK_BACK + 1, time < 0 ? -Infinity : 0);
        for (let cycle = last; cycle >= first; cycle--) {
          const before = stepsIn(cycle, controls).filter(([note]) => startOf2(note) < time - SMALL4);
          if (before.length >= steps) return before[steps - 1];
          steps -= before.length;
        }
        return [];
      };
      const delayed = (index) => new Pattern((state) => {
        const haps = this.query(state).filter(
          (hap) => countAt(hap.whole?.begin ?? hap.part.begin, state.controls) > index
        );
        if (index === 0) return haps;
        const steps = /* @__PURE__ */ new Map();
        for (const hap of haps) {
          if (!hap.whole) continue;
          const longest = steps.get(startOf2(hap));
          if (!longest || lengthOf(hap) > lengthOf(longest)) steps.set(startOf2(hap), hap);
        }
        return [...steps].flatMap(
          ([start, { whole, part }]) => notesBefore(start, index, state.controls).map(
            (note) => Object.assign(
              note.withValue((value) => value),
              { whole, part }
            )
          )
        );
      });
      const length = typeof count === "number" ? Math.round(count) : MOST3;
      const voices = Array.from({ length: Math.max(0, length) }, (_, index) => change(delayed(index), index));
      return new Pattern((state) => {
        known = /* @__PURE__ */ new Map();
        return voices.flatMap((voice) => voice.query(state));
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "trail"));
  }

  // src/patterns/trig-by.ts
  var REMEMBERS = 32;
  var SMALL5 = 1e-6;
  function installTrigBy(rt, ears) {
    const trigs = globalThis.__trigs ??= { playing: playing(), active: [], coming: [], count: 0 };
    const settle = () => {
      const playing2 = playing();
      if (playing2 === trigs.playing) return;
      Object.assign(trigs, { playing: playing2, active: trigs.coming, coming: [] });
    };
    Pattern.prototype.trigBy = function(track, grid = 0, threshold = THRESHOLD) {
      settle();
      const [grids, thresholds] = [reify(grid), reify(threshold)];
      const thresholdNow = () => {
        const s = scheduler();
        const now = s ? heardNow(s) : 0;
        const value = Number(thresholds.queryArc(now, now)[0]?.value ?? THRESHOLD);
        return Number.isFinite(value) ? value : THRESHOLD;
      };
      let played = [];
      let last = -Infinity;
      const next = () => stepAfter(cyclesOf(this), last);
      const key = `trig ${trigs.count++}`;
      ears.follow(wordOf(track), "trigBy", key, thresholdNow);
      trigs.coming.push({
        key,
        hit(cycle) {
          if (cycle < (played.at(-1)?.at ?? 0) - 1) [played, last] = [[], -Infinity];
          const size = Number(grids.queryArc(cycle, cycle)[0]?.value) || 0;
          const at = size > 0 ? Math.ceil(cycle / size - SMALL5) * size : Math.ceil(cycle / SMALL5) * SMALL5;
          if (played.some((other) => Math.abs(other.at - at) < SMALL5)) return;
          const step = next();
          if (!step) return;
          last = step.at;
          const trig = {};
          const marked = step.notes.map((hap) => {
            const { begin } = hap.whole;
            const moved = hap.withSpan((span) => span.withTime((time) => time.sub(begin).add(at)));
            return Object.assign(moved, { part: moved.whole, context: { ...hap.context, trig } });
          });
          played = [...played.filter((other) => other.at > at - REMEMBERS), { at, step: marked }];
          return trig;
        }
      });
      return new Pattern(
        ({ span: { begin, end } }) => played.flatMap(
          ({ step }) => step.filter((hap) => startOf(hap) >= begin.valueOf() && startOf(hap) < end.valueOf())
        )
      );
    };
    ears.onHit((key, time) => {
      settle();
      const s = scheduler();
      if (!s || !trigs.playing || s.lastEnd === void 0) return;
      const cycle = soonest(s, time);
      const marks = trigs.active.filter((trig) => trig.key === key).flatMap((trig) => trig.hit(cycle) ?? []);
      if (marks.length) playMissed(s, cycle, (hap) => marks.includes(hap.context?.trig));
    });
    rt.onCleanup(() => {
      Reflect.deleteProperty(Pattern.prototype, "trigBy");
      if (!rt.reinstalling) Reflect.deleteProperty(globalThis, "__trigs");
    });
  }

  // src/patterns/index.ts
  function installPatterns(rt) {
    installStrum(rt);
    installMutate(rt);
    installBranch(rt);
    installLengths(rt);
    installOpen(rt);
    installTie(rt);
    installTrail(rt);
    installChaos(rt);
    installRandomLfo(rt);
    const ears = createEars(rt);
    installLevelOf(rt, ears);
    installTrigBy(rt, ears);
    installPitchOf(rt);
    installJam(rt);
    addToReference(rt, PATTERN_DOCS);
  }

  // src/entries/patterns.ts
  installFeature("patterns", installPatterns);
})();
// mini-on
