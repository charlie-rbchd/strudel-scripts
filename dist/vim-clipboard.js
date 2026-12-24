// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  // src/clipboard.ts
  function installClipboard({ listen }) {
    const vim = window.Vim;
    if (!vim || typeof vim.getRegisterController !== "function") {
      console.warn("vim clipboard: window.Vim not found, nothing installed");
      return;
    }
    const unnamed = vim.getRegisterController().unnamedRegister;
    const previousSetText = unnamed.setText;
    const origSetText = previousSetText.bind(unnamed);
    unnamed.setText = function(text, linewise, blockwise) {
      origSetText(text, linewise, blockwise);
      if (!text) return;
      const clipText = linewise && !text.endsWith("\n") ? text + "\n" : text;
      navigator.clipboard?.writeText?.(clipText)?.catch(() => {
      });
    };
    const onFocus = async () => {
      try {
        if (!navigator.clipboard?.readText) return;
        const clipText = await navigator.clipboard.readText();
        const current = unnamed.toString();
        const normalizedCurrent = unnamed.linewise && !current.endsWith("\n") ? current + "\n" : current;
        if (clipText && clipText !== normalizedCurrent) {
          origSetText(clipText, clipText.endsWith("\n"), false);
        }
      } catch (_) {
      }
    };
    listen("focus", onFocus);
    return () => {
      unnamed.setText = previousSetText;
    };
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

  // src/entries/vim-clipboard.ts
  installFeature("vimSystemClipboard", installClipboard);
})();
// mini-on
