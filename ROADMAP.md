# Roadmap

What may come next for the mixer, the master effects and the live input, grouped by subject. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and the overlay.
- What Strudel does by itself stays as it is.

| #   | Feature                                                                       | For            | Size   | Builds on |
| --- | ----------------------------------------------------------------------------- | -------------- | ------ | --------- |
| 1   | [MIDI controllers](#1-midi-controllers)                                       | Mixer          | Large  |           |
| 2   | [Fills for the master effects](#2-fills-for-the-master-effects)               | Master effects | Small  |           |
| 3   | [Sounds that play when a scene lands](#3-sounds-that-play-when-a-scene-lands) | Mixer          | Medium |           |

## 1. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the overlay. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 2. Fills for the master effects

Hold Alt+F and the whole mix changes, for as long as you hold it: the lows go, or everything is distorted.

<!-- prettier-ignore -->
```js
master(x => x.fill(x => x.hpf(800)))
```

- It works as in a track: a tap lasts one slot of the fill grid, a hold until you release it, and `fillSet` and `perFill` work too.
- It needs no key of its own. Tracks with a fill play theirs at the same time.
- Without the mixer, there is no fill key, so only the main effects play.

**Today,** `fill` in `master` doesn't work, and the console says that `_fill` can't be used on the whole mix. The mixer applies fills to tracks only, and `master` is a feature of its own.

**To decide:** whether a tap should also work when no track has a fill.

## 3. Sounds that play when a scene lands

A crash or an impact that plays by itself on the drop, when a scene or a morph lands. The code declares the sound, as it does for a fill, and doesn't know what makes it play.

- It plays once, on the boundary where the change lands, and not again until the next one.
- It is a track like any other, so it can be muted, and has its own effects.

**To decide:** the name of the function, and which changes count: only scenes and morphs, or also revert, restore and mutes that land together. Without launch quantization, a scene lands at once, between two beats, so the sound may have to wait for the next one or stay out.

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

- **A crossfader between two scenes.** Move between them by hand instead of over a number of cycles: stop halfway, go back, or stay around the middle. The knobs would glide as they do in a [morph](MANUAL.md#morphing). Keys only move it in steps, so it needs a real fader, and comes after [MIDI controllers](#1-midi-controllers).
  - **To decide:** how to choose the two scenes, and at which point the mutes and solos change.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#2-tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Chains of scenes written in the code.** The mixer is played, not programmed.
- **Fills that wait for a launch or the end of a morph.** Tapping Alt+F would mean something different while a change is waiting. Fills stay playable at any time, also during a morph.
