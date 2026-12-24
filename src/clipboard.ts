import type { FeatureContext } from './feature'

// Vim yanks go to the system clipboard, and back when the window gets focus
export function installClipboard({ listen }: FeatureContext) {
  const vim = window.Vim
  if (!vim || typeof vim.getRegisterController !== 'function') {
    console.warn('vim clipboard: window.Vim not found, nothing installed')
    return
  }

  const unnamed = vim.getRegisterController().unnamedRegister
  const previousSetText = unnamed.setText
  const origSetText = previousSetText.bind(unnamed)

  unnamed.setText = function (text?: string, linewise?: boolean, blockwise?: boolean) {
    origSetText(text, linewise, blockwise)
    if (!text) return
    // write to the system clipboard (linewise yanks get their trailing newline)
    const clipText = linewise && !text.endsWith('\n') ? text + '\n' : text
    navigator.clipboard?.writeText?.(clipText)?.catch(() => {})
  }

  // sync the system clipboard back into Vim only when it changed outside
  const onFocus = async () => {
    try {
      if (!navigator.clipboard?.readText) return
      const clipText = await navigator.clipboard.readText()
      // don't overwrite the register if it already matches what we just yanked
      const current = unnamed.toString()
      const normalizedCurrent = unnamed.linewise && !current.endsWith('\n') ? current + '\n' : current
      if (clipText && clipText !== normalizedCurrent) {
        origSetText(clipText, clipText.endsWith('\n'), false)
      }
    } catch (_) {}
  }
  listen('focus', onFocus)
  return () => {
    unnamed.setText = previousSetText
  }
}
