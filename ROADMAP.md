# Roadmap

What may come next, grouped by subject. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and in the dock.
- What Strudel does by itself stays as it is.

| #   | Feature                                                           | For      | Size   | Builds on          |
| --- | ----------------------------------------------------------------- | -------- | ------ | ------------------ |
| 1   | [MIDI controllers](#1-midi-controllers)                           | Mixer    | Large  |                    |
| 2   | [Tracks that move other tracks](#2-tracks-that-move-other-tracks) | Patterns | Medium | Input as a control |
| 3   | [Chains of scenes](#3-chains-of-scenes)                           | Mixer    | Medium | Scenes             |
| 4   | [A filter that speaks](#4-a-filter-that-speaks)                   | Effects  | Medium |                    |
| 5   | [Turning a knob on all tracks](#5-turning-a-knob-on-all-tracks)   | Mixer    | Medium | Knobs              |
| 6   | [Recording every track](#6-recording-every-track)                 | Mixer    | Medium | Recording          |

## 1. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the dock. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 2. Tracks that move other tracks

How loud one track is moves a control of another, as an envelope follower does: drums that open the filter of a pad, or fold it.

- `levelOf('drums', min, max, curve)` follows a track by its name, and `levelOf('liveinput')` the microphone. It takes the place of [`inputLevel`](MANUAL.md#input-as-a-control), and has the same range and curve.
- `pitchOf('liveinput', scale)` takes the place of `inputPitch`. It is only for the live input, as the code knows the notes of the tracks already.
- `inputLevel` and `inputPitch` go on working, as other names for these.
- With the mixer, notes that ring follow it, as they do with the live input.

**In the way:** it is a little late, as it has to hear the sound first, so Strudel's `duck` stays better for ducking. Without the mixer, tracks share an orbit unless they set one, so they can't be told apart.

**To decide:** whether it follows a track before or after its mute.

## 3. Chains of scenes

Scenes that follow each other by themselves, so that both hands are free for the knobs, as with the pattern chains of Elektron's boxes.

- It is made and changed with the keys only, and nothing about it is in the code: hold Alt+N, for "next", and press the scenes in order, such as 1, 2, 2, 4. It starts when you let go, and goes around.
- \- and = set how many cycles each scene lasts, as they do for morphs.
- Going to a scene by hand, or Esc, ends it.
- It is saved with the pattern, as the scenes are.

**To decide:** how the dock shows it, and whether a chain can also morph from scene to scene.

## 4. A filter that speaks

A filter with several peaks that turns into a voice, after Make Noise's QPAS. A vowel is such a filter too: what makes it an "a" or an "o" is where its peaks are, how loud each one is, and how narrow. So one setting slides them from evenly spaced to where a voice has them. Strudel's `vowel` only jumps between fixed letters.

- **Blend:** from a filter to a voice.
- **Vowel:** from "a" through "e", "i" and "o" to "u", without steps.
- **Frequency:** from dark to bright. For a vowel, that is the size of the throat, from a giant to a child.
- **Spread:** how far apart the peaks are, and how different on the left and right.
- **Resonance:** from a soft color to peaks that ring.
- It is on the whole track or mix, as the other [effects](MANUAL.md#effects), so knobs move it at once.

**In the way:** it needs a sound with many partials, such as a sawtooth, `complex`, noise or drums.

**To decide:** the names, and by ear, with a rough version first: whether the middle of the blend sounds like something, and whether the spread is of any use in a vowel.

## 5. Turning a knob on all tracks

One turn moves the same knob of every track, as with Control All on Elektron's boxes: hold, sweep every filter shut, and let go on the drop.

- Hold Alt+A, for "all", and press \- or =, or drag a knob. Ctrl makes the steps fine, as it does for a single knob. Backspace puts all of them back to their saved values.
- Which knobs are the same goes by their name after the dot: with `bass.lpf` selected, `keys.lpf` and `pad.lpf` turn too. All of them light up in the dock while A is held.
- They move by the same share of their range, so they keep their difference until one gets to its end.
- When you let go, they stay in immediate mode, and jump back in momentary mode, as [buttons](MANUAL.md#buttons) do. With launch quantization, the jump back lands on the beat.

**In the way:** it only does something when knobs have the same name on several tracks. For a filter on everything, a knob in [`master`](MANUAL.md#master-effects) does it already.

**To decide:** whether muted tracks turn too, and whether one that got to its end keeps its difference when you turn back.

## 6. Recording every track

A file for each track from one performance, to mix it afterwards, as Elektron's Overbridge does. For now, a [recording](MANUAL.md#recording) is of the whole mix, and a single track has to be soloed first.

- Alt+Shift+C starts it, and Alt+C goes on recording only the mix. So it is chosen each time, and there is no setting to forget. The mode line tells which one is running.
- Alt+C stops either one, and deleting and undoing work as they do now.
- Each track is recorded as you hear it, with its mutes, knobs, reverb and delay. The mix is always there too, as the effects in `master` are only in that one.
- All files are as long as the mix, so they line up. A track that is added halfway starts with silence, and one that never played gets no file.

**In the way:** every file takes as much room as the mix, about 1.4 GB an hour. Each track is also captured on its own, so what that costs has to be measured first: dropouts would be worse than no separate tracks.

**To decide:** how to save them. Several downloads at once may need a permission, and a zip has to be unpacked. Asking for a folder to write them to looks best, where the browser can do that.

## To propose to Strudel

Small changes to Strudel itself. The mixer works around most of these, mainly for [live knobs](MANUAL.md#live-knobs), and the workarounds in `src/shared/strudel.ts` could go once Strudel has them.

- **Name the nodes** of the level envelope and of FM, as it does for the others, so that `bmod` and the like can reach them. The mixer finds them by how they are connected, so an update can break that. The integration tests would show it.
- **Find worklet parameters by their own name.** The speed of filter LFOs and the resonance of the ladder filter are listed under names that the worklets don't have, so modulating them fails. The mixer adds the missing names.
- **Don't end a note before it begins.** The worklets of `pulse`, `bytebeat`, `goabd`, LFOs and envelopes have an `end` of 0 until Strudel sets it, right after making them. If the browser is busy in between, they stop for good, and a `pulse` note is silent. `supersaw` and wavetables start from -1, which avoids it. The [Strudel fixes](MANUAL.md#strudel-fixes) work around it, and an integration test tells when they are no longer needed.
- **Don't use filters again.** A `BiquadFilterNode` from the pool of `nodePools.mjs` is silent now and then for the whole of its next note, probably because the browser turns off a disconnected filter a little later, when it is connected again. A new one for each note doesn't have this. The Strudel fixes do that.
- **Tell hydra when the window changes size.** `getDrawContext` resizes the canvas, but hydra goes on drawing at the old size until its `setResolution` is called. The Strudel fixes do that, and an integration test covers it.
- **Fade modulators in.** They are connected a few milliseconds after the note starts, which clicks when they already have a value by then. The mixer fades in its own, but `bmod` in a pattern can still click.
- **Let the LFO round its shape.** Any value between two shapes stops it with an error for the rest of the note. With that fixed, `lpshape` and the like could be live too.
- **Limit modulated frequencies as intended.** `clampWithWaveShaper` builds the nodes that keep a frequency in range, but returns the signal from before them, so nothing is limited.
- **A setting for the latency of the audio.** Strudel opens its audio with the browser's default. With `latencyHint: 0`, the output of a MacBook Air is reported as 32 ms late instead of 40, which matters for live input. It makes dropouts more likely, so it has to be a choice. Until then, a prebake can set it before Strudel opens its audio, as the [manual](MANUAL.md#latency) shows.

## Maybe

- **A crossfader between two scenes.** Move between them by hand instead of over a number of cycles: stop halfway, go back, or stay around the middle. The knobs would glide as they do in a [morph](MANUAL.md#morphing). Keys only move it in steps, so it needs a real fader, and comes after [MIDI controllers](#1-midi-controllers).
  - **To decide:** how to choose the two scenes, and at which point the mutes and solos change.
- **Sounds that play when a scene lands.** A crash or an impact that plays by itself on the drop, when a scene or a morph lands. The code declares the sound, as it does for a fill, and doesn't know what makes it play. It plays once, on the boundary where the change lands. It is a track like any other, so it can be muted, and has its own effects.
  - **To decide:** the name of the function, and which changes count: only scenes and morphs, or also revert, restore and mutes that land together. Without launch quantization, a scene lands at once, between two beats, so the sound may have to wait for the next one or stay out.
- **A melody that grows branches.** Variations of a melody that you wrote, each made from the one before it, after Qu-Bit's Bloom: `n("0 2 4 1 5 3 2 7").branch(3, path)` plays it, and then three of them. At each step, the path chooses between two simple changes, such as playing it backwards, upside down, a few notes higher or from another step. The same path always gives the same melody. [`mutate`](MANUAL.md#mutate) can't do this, as it needs a pattern that differs from cycle to cycle.
  - **To decide:** which changes sound good one after the other, which is best heard, and its name.

## Decided against

- **Track levels in the dock** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Chains of scenes written in the code.** The mixer is played, not programmed.
- **Fills that wait for a launch or the end of a morph.** Tapping Alt+F would mean something different while a change is waiting. Fills stay playable at any time, also during a morph.
