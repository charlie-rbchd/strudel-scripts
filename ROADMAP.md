# Roadmap

What may come next for the mixer, in a suggested order. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rule:** what shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.

| #   | Feature                                                   | Size   | Builds on              |
| --- | --------------------------------------------------------- | ------ | ---------------------- |
| 1   | [Scene import and export](#1-scene-import-and-export)     | Small  |                        |
| 2   | [Scene morphing](#2-scene-morphing)                       | Medium | Launch quantization    |
| 3   | [MIDI controllers](#3-midi-controllers)                   | Large  |                        |
| 4   | [Live knob parameters](#4-live-knob-parameters)           | Large  | Makes 2 and 3 smoother |
| 5   | [Realtime pitch correction](#5-realtime-pitch-correction) | Large  | Live input             |

## 1. Scene import and export

Scenes only live in the browser's storage, so clearing it or changing computers loses them.

- Export the scenes of the current pattern, and import them on another computer.
- Validate what is imported, and say so when a scene refers to tracks or knobs the code doesn't have.
- Importing replaces the bank, and can be undone like a scene clear.

**To decide:** a file, the clipboard, or a declaration in the code itself. In the code, scenes would travel with shared links and follow the guiding rule, but storing a scene would mean changing the code.

## 2. Scene morphing

Knobs glide to a scene over a number of cycles instead of jumping, for build-ups without touching a dial.

- Mutes and solos can't glide, so they land at the start or at the end.
- Glides follow each knob's curve, and start on the launch boundary.
- Moving a knob by hand takes it out of the glide. Recalling another scene starts from where the knobs are.
- Each event reads the value for its own time, as launch quantization does, so a glide is exact and not tied to the screen's frame rate.

**To decide:** the shortcut, and whether the length is a setting or part of the scene.

**Limit:** until live knob parameters exist, a held note keeps the value it started with, so long notes don't glide.

## 3. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the overlay. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 4. Live knob parameters

A knob is read when a note is scheduled, so a held note keeps the value it started with. With this, turning a filter knob is heard on a pad that is already ringing.

- For parameters the audio engine can change during a note, such as filter cutoff, resonance, gain and pan. Others, such as the note or the sample, keep changing at the next event.
- Knobs keep working as they do now wherever live control isn't possible.

**In Strudel:** two possible routes. Both need a prototype first.

- **Bus modulation.** Superdough can modulate a note's parameters with a signal from a bus (`bmod`). A knob could be such a signal. This uses an existing feature, but its scaling and limits have to match the knob's range.
- **Reaching the note's audio nodes.** More direct, but superdough doesn't hand them out, so it would rely on internals that can change.

**To decide:** whether every knob becomes live, or only those that ask for it in the code.

## 5. Realtime pitch correction

An effect like Auto-Tune, mainly for singing into `s('liveinput')`.

- Declared in the code, like any effect: a key and scale, how fast it pulls to the note, and how much is applied. Patterns and knobs can drive each of them.
- From subtle correction to the hard, robotic effect.
- A target melody from a pattern, so the voice follows the notes that are playing.

**In Strudel:** `registerChainEffect` adds a custom effect to the chain of each note. The processing runs in an audio worklet, bundled into `prebake.strudel`. Strudel's `stretch` shifts pitch by a set amount, but doesn't detect it, so detection has to be written.

**The hard part is latency.** Detecting a low voice takes at least two periods, about 25 ms at 80 Hz, on top of the latency of the input and output. An effect also starts again with every note, so it either has to keep listening between notes or run on the live input itself. Prototype this before designing the controls.

## Maybe

- **Fills that lead into a launch.** While a change waits for its boundary, tapping Alt+F queues a one-shot fill that plays right before the change lands, instead of as soon as possible. For example: queue a scene, tap Alt+F, and the fill ends as the scene comes in.
  - It would last the usual one-shot length on the fill grid, so the two grids stay separate.
  - Holding Alt+F would still fill right away, and Esc would cancel the queued fill along with the change.
  - The catch: a tap would mean something different while a change is waiting. Worth it only if timing that fill by hand turns out to be a nuisance.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
