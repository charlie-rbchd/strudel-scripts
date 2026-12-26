import type { FeatureContext } from './feature'

// Vim uses the system clipboard for everything that doesn't name a register, as with `set clipboard=unnamedplus`.
//
// Pasting can't wait for the clipboard, or the keys after it would come first. So the unnamed register always has
// a copy of what is in there.
export function installClipboard({ listen, onCleanup }: FeatureContext) {
  const controller = window.Vim?.getRegisterController?.()
  if (!controller) {
    console.warn('vim clipboard: window.Vim not found, nothing installed')
    return
  }

  const unnamed = controller.unnamedRegister
  const { setText } = unnamed
  const { pushText } = controller
  const plus = controller.registers['+']
  let isNamed = false // while Vim fills a register that was asked for by name
  let yanks = 0
  let seen: string | undefined // what the clipboard had when it was last read or written

  // Vim also copies what goes to a named register to the unnamed one. The clipboard isn't meant to get that.
  // Without a name, :y uses register 0.
  controller.pushText = function (name, ...rest) {
    isNamed = !!name && !['"', '+', '0'].includes(name) && !!controller.isValidRegister(name)
    try {
      pushText.call(controller, name, ...rest)
    } finally {
      isNamed = false
    }
  }
  unnamed.setText = function (text, linewise, blockwise) {
    if (isNamed) return
    setText.call(unnamed, text, linewise, blockwise)
    if (!text) return
    yanks++
    const copied = withNewline(text, linewise)
    navigator.clipboard
      ?.writeText?.(copied)
      ?.then(() => (seen = copied))
      .catch(() => {})
  }
  controller.registers['+'] = unnamed // the same thing by another name

  const withNewline = (text: string, linewise?: boolean) => (linewise && !text.endsWith('\n') ? text + '\n' : text)

  const read = async () => {
    try {
      const before = yanks
      const text = await navigator.clipboard?.readText?.()
      // nothing new, also when the browser refused the last yank, or there was another one in the meantime
      if (!text || text === seen || yanks !== before) return
      seen = text
      // the register knows more about its own text, such as whether it is a block
      if (text === withNewline(unnamed.toString(), unnamed.linewise)) return
      const lines = text.replaceAll('\r\n', '\n')
      setText.call(unnamed, lines, lines.endsWith('\n'), false)
    } catch (_) {}
  }
  listen('focus', read)
  // copied without leaving the window. Not every browser tells.
  const clipboard = navigator.clipboard as Clipboard | undefined
  clipboard?.addEventListener?.('clipboardchange', read)
  // and copied before the page was opened, unless the browser would have to ask
  navigator.permissions
    ?.query({ name: 'clipboard-read' as PermissionName })
    .then((p) => (p.state === 'granted' ? read() : undefined))
    .catch(() => {})

  onCleanup(() => {
    clipboard?.removeEventListener?.('clipboardchange', read)
    unnamed.setText = setText
    controller.pushText = pushText
    controller.registers['+'] = plus
  })
}
