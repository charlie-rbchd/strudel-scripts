// Theme overrides: cursor and active line
export function installTheme() {
  const style = document.createElement('style')
  style.id = 'strudel-theme-overrides'
  style.textContent =
    ':root { --cursor: rgba(250, 0, 0, 0.8); }' +
    '.cm-editor:not(.cm-focused) .cm-fat-cursor { outline: solid 1px var(--cursor) !important; }' +
    '.cm-editor .cm-fat-cursor { background: var(--cursor) !important; }' +
    '.code-container .cm-cursor { border-left: 2px solid var(--cursor) !important; }' +
    '.cm-activeLine { background-color: var(--selection, transparent) !important; }'
  document.head.appendChild(style)
  return () => style.remove()
}
