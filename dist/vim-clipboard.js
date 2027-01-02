// https://github.com/charlie-rbchd/strudel-scripts, AGPL-3.0-or-later
// Generated from src/ by `pnpm build`: edit the sources, not this file.
// mini-off
"use strict";
(() => {
  // src/clipboard.ts
  function installClipboard({ listen, onCleanup }) {
    const controller = window.Vim?.getRegisterController?.();
    if (!controller) {
      console.warn("vim clipboard: window.Vim not found, nothing installed");
      return;
    }
    const unnamed = controller.unnamedRegister;
    const { setText } = unnamed;
    const { pushText } = controller;
    const plus = controller.registers["+"];
    let isNamed = false;
    let yanks = 0;
    let seen;
    controller.pushText = function(name, ...rest) {
      isNamed = !!name && !['"', "+", "0"].includes(name) && !!controller.isValidRegister(name);
      try {
        pushText.call(controller, name, ...rest);
      } finally {
        isNamed = false;
      }
    };
    unnamed.setText = function(text, linewise, blockwise) {
      if (isNamed) return;
      setText.call(unnamed, text, linewise, blockwise);
      if (!text) return;
      yanks++;
      const copied = withNewline(text, linewise);
      navigator.clipboard?.writeText?.(copied)?.then(() => seen = copied).catch(() => {
      });
    };
    controller.registers["+"] = unnamed;
    const withNewline = (text, linewise) => linewise && !text.endsWith("\n") ? text + "\n" : text;
    const read = async () => {
      try {
        const before = yanks;
        const text = await navigator.clipboard?.readText?.();
        if (!text || text === seen || yanks !== before) return;
        seen = text;
        if (text === withNewline(unnamed.toString(), unnamed.linewise)) return;
        const lines = text.replaceAll("\r\n", "\n");
        setText.call(unnamed, lines, lines.endsWith("\n"), false);
      } catch (_) {
      }
    };
    listen("focus", read);
    const clipboard = navigator.clipboard;
    clipboard?.addEventListener?.("clipboardchange", read);
    navigator.permissions?.query({ name: "clipboard-read" }).then((p) => p.state === "granted" ? read() : void 0).catch(() => {
    });
    onCleanup(() => {
      clipboard?.removeEventListener?.("clipboardchange", read);
      unnamed.setText = setText;
      controller.pushText = pushText;
      controller.registers["+"] = plus;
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

  // src/entries/vim-clipboard.ts
  installFeature("vimSystemClipboard", installClipboard);
})();
// mini-on
