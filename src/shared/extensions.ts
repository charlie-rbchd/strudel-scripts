import type { Controls } from './controls'
import type { Hint, Message } from './hint'

// What features add to each other, mostly to the mixer. Each works without the mixer, and the mixer without them. The
// list is on globalThis, since every feature is a file of its own, and is only read when needed, so they can load in any
// order.
//
// This isn't a plugin system: something is only added to it when a second feature needs it.
export interface Extension {
  status?(isSilent: (orbit: number) => boolean): Status[] // texts for the mode line, while there is something to tell
  keys?: Record<string, KeyBinding> // alt+key shortcuts, by the code of the key
  arms?: ArmBinding[] // keys that are held together with alt, and change what the others do
  undo?(): Undo | null // its last change that can be undone
  live?: Record<string, LiveControl> // controls of a pattern that can follow a knob while a note rings
  diag?(): Record<string, unknown> // for mixer.diag()
  // The other way around, from the mixer: makes notes that ring follow a signal, which `read` gives the value of
  follow?(pat: Pattern, key: string, read: () => number): Pattern
  // Also from the mixer: makes the fills work in a pattern that isn't a track. `make` is what calls fill() and the like.
  // `controls` gets the names of those that its fills have, as it plays.
  fills?(make: () => Pattern, controls: Set<string>): Pattern
  // And the same for the tracks on an orbit, so that an effect can be there before a fill brings it in
  inFills?(orbit: number): Set<string>
  level?(name: string): number | undefined // how loud something is that isn't a track, from 0 to 1
  source?(name: string): AudioNode | null | undefined // the sound of it, or null while there is none
  pitch?(scale?: string | Pattern): Pattern // from the live input: the note that is sung
  latency?(v: Controls): number // seconds by which a note sounds later than you play it, as one with the live input does
  orbitsOf?(track: number | string): { name: string; orbits: number[] } // from the mixer, for a track by number or name
  tracksOn?(orbit: number): string[] // from the mixer as well: the names of the tracks that play on an orbit
  sendBack?(v: Controls, control: string): void // from the mixer: turns off the button that a control got its value from
  soloed?(): string[] // also from the mixer: the names of the tracks that are soloed now
  mixLoop?(): AudioWorkletNode | undefined // from master(): the looper on the whole mix
  reelChanged?(name: string): void // from the loops: the loop with that name was saved or cleared
  // The mixer calls this all the time, with what it does to an orbit: for sounds that would go on while it is muted.
  // `at` is the audio time of a change that is still to come.
  muted?(orbit: number, isMuted: boolean, at?: number): void
}

// `faint` comes after the text, for what was true a moment ago, and a click on it calls `stop`
export type Status = string | { text: string; faint?: string; stop?: () => unknown }

// alt+Z runs the latest of these
export interface Undo {
  at: number // when the change was made, by performance.now()
  run: (() => unknown) | null // null while it can't be undone: a scene of another pattern
}

// one shortcut, or a family of them, as shown in the help panel
export interface Binding {
  label: string
  doc: string
  more?: [key: string, doc: string][] // what other keys do together with it
  queued?(): string | null // what it has queued, for the mode line
  message?(): Message | null // what just happened, in place of the hints until another key is pressed
}

// one that does something by itself
export interface KeyBinding extends Binding {
  run(): unknown
  hint?(): Hint | null // for as long as it changes what the keys do, without alt
}

// a key held together with alt, that changes what the other keys do
export interface ArmBinding extends Binding {
  code: string
  stays?(): boolean // whether it stays on after a tap, as it does without this
  hint(): Hint | null
  digit?(n: number, e: KeyboardEvent): unknown
  keys?: Record<string, (e: KeyboardEvent) => void>
  repeats?: string[] // those of its keys that go on while you hold them
  down?(): void
  up?(): void
  reset?(): void
  stray?(): void
  tapShift?(): void // shift on its own, while this is down
}

// A control whose parameters belong to an orbit, not to a note
export interface LiveControl {
  scale: (v: number) => number
  each?: (v: Controls) => boolean // whether the notes of a chord each have their own
  params: (orbit: Strudel.Orbit, id: number) => (AudioParam | undefined)[]
  ready?: (v: Controls) => boolean // whether the note has the parameter
  resets?: (v: Controls) => boolean // whether a note without the control sets it to its default
  jumps?: boolean // whether the value changes at once, not smoothly
  springs?: boolean // whether a button on it goes back by itself, since only getting to 1 does something
}

const all = () => (globalThis.__extensions ??= new Map<string, Extension>())
export const extensions = () => [...all().values()]

// Returns a function that undoes this
export function extend(name: string, extension: Extension) {
  all().set(name, extension)
  return () => {
    if (all().get(name) === extension) all().delete(name)
  }
}
