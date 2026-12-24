// Theme sync, copies the editor's theme into --mx-* variables on el
export function createThemeSync(el: HTMLElement) {
  const readTheme = () => {
    const root = getComputedStyle(document.documentElement)
    const ed = document.querySelector('.cm-editor')
    const edStyle = ed && getComputedStyle(ed)
    const opaque = (c: string) => c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)'
    const pick = (v: string, fallback: string) => root.getPropertyValue(v).trim() || fallback
    return {
      bg: pick('--background', edStyle && opaque(edStyle.backgroundColor) ? edStyle.backgroundColor : '#222'),
      fg: pick('--foreground', edStyle?.color || '#ddd'),
      dim: pick('--gutterForeground', '#888'),
      accent: pick('--selection', '#555'),
      font: getComputedStyle(document.querySelector('.cm-content') || ed || document.body).fontFamily || 'monospace',
    }
  }
  let last = ''
  return () => {
    const t = readTheme()
    const sig = Object.values(t).join('|')
    if (sig === last) return
    last = sig
    for (const k in t) el.style.setProperty('--mx-' + k, t[k as keyof typeof t])
  }
}
