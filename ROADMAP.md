# Roadmap

What may come next for the mixer, in a suggested order. Nothing here is built yet, except for a prototype of pitch correction. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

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

An effect like Auto-Tune, mainly for singing into `s('liveinput')`. There is a [prototype](MANUAL.md#pitch-and-formants-prototype): it corrects to a scale or to a melody, from subtle to robotic, sings chords, and moves the pitch and the formants by up to an octave.

**What it showed:** the delay is not the problem it seemed. Finding the pitch takes 10 to 20 ms, but the sound itself doesn't have to wait for it, and is behind by less than one period of the voice.

**Before it is more than a prototype:** sing with it. It is only measured on synthetic voices and speech. Listen to the start of notes, breathy sounds, a noisy room, and whether the defaults and ranges of the controls feel right.

**Next, most useful first:**

- **Harmonies in the scale.** `tunetranspose(4)` is always a major third. Counting in steps of `tunescale` instead would give the third that fits each note, without writing chords.
- **Separate the live input from the mixer**, as a feature that also works without it, in a branch of its own. The mixer knows it in four places now: the mode line, Alt+L, the controls that follow knobs, and `diag()`.
  - Features would add themselves to one shared list, with only those four things: a status text, keys, live controls and diagnostics. The mixer reads the list if it is there, so the order in which they load doesn't matter.
  - Without the mixer, the live input is started from the console and shows nothing. It doesn't get an interface of its own. Knobs aren't live then, and tracks need their own orbits.
  - This isn't meant to become a general plugin system. Something is added to the list only when a second feature needs it.
- **Show the pitch** on the mode line, next to `● mic`: the note you sing and the one it goes to, as in `A4 → C5`. It would help to sing in tune, and to see why a correction does something odd. After the separation, it is just the status text of the live input.
- **Looser harmonies.** The notes of a chord move exactly together, like an organ. A little difference in time and pitch for each would sound more like several singers.
- **Better starts.** The first 10 to 20 ms of a note are neither corrected nor transposed. Holding them back would fix that but add as much delay, so it would have to be a choice, for when nobody hears themselves through it.
- **Ignore quiet sounds.** A threshold for the level, for noises that `tunebreath` lets through because they have a pitch: typing, music that leaks from headphones, or the hum of a room. Typing next to a microphone can be as loud as a voice, so that may need more than a threshold, such as telling a knock by how fast it dies away.

**Later, if needed: less load for chords.** Each note of a chord finds the pitch by itself. That is about 0.9 of the 1.1% of a processor core that a note takes, so sharing it would bring a chord of three from 3.4% to about 1.5%.

- Split the corrector into a listener (the input, its pitch, pulses and vibrato) and a singer for each note (its target, correction and grains).
- All correctors run in the same audio thread and hear the same input, so the first one to run can listen for the others. Controls, live knobs and tracks stay as they are.
- Worth it with several tracks of harmonies, when `mixer.diag().underruns` goes up, or before looser harmonies if those need more voices.

**Latency** is mostly the browser's: about 40 of the 45 to 60 ms on a MacBook Air are its [output](MANUAL.md#latency). The corrector can't do much better than its few milliseconds. What is left to gain is in how Strudel opens its audio, below.

## To propose to Strudel

Small changes to Strudel itself. The mixer works around most of these, mainly for [live knobs](MANUAL.md#live-knobs), and the workarounds in `src/mixer/strudel.ts` could go once Strudel has them.

- **Name the nodes** of the level envelope and of FM, as it does for the others, so that `bmod` and the like can reach them. The mixer finds them by how they are connected, so an update can break that. The integration tests would show it.
- **Find worklet parameters by their own name.** The speed of filter LFOs and the resonance of the ladder filter are listed under names that the worklets don't have, so modulating them fails. The mixer adds the missing names.
- **Fade modulators in.** They are connected a few milliseconds after the note starts, which clicks when they already have a value by then. The mixer fades in its own, but `bmod` in a pattern can still click.
- **Let the LFO round its shape.** Any value between two shapes stops it with an error for the rest of the note. With that fixed, `lpshape` and the like could be live too.
- **Limit modulated frequencies as intended.** `clampWithWaveShaper` builds the nodes that keep a frequency in range, but returns the signal from before them, so nothing is limited.
- **A setting for the latency of the audio.** Strudel opens its audio with the browser's default. With `latencyHint: 0`, the output of a MacBook Air is reported as 32 ms late instead of 40, which matters for live input. It makes dropouts more likely, so it has to be a choice. It has to be set when Strudel opens its audio, so the mixer can't change it afterwards.

## Maybe

- **Fills that lead into a launch.** While a change waits for its boundary, tapping Alt+F queues a one-shot fill that plays right before the change lands, instead of as soon as possible. For example: queue a scene, tap Alt+F, and the fill ends as the scene comes in.
  - It would last the usual one-shot length on the fill grid, so the two grids stay separate.
  - Holding Alt+F would still fill right away, and Esc would cancel the queued fill along with the change.
  - The catch: a tap would mean something different while a change is waiting. Worth it only if timing that fill by hand turns out to be a nuisance.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#2-tracks) is the expected behavior.
