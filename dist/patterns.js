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
  var [SHORTEST, LONGEST] = [500, 600];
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
    while (path.length <= LONGEST * STEPS) path.push(p = next(p));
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
  var MOST = 24;
  var nameOf = (value) => value?.note ?? value;
  function installOpen(rt) {
    const scales = /* @__PURE__ */ new Map();
    const notesOf = (scale) => {
      if (!scales.has(scale)) {
        const step = (i) => reify(i).scale(scale.replaceAll(" ", ":")).queryArc(0, 1)[0]?.value;
        const names = [step(0)];
        const isInOctave = (name) => noteToMidi(name) < noteToMidi(names[0]) + 12;
        for (let i = 1; i < MOST && isInOctave(step(i)); i++) names.push(step(i));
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
          const name = nameOf(hap.value);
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
  var SMALL = 1e-6;
  var keyOf = (value) => {
    if (typeof value !== "object" || value === null) return String(value);
    const { s, n, note, freq } = value;
    return JSON.stringify([s, n, note, freq]);
  };
  var isSame = (a, b) => Math.abs(a.valueOf() - b.valueOf()) < SMALL;
  var isBefore = (a, b) => a.valueOf() < b.valueOf() - SMALL;
  var startsPhrase = (time) => Math.abs(time.valueOf() / PHRASE - Math.round(time.valueOf() / PHRASE)) < SMALL;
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
        if (from > since - SMALL && to < until + SMALL) return partsIn(planned, span);
        const haps = this.query(state);
        if (haps.some((hap) => !hap.whole)) return haps;
        const cycles = /* @__PURE__ */ new Map();
        const notesIn = (cycle) => {
          if (!cycles.has(cycle)) cycles.set(cycle, this.queryArc(cycle, cycle + 1, controls).map(toNote));
          return cycles.get(cycle);
        };
        const startOf2 = (note) => {
          let first = note;
          while (!startsPhrase(first.begin)) {
            const before = notesIn(Math.floor(first.begin.valueOf() - SMALL)).find(
              ({ key, end }) => key === note.key && isSame(end, first.begin)
            );
            if (!before) break;
            first = before;
          }
          return first;
        };
        const tied = (first) => {
          let { end } = first;
          while (!startsPhrase(end)) {
            const after = notesIn(Math.floor(end.valueOf() + SMALL)).find(
              ({ key, begin }) => key === first.key && isSame(begin, end)
            );
            if (!after) break;
            end = after.end;
          }
          return { ...first, end };
        };
        const steps = haps.map(toNote);
        const goesOn = !!controls?.cyclist && Math.abs(from - until) < SMALL;
        const notes = goesOn ? planned.filter(({ end }) => end.valueOf() > from - PHRASE) : [];
        for (const step of steps) {
          if (goesOn && isBefore(step.begin, span.begin)) continue;
          const first = goesOn ? step : startOf2(step);
          const isThere = notes.some(
            ({ key, begin, end }) => key === first.key && !isBefore(first.begin, begin) && isBefore(first.begin, end)
          );
          if (!isThere) notes.push(tied(first));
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
  var MOST2 = 8;
  var LOOK_BACK = 32;
  var SMALL2 = 1e-6;
  var startOf = (hap) => hap.whole.begin.valueOf();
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
          for (const note of notes.sort((a, b) => startOf(b) - startOf(a))) {
            const step = steps.at(-1);
            if (step && startOf(step[0]) - startOf(note) < SMALL2) step.push(note);
            else steps.push([note]);
          }
          known.set(cycle, steps);
        }
        return known.get(cycle);
      };
      const notesBefore = (time, steps, controls) => {
        const last = Math.ceil(time - SMALL2) - 1;
        const first = Math.max(last - LOOK_BACK + 1, time < 0 ? -Infinity : 0);
        for (let cycle = last; cycle >= first; cycle--) {
          const before = stepsIn(cycle, controls).filter(([note]) => startOf(note) < time - SMALL2);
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
          const longest = steps.get(startOf(hap));
          if (!longest || lengthOf(hap) > lengthOf(longest)) steps.set(startOf(hap), hap);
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
      const length = typeof count === "number" ? Math.round(count) : MOST2;
      const voices = Array.from({ length: Math.max(0, length) }, (_, index) => change(delayed(index), index));
      return new Pattern((state) => {
        known = /* @__PURE__ */ new Map();
        return voices.flatMap((voice) => voice.query(state));
      });
    };
    rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, "trail"));
  }

  // src/patterns/index.ts
  function installPatterns(rt) {
    installStrum(rt);
    installMutate(rt);
    installOpen(rt);
    installTie(rt);
    installTrail(rt);
    installChaos(rt);
  }

  // src/entries/patterns.ts
  installFeature("patterns", installPatterns);
})();
// mini-on
