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

  // src/patterns/strum.ts
  var number = (value) => Number(value) || 0;
  function installStrum(rt) {
    Pattern.prototype.strum = function(seconds) {
      const strokes = reify(seconds);
      return new Pattern((state) => {
        const { begin, end } = state.span;
        const cps = number(state.controls?._cps) || 1;
        const time = (cycles) => begin.sub(begin).add(Math.round(cycles * 1e6)).div(1e6);
        const later = (value) => Math.min(1, Math.abs(number(value)) * cps);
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
            const by = time(later(stroke) * (number(stroke) < 0 ? 1 - place : place));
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
  }

  // src/entries/patterns.ts
  installFeature("patterns", installPatterns);
})();
// mini-on
