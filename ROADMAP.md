# Roadmap

What may come next for the mixer and the live input, grouped by subject. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and the overlay.
- What Strudel does by itself stays as it is.

| #   | Feature                                               | For        | Size   | Builds on        |
| --- | ----------------------------------------------------- | ---------- | ------ | ---------------- |
| 1   | [Recording a performance](#1-recording-a-performance) | Mixer      | Medium |                  |
| 2   | [Voice takes](#2-voice-takes)                         | Live input | Large  | Pitch correction |
| 3   | [Voice as a control](#3-voice-as-a-control)           | Live input | Medium | Live knobs       |
| 4   | [Vocoder](#4-vocoder)                                 | Live input | Large  |                  |
| 5   | [MIDI controllers](#5-midi-controllers)               | Mixer      | Large  |                  |

## 1. Recording a performance

One key starts and stops a recording of what you play, with your mutes, fills and knob moves in it. You get a WAV file per track, all of the same length, to mix elsewhere.

- It only listens, so nothing about the sound changes.
- Reverb and delay are part of each track, since every track has its own.
- The overlay shows that it is recording, and for how long.

**In Strudel:** the export tab renders the code by itself, without anything you do in the mixer. The mixer can record the output of each orbit instead. Orbits only exist from their first note on, so later ones need silence in front.

**Limit:** a minute takes about 12 MB per track, so long recordings have to be written to disk as they go, not kept in memory.

**To decide:** whether to also record the whole mix, and whether it starts at once or on the launch boundary.

## 2. Voice takes

A key records your voice for a number of cycles, in time with the pattern. `s("take1")` then plays it like any sample, so it can be chopped, reversed and layered.

- Recording starts and ends on a cycle. The take is moved back by the latency of the input and output, so that it lands where you sang it.
- Takes are recorded as you sang them, after the gate and the boost but before any pitch correction. **The `tune` controls and `formant` work on them** as they do on the live input, so the scale, the chords and the size of the voice can still change after you sang: `s("take1").note("<[c3,eb3,g3] [c3,f3,ab3]>")`.
- The pitch of a take can be found once, right after recording. Playing it is then lighter than live input, and chopped parts are in tune from their start.
- Takes are kept in the browser, so that they survive a page reload. They need an export too, since they don't travel with a shared link.

**In Strudel:** a take can be a sound of its own that leaves the playing to Strudel's sampler, so `chop`, `speed` and the like should work as they are, with the correction behind it.

**Other samples:** Strudel has no way to add an effect to all sounds, so correcting any sample would mean changing how it plays them. Loading an audio file as a take gives the same result without that.

**To decide:** the keys, how the length is chosen, and whether singing over a take adds to it or replaces it.

## 3. Voice as a control

Your voice moves other sounds: how loud you sing opens a filter, or a synth follows your melody. For example `.lpf(voice('level', 200, 4000))` and `note(voice('pitch'))`.

- The live input already finds the pitch for all its tracks. How loud the voice is would be new.
- The voice itself doesn't have to be heard.
- `tunescale` has a counterpart for the notes, so that the synth stays in key.

**Limit:** Strudel plans notes ahead, up to about 0.3 seconds, so a synth plays the note you sang a moment ago. Controls that are [live](MANUAL.md#live-knobs) can follow without that delay, also the pitch of a note that is held.

**To decide:** the names, and what plays while you don't sing.

## 4. Vocoder

Your voice shapes a synth, so that a pad sings your words. The choir of the live input is made of your own voice. Here, the sound is the synth's and only the vowels and consonants are yours.

- It splits both sounds into bands, and gives each band of the synth the level that it has in the voice. More bands are clearer, fewer more robotic.
- Consonants need some noise added to the synth, or words are hard to follow.
- It doesn't need the pitch, so it works with several people, and with takes.

**In Strudel:** there is no vocoder. Its `phase-vocoder` only stretches sounds.

**To decide:** where the synth comes from. Another track is the most flexible, but the voice needs its audio, which is possible through Strudel's buses. A synth built into the vocoder is simpler to write: a few notes and a waveform.

## 5. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the overlay. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## To propose to Strudel

Small changes to Strudel itself. The mixer works around most of these, mainly for [live knobs](MANUAL.md#live-knobs), and the workarounds in `src/shared/strudel.ts` could go once Strudel has them.

- **Name the nodes** of the level envelope and of FM, as it does for the others, so that `bmod` and the like can reach them. The mixer finds them by how they are connected, so an update can break that. The integration tests would show it.
- **Find worklet parameters by their own name.** The speed of filter LFOs and the resonance of the ladder filter are listed under names that the worklets don't have, so modulating them fails. The mixer adds the missing names.
- **Don't end a note before it begins.** The worklets of `pulse`, `bytebeat`, `goabd`, LFOs and envelopes have an `end` of 0 until Strudel sets it, right after making them. If the browser is busy in between, they stop for good, and a `pulse` note is silent. `supersaw` and wavetables start from -1, which avoids it. The [Strudel fixes](MANUAL.md#strudel-fixes) work around it, and an integration test tells when they are no longer needed.
- **Fade modulators in.** They are connected a few milliseconds after the note starts, which clicks when they already have a value by then. The mixer fades in its own, but `bmod` in a pattern can still click.
- **Let the LFO round its shape.** Any value between two shapes stops it with an error for the rest of the note. With that fixed, `lpshape` and the like could be live too.
- **Limit modulated frequencies as intended.** `clampWithWaveShaper` builds the nodes that keep a frequency in range, but returns the signal from before them, so nothing is limited.
- **A setting for the latency of the audio.** Strudel opens its audio with the browser's default. With `latencyHint: 0`, the output of a MacBook Air is reported as 32 ms late instead of 40, which matters for live input. It makes dropouts more likely, so it has to be a choice. Until then, a prebake can set it before Strudel opens its audio, as the [manual](MANUAL.md#latency) shows.

## Maybe

- **A crossfader between two scenes.** Move between them by hand instead of over a number of cycles: stop halfway, go back, or stay around the middle. The knobs would glide as they do in a [morph](MANUAL.md#morphing). Keys only move it in steps, so it needs a real fader, and comes after [MIDI controllers](#5-midi-controllers).
  - **To decide:** how to choose the two scenes, and at which point the mutes and solos change.
- **Fills that alternate.** `.fill(a, b)` would play `a` on one fill and `b` on the next, and the same for `.fillAdd` and `.fillSet`. A held fill counts as one. Now `.fill("<a b>")` goes by the number of the cycle, so what you get depends on when you tap. `"<a b>/4"` alternates if you always fill at the same place in every four cycles.
- **Fills that lead into a launch.** While a change waits for its boundary, tapping Alt+F queues a one-shot fill that plays right before the change lands, instead of as soon as possible. For example: queue a scene, tap Alt+F, and the fill ends as the scene comes in.
  - It would last the usual one-shot length on the fill grid, so the two grids stay separate.
  - Holding Alt+F would still fill right away, and Esc would cancel the queued fill along with the change.
  - The catch: a tap would mean something different while a change is waiting. Worth it only if timing that fill by hand turns out to be a nuisance.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#2-tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Chains of scenes written in the code.** The mixer is played, not programmed.
