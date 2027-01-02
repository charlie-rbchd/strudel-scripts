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

  // src/theme.ts
  function installTheme() {
    const style = document.createElement("style");
    style.id = "strudel-theme-overrides";
    style.textContent = `
    :root { --cursor: rgba(250, 0, 0, 0.8); }
    .cm-editor:not(.cm-focused) .cm-fat-cursor { outline: solid 1px var(--cursor) !important; }
    .cm-editor .cm-fat-cursor { background: var(--cursor) !important; }
    .code-container .cm-cursor { border-left: 2px solid var(--cursor) !important; }
    .cm-activeLine { background-color: var(--selection, transparent) !important; }
  `;
    document.head.appendChild(style);
    return () => style.remove();
  }

  // src/entries/theme.ts
  installFeature("themeOverrides", installTheme);
})();
// mini-on
