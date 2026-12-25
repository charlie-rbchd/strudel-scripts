# Roadmap

What may come next for the mixer, in a suggested order. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rule:** what shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.

| #   | Feature                                                   | Size   | Builds on           |
| --- | --------------------------------------------------------- | ------ | ------------------- |
| 1   | [Scene import and export](#1-scene-import-and-export)     | Small  |                     |
| 2   | [Scene morphing](#2-scene-morphing)                       | Medium | Launch quantization |
| 3   | [MIDI controllers](#3-midi-controllers)                   | Large  |                     |
| 4   | [Realtime pitch correction](#4-realtime-pitch-correction) | Large  | Live input          |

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

**Limit:** held notes only glide where knobs are [live](MANUAL.md#live-knobs). Others keep the value they started with.

## 3. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the overlay. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 4. Realtime pitch correction

An effect like Auto-Tune, mainly for singing into `s('liveinput')`.

- Declared in the code, like any effect: a key and scale, how fast it pulls to the note, and how much is applied. Patterns and knobs can drive each of them.
- From subtle correction to the hard, robotic effect.
- A target melody from a pattern, so the voice follows the notes that are playing.

**In Strudel:** `registerChainEffect` adds a custom effect to the chain of each note. The processing runs in an audio worklet, bundled into `prebake.strudel`. Strudel's `stretch` shifts pitch by a set amount, but doesn't detect it, so detection has to be written.

**The hard part is latency.** Detecting a low voice takes at least two periods, about 25 ms at 80 Hz, on top of the latency of the input and output. An effect also starts again with every note, so it either has to keep listening between notes or run on the live input itself. Prototype this before designing the controls.

## Bugs

### Unnamed and renamed tracks lose their place

Mutes, solos and scenes belong to a track's name. Unnamed `$:` tracks are numbered in order, so adding one above the others shifts what is stored onto the wrong tracks. A renamed track loses its place in scenes.

- Recognize a track by its code when its number or name changes, and carry over its mutes, solos, scenes and the knobs in its group.
- Only when there is no doubt: one track went, and one with the same code came. Otherwise do what happens now.

**To decide:** how much of the code may change along with the name, and whether to say in the overlay that something was carried over. Guessing wrong is worse than not guessing.

## To propose to Strudel

Small changes to Strudel itself. The mixer works around most of these, mainly for [live knobs](MANUAL.md#live-knobs), and the workarounds in `src/mixer/strudel.ts` could go once Strudel has them.

- **Name the nodes** of the level envelope and of FM, as it does for the others, so that `bmod` and the like can reach them. The mixer finds them by how they are connected, so an update can break that. The integration tests would show it.
- **Find worklet parameters by their own name.** The speed of filter LFOs and the resonance of the ladder filter are listed under names that the worklets don't have, so modulating them fails. The mixer adds the missing names.
- **Fade modulators in.** They are connected a few milliseconds after the note starts, which clicks when they already have a value by then. The mixer fades in its own, but `bmod` in a pattern can still click.
- **Let the LFO round its shape.** Any value between two shapes stops it with an error for the rest of the note. With that fixed, `lpshape` and the like could be live too.
- **Limit modulated frequencies as intended.** `clampWithWaveShaper` builds the nodes that keep a frequency in range, but returns the signal from before them, so nothing is limited.

## Maybe

- **Fills that lead into a launch.** While a change waits for its boundary, tapping Alt+F queues a one-shot fill that plays right before the change lands, instead of as soon as possible. For example: queue a scene, tap Alt+F, and the fill ends as the scene comes in.
  - It would last the usual one-shot length on the fill grid, so the two grids stay separate.
  - Holding Alt+F would still fill right away, and Esc would cancel the queued fill along with the change.
  - The catch: a tap would mean something different while a change is waiting. Worth it only if timing that fill by hand turns out to be a nuisance.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
