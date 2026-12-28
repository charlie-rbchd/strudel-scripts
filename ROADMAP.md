# Roadmap

What may come next, grouped by subject. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and the overlay.
- What Strudel does by itself stays as it is.

| #   | Feature                                                                       | For    | Size   | Builds on |
| --- | ----------------------------------------------------------------------------- | ------ | ------ | --------- |
| 1   | [MIDI controllers](#1-midi-controllers)                                       | Mixer  | Large  |           |
| 2   | [Sounds that play when a scene lands](#2-sounds-that-play-when-a-scene-lands) | Mixer  | Medium |           |
| 3   | [Picking up where you left off](#3-picking-up-where-you-left-off)             | Mixer  | Medium |           |
| 4   | [Strings and bells](#4-strings-and-bells)                                     | Synths | Large  |           |
| 5   | [Glide](#5-glide)                                                             | Synths | Small  |           |

## 1. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the overlay. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 2. Sounds that play when a scene lands

A crash or an impact that plays by itself on the drop, when a scene or a morph lands. The code declares the sound, as it does for a fill, and doesn't know what makes it play.

- It plays once, on the boundary where the change lands, and not again until the next one.
- It is a track like any other, so it can be muted, and has its own effects.

**To decide:** the name of the function, and which changes count: only scenes and morphs, or also revert, restore and mutes that land together. Without launch quantization, a scene lands at once, between two beats, so the sound may have to wait for the next one or stay out.

## 3. Picking up where you left off

After a page reload, a pattern comes back as you left it: its knobs, mutes, solos and active scene. Today, what you didn't store in a scene is lost, and a stored scene has to be recalled by hand. It should work as on an Elektron machine, where what you are editing survives turning it off, and saving gives you a point to go back to.

- What you hear is kept for each pattern, shortly after each change, so that a crash loses next to nothing.
- It comes back by itself, the first time you evaluate the pattern after a reload. No keys, and nothing new on the overlay: knobs that differ from the scene show what they were, as they do now.
- Scenes only change when you save. Alt+R still goes back to the active scene, or to the code when there is none.
- Only knobs that you moved are kept. The others follow the code, also when their default changes there.
- A scene you hold in momentary mode isn't kept, only what is underneath.

**In the way:** the scenes of a pattern are found by the id that Strudel gives it, and patterns without one share a bank. Their knobs and mutes must not end up in another pattern. The id is also only known once the evaluation has run, so the first notes could still play with the values of the code.

**To decide:** what a reload in the middle of a morph brings back, and whether going to another pattern and back, without a reload, does the same.

## 4. Strings and bells

A sound for plucked strings, bells, mallets and metal, next to `dco`: a short burst rings in a tuned resonator. Strudel has nothing like it, and its delay can't stand in, since browsers don't let one repeat fast enough for high notes. Its features follow [Rings](https://pichenettes.github.io/mutable-instruments-documentation/modules/rings/manual/) by Mutable Instruments:

- Three kinds of resonator: modal, for bars, plates and bells; sympathetic strings, which ring along with the one that is played; and a single string, that can buzz like a sitar or be as stiff as that of a piano.
- **Structure:** what it is made of. How far apart the partials are, how the strings are tuned to each other, or how much the string buzzes and how stiff it is.
- **Brightness:** from wood and nylon to glass and steel.
- **Damping:** how long it rings, from less than 0.1 to about 10 seconds. Notes ring over each other.
- **Position:** where it is struck. In the middle, the even harmonics go and it sounds hollow.
- It makes its own burst for each note. Rings can also be struck by any sound that goes into it, which here would be an effect on a track, such as drums that ring in tune.
- Its controls follow live knobs, like those of `dco`.

**The code of Rings** has the MIT license, so it can be used here with its notice. Its author asks not to name what is made from it after the module, or after Mutable Instruments.

**To decide:** the names of the sound and its controls, whether the effect comes along or later, how many notes can ring at once for each track, and whether to include the extra models that Rings hides (an FM voice, strings tuned to chords, and a string with a reverb).

## 5. Glide

Each note of `dco` slides from the one before it, for acid lines, sliding basses and leads. Strudel's own synths can't, because each note is a sound of its own that doesn't know the last one.

- A control sets how long the slide takes. Without it, nothing changes.
- A pattern can turn it on for some notes only, as on a TB-303.

**To decide:** its name, whether the time is in seconds or cycles, what the notes of a chord slide from, whether the envelopes start again on a note that slides, and whether it also slides after a rest.

**With both features,** `dco.js` holds more than its name says. A broader one, such as `synths.js`, changes the line in people's prebake, so the sooner the better.

## To propose to Strudel

Small changes to Strudel itself. The mixer works around most of these, mainly for [live knobs](MANUAL.md#live-knobs), and the workarounds in `src/shared/strudel.ts` could go once Strudel has them.

- **Name the nodes** of the level envelope and of FM, as it does for the others, so that `bmod` and the like can reach them. The mixer finds them by how they are connected, so an update can break that. The integration tests would show it.
- **Find worklet parameters by their own name.** The speed of filter LFOs and the resonance of the ladder filter are listed under names that the worklets don't have, so modulating them fails. The mixer adds the missing names.
- **Don't end a note before it begins.** The worklets of `pulse`, `bytebeat`, `goabd`, LFOs and envelopes have an `end` of 0 until Strudel sets it, right after making them. If the browser is busy in between, they stop for good, and a `pulse` note is silent. `supersaw` and wavetables start from -1, which avoids it. The [Strudel fixes](MANUAL.md#strudel-fixes) work around it, and an integration test tells when they are no longer needed.
- **Tell hydra when the window changes size.** `getDrawContext` resizes the canvas, but hydra goes on drawing at the old size until its `setResolution` is called. The Strudel fixes do that, and an integration test covers it.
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
