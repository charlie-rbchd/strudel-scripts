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

  // src/patterns/index.ts
  function installPatterns(rt) {
    installStrum(rt);
    installMutate(rt);
  }

  // src/entries/patterns.ts
  installFeature("patterns", installPatterns);
})();
// mini-on
