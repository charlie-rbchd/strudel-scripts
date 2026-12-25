# Roadmap

What may come next for the mixer, in a suggested order. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rule:** what shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.

| #   | Feature                                                   | Size   | Builds on           |
| --- | --------------------------------------------------------- | ------ | ------------------- |
| 1   | [Scene import and export](#1-scene-import-and-export)     | Small  |                     |
| 2   | [Scene morphing](#2-scene-morphing)                       | Medium | Launch quantization |
| 3   | [MIDI controllers](#3-midi-controllers)                   | Large  |                     |
| 4   | [Realtime pitch correction](#4-realtime-pitch-correction) | Large  | Live input          |
| 5   | [More live knobs](#5-more-live-knobs)                     | Medium | Live knobs          |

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

## 5. More live knobs

Ringing notes follow most knobs, but [some controls](MANUAL.md#live-knobs) still wait for the next note. Each step below stands on its own, in a suggested order.

1. **The level envelope:** `attack`, `decay`, `sustain` and `release`. The most useful on held notes. Strudel doesn't name the node it is on, but the mixer already sees nodes being connected, so it could recognize the one that feeds into `gain` and draw on it like on a filter envelope. A longer `release` would still be cut off, because the note's end is fixed when it starts.
2. **Controls that start at 0:** `fm`, `room`, `delay`, `vib`, `phaserdepth` and LFO depths. Strudel leaves the effect out of such a note, so there is nothing to turn up. When a knob is behind the control, the note could start with an amount too small to hear. The effect then runs on every one of those notes, so measure what that costs.
3. **FM:** its envelopes, `fmh`, several modulators at once, and `note` with FM. These need the hidden nodes too, and some need two parameters to move together. Start with the envelopes, which can reuse step 1.
4. **LFO shapes:** `lpshape` and the like. They are whole numbers, so they would have to switch at once instead of gliding. Check first that the LFO accepts a switch in the middle of a note.

**Also worth checking:**

- A knob that moves between the moment a note is planned and the moment it starts may make the note begin at the old value and jump. This could click, most likely on `gain`.
- The load on the audio thread with many notes. So far only the main thread was measured, and only Chromium was tested.

**In Strudel:** steps 1 and 3 rely on how Strudel connects its nodes, so an update can break them. The lasting fix is for Strudel to name those nodes, as it does for the others. It is a small change to propose there, and would replace the workaround.

**To decide:** whether to propose that change first, or start with the workaround.

**Left out:** sounds, samples, `unison` and other choices that a note is built from, and reverb settings such as `roomsize`, which need a new reverb for each value.

## Bugs

### Unnamed and renamed tracks lose their place

Mutes, solos and scenes belong to a track's name. Unnamed `$:` tracks are numbered in order, so adding one above the others shifts what is stored onto the wrong tracks. A renamed track loses its place in scenes.

- Recognize a track by its code when its number or name changes, and carry over its mutes, solos, scenes and the knobs in its group.
- Only when there is no doubt: one track went, and one with the same code came. Otherwise do what happens now.

**To decide:** how much of the code may change along with the name, and whether to say in the overlay that something was carried over. Guessing wrong is worse than not guessing.

### Broken audio after sleep

After the computer sleeps, the audio can come back corrupted, and only a page reload helps.

- Find the cause first. It hasn't been reproduced yet: run `mixer.diag()` when it happens, before reloading, and note the audio device and whether it is on Bluetooth.
- Then detect it, and restart the audio without losing the pattern or the mix.

## Maybe

- **Fills that lead into a launch.** While a change waits for its boundary, tapping Alt+F queues a one-shot fill that plays right before the change lands, instead of as soon as possible. For example: queue a scene, tap Alt+F, and the fill ends as the scene comes in.
  - It would last the usual one-shot length on the fill grid, so the two grids stay separate.
  - Holding Alt+F would still fill right away, and Esc would cancel the queued fill along with the change.
  - The catch: a tap would mean something different while a change is waiting. Worth it only if timing that fill by hand turns out to be a nuisance.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
