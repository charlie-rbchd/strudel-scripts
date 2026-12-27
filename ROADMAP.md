# Roadmap

What may come next for the mixer and the live input, grouped by subject. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and the overlay.
- What Strudel does by itself stays as it is.

| #   | Feature                                                           | For   | Size   | Builds on           |
| --- | ----------------------------------------------------------------- | ----- | ------ | ------------------- |
| 1   | [Fills made from the track](#1-fills-made-from-the-track)         | Fills | Small  |                     |
| 2   | [Fills that alternate](#2-fills-that-alternate)                   | Fills | Small  |                     |
| 3   | [Fills that lead into a launch](#3-fills-that-lead-into-a-launch) | Fills | Medium | Launch quantization |
| 4   | [Master effects](#4-master-effects)                               | Sound | Medium | Live knobs          |
| 5   | [MIDI controllers](#5-midi-controllers)                           | Mixer | Large  |                     |

## 1. Fills made from the track

`.fill()` also takes a function, which gets the track and returns the fill, as in Strudel's own `every(4, x => x.rev())`.

<!-- prettier-ignore -->
```js
hats: s("hh*8").fill(x => x.ply(2))
bass: note("c2 eb2 g2").s("sawtooth").fill(x => x.rev().lpf(4000))
```

- The fill follows the track: change its notes, and the fill changes with them.
- Rolls, stutters and breakdowns are short to write, without keys or UI.
- The function gets what comes before `.fill()` in the chain. What comes after applies to both, as now.
- Patterns still work as before.

**Today:** a fill is a pattern of its own, so the track is written twice, and both need the same changes.

**To decide:** whether `.fillAdd` takes a function too, for example to add an octave on top. `.fillSet` only sets values, so it has no use for one.

## 2. Fills that alternate

`.fill(a, b)` plays `a` on one fill and `b` on the next, and the same for `.fillAdd` and `.fillSet`.

- It takes any number of versions, patterns or [functions](#1-fills-made-from-the-track), and starts over after the last.
- A held fill counts as one, however long it lasts.
- With one version, everything stays as it is.

**Today:** `.fill("<a b>")` goes by the number of the cycle, so what you get depends on when you tap. `"<a b>/4"` alternates if you always fill at the same place in every four cycles.

**To decide:** whether evaluating the code again starts over at `a`.

## 3. Fills that lead into a launch

While a change waits for its [launch boundary](MANUAL.md#launch-quantization), tapping Alt+F queues a one-shot fill that plays right before the change lands, instead of as soon as possible. For example: queue a scene, tap Alt+F, and the fill ends as the scene comes in.

- It lasts one slot of the fill grid, like any one-shot, so the two grids stay separate.
- Holding Alt+F still fills right away.
- Esc cancels the queued fill along with the change.

**The catch:** a tap means something different while a change is waiting, so the mode line has to show that the fill is queued.

**To decide:** what a tap does when it is too late for the last slot before the boundary.

## 4. Master effects

Effects on the whole mix, such as a compressor that glues the tracks together, or a filter over everything. For example `master(x => x.compressor("-20:4").lpf(knob('master.lpf', 20000, 100, 20000, 'log')))`.

- It comes after all orbits, so mutes, solos, `room` and `delay` work as before.
- It is a function in the code, without keys or UI. Knobs in it are live.
- Evaluating code without it takes the effects away.
- A [recording](MANUAL.md#9-recording) has them too, since it is made at the output.

**In Strudel:** orbits go straight to the output, with only a gain in between, which is where the effects would go. `all()` applies an effect to each note, so a compressor in it doesn't hear the sum. Playing the tracks through a bus does, but a bus skips the orbits, and so mutes, solos, `room` and `delay`.

**Limit:** Strudel makes its effects for each note, so only a chosen few can be supported: a compressor, filters, saturation and a limiter, for example.

**To decide:** which effects, whether it is part of the mixer or a feature of its own, and whether patterns can change its values over time or only knobs.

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

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#2-tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Chains of scenes written in the code.** The mixer is played, not programmed.
