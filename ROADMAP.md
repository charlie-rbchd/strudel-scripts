# Roadmap

What may come next, grouped by subject. Nothing here is built yet. The notes on Strudel were checked against the version pinned in `scripts/strudel.mjs`.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and the overlay.
- What Strudel does by itself stays as it is.

| #   | Feature                                                           | For      | Size   | Builds on |
| --- | ----------------------------------------------------------------- | -------- | ------ | --------- |
| 1   | [MIDI controllers](#1-midi-controllers)                           | Mixer    | Large  |           |
| 2   | [Picking up where you left off](#2-picking-up-where-you-left-off) | Mixer    | Medium |           |
| 3   | [Low-pass gate](#3-low-pass-gate)                                 | Synths   | Small  |           |
| 4   | [Complex oscillator](#4-complex-oscillator)                       | Synths   | Medium |           |
| 5   | [Bowed strings](#5-bowed-strings)                                 | Synths   | Medium |           |
| 6   | [Filtered echoes](#6-filtered-echoes)                             | Effects  | Medium |           |
| 7   | [Sound on sound](#7-sound-on-sound)                               | Effects  | Medium |           |
| 8   | [Loops that mutate](#8-loops-that-mutate)                         | Patterns | Small  |           |
| 9   | [Chaos](#9-chaos)                                                 | Patterns | Small  |           |

## 1. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the overlay. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 2. Picking up where you left off

After a page reload, a pattern comes back as you left it: its knobs, mutes, solos and active scene. Today, what you didn't store in a scene is lost, and a stored scene has to be recalled by hand. It should work as on an Elektron machine, where what you are editing survives turning it off, and saving gives you a point to go back to.

- What you hear is kept for each pattern, shortly after each change, so that a crash loses next to nothing.
- It comes back by itself, the first time you evaluate the pattern after a reload. No keys, and nothing new on the overlay: knobs that differ from the scene show what they were, as they do now.
- Scenes only change when you save. Alt+R still goes back to the active scene, or to the code when there is none.
- Only knobs that you moved are kept. The others follow the code, also when their default changes there.
- A scene you hold in momentary mode isn't kept, only what is underneath.

**In the way:** the scenes of a pattern are found by the id that Strudel gives it, and patterns without one share a bank. Their knobs and mutes must not end up in another pattern. The id is also only known once the evaluation has run, so the first notes could still play with the values of the code.

**To decide:** what a reload in the middle of a morph brings back, and whether going to another pattern and back, without a reload, does the same.

## 3. Low-pass gate

Closes the level and the brightness of a note together, for the woody, plucked sounds of Buchla's 292 and the modules after it. It works on any sound, on a track with or without a filter.

- It opens at once and closes slowly, first quickly and then with a long tail, as the light-sensitive part in the real ones does.
- Loud notes are brighter and ring longer than quiet ones.
- It remembers: when notes come fast, it doesn't close fully in between, so they blend into each other. An envelope on `lpf` can't do that, because a note in Strudel doesn't know about the one before it. `glide` solves the same problem (`src/synths/glide.ts`).
- A control sets how slowly it closes, from tight to a long ring, as the slow and fast response of Make Noise's QXG.

**To decide:** its name and that of the control, and whether it is part of the synths or of the effects.

## 4. Complex oscillator

A sound for the other half of synth history, after Buchla's 259 and Make Noise's DPO: it starts as a sine and gets brighter as you turn it up, where `dco` starts bright and is filtered. With the [low-pass gate](#3-low-pass-gate), it makes a whole West Coast voice.

- Two oscillators in one sound. The second one modulates the first, at a ratio of its pitch, and the first can modulate the second back, as on the DPO.
- Feedback: an oscillator that modulates itself, from a sine to a ramp to noise. The FM of Strudel can't do this, because browsers silence such a loop between two audio nodes.
- A wavefolder, with a control for how symmetric it is. It has to be smoothed, or high notes get false tones.
- Wide: the left and the right can be folded by different amounts, as on Make Noise's XPO. The note itself stays in the middle.
- It is a sound of its own, next to `dco`, since the two share no controls. `glide`, the envelopes, vibrato and live knobs work as they do there.
- Struck, it makes electric pianos, glassy bells and metal basses. Rings has a hidden voice like that, where the amount of FM fades with the note, and one knob goes through the ratios that sound good.

**To decide:** its name, and whether it uses the names that Strudel has for FM (`fm` for the amount, `fmh` for the ratio) or its own. Also whether the struck one is a way to play this sound, or one of its own next to [`modal`](MANUAL.md#strings-and-bells), with the same four controls.

## 5. Bowed strings

A sound that lasts for as long as its note, from a cello to a string that is kept ringing by feedback. The [plucked and struck ones](MANUAL.md#strings-and-bells) can only fade.

- It uses the string and the body of `string`, with a bow that sticks to the string and slips off it, as in Elements by Mutable Instruments.
- Its attack is part of the sound: a slow one scratches and swells, a fast one bites.
- One control for how hard the bow presses, from airy, through a clear tone, to rough. `structure`, `brightness`, `damping` and `position` mean the same as on the others.
- With [`glide`](MANUAL.md#glide) and `vib`, it plays lines that a plucked string can't.

**In the way:** a bow can jump to another octave, or not get the string going at all, when it presses too hard or too softly for the note. It has to follow the pitch.

**To decide:** its name, such as `bowed`, and whether each note bows a new string, or one goes on from note to note.

## 6. Filtered echoes

One effect that goes from separate echoes to a dense space, and gets darker and dirtier each time around, up to a drone. It takes after three of Make Noise's: the delay and filter of Bruxa and Strega, and Plexiphon, which is between an echo and a reverb. In Strudel's delay, nothing happens inside the loop, so its echoes only get quieter, and the size of its reverb can't change while it rings. The [shimmer](MANUAL.md#shimmer) can do that, but it only gets softer and higher, and has no echoes.

- Several echoes at once, which feed each other through filters.
- The main control sets how many of them there are and how much they feed each other: from a few echoes, through a blur, to a room.
- The time is that of the echoes, or the size of the room, and can move at any moment.
- The sound of a cheap delay chip, which stretches a small memory for longer times, so they get duller and noisier.
- What builds up saturates, and a limiter keeps it from getting out of hand.
- Moving the time bends the pitch of the echoes, as on a tape.
- About six controls: how much of it you hear, how dense it is, the time, the decay, the filter, and how much the loop absorbs.
- For tracks and for the whole mix, like the other effects. The delay line, the hiss and the saturation of the tape and the limiter of the grains can be used again.

**Apart from the grains and the shimmer:** the grains cut the sound into pieces and play them elsewhere, and the shimmer is a clean reverb that changes the pitch of its tail. This does neither: it goes from echoes to a room, and wears out on the way. So it gets no freeze, pitch shifting or reverse, the grains get no more of a delay than they have, and the shimmer gets no filter or dirt. A single echo that wears out isn't enough reason for it, since `grainfeedback` with `grainwear` comes close to that.

Make Noise doesn't publish how these work, so this can only go for their character, by ear.

**To decide:** its name and those of its controls, and whether the time is in cycles, in seconds, or both.

## 7. Sound on sound

A loop that new sound is added to, for building up a track out of its own past, after Make Noise's Morphagene. The [grains](MANUAL.md#grains) do most of what it does already, but they only have the last 10 seconds, or a recording that stands still while it is frozen.

- The loop lasts a number of cycles and stays on the beat.
- A control sets how much of the old sound stays each time around: at 1 everything piles up, below that the oldest layers fade.
- The grains play from the loop, so their size, pitch, place and wear work on it.
- It needs more memory than the grains have now, for loops of 4 or 8 cycles.

**To decide:** whether it is a part of the grains or an effect of its own that comes before them, and how to clear it.

## 8. Loops that mutate

A random loop that slowly changes, as on a Turing Machine or Marbles: the melody stays recognizable, and now and then one of its notes is another. Strudel can repeat a piece of randomness with `ribbon`, but that is either the same forever or all new.

```js
n(irand(8).segment(8).mutate(0.1)).scale('C:minor').s('modal')
```

- The number is how likely each step is to change, each time around. At 0 the loop stays as it is, and at 1 it is new every time.
- It works on any pattern that differs from cycle to cycle, not only on random ones: a step that changes takes what the pattern has there in the current cycle, and keeps it until it changes again.
- It follows from the time alone, like the rest of Strudel, so the same cycle always plays the same.
- With a knob on it, a melody can drift until you like it, and then stay.

**In the way:** which steps have changed depends on the number, so turning it down to 0 would go back to the first loop instead of holding the one you hear. To hold it, it has to remember what it played, which patterns don't do.

**To decide:** how to hold a loop, how to loop more than one cycle, and which file it goes in, as it would be the first function for patterns that isn't about the mixer or the grains.

## 9. Chaos

Movement between an LFO and randomness, from two strange attractors: paths that keep going around without ever repeating. Each has three outputs that belong together, so settings that follow them move as one, but never the same way twice. Several `perlin` have nothing to do with each other.

- **Lorenz** circles on one side for a while, and flips to the other at a moment you can't predict.
- **Rössler** goes around evenly, and its third output is quiet until it suddenly jumps, which suits accents.
- They are signals from 0 to 1, like `sine` and `perlin`, that go around about once per cycle. So `slow`, `range`, `segment` and `perGrain` work on them, and in `master` they move the effects all the time.
- The path is worked out ahead, for a few hundred cycles, and then starts over. So the same cycle always plays the same, as with the rest of Strudel.

A prototype of Lorenz in plain Strudel code sounded clearly better than three `perlin` on the filter, its resonance and the panning.

**Limits:** each note takes its value when it starts, so a long note doesn't move. For that, it would have to be a shape of `lfo({...})`, which runs in the audio thread. There is no control for how chaotic it is, as the path would jump each time that changes.

**To decide:** the names of the outputs, and which file it goes in, together with [`mutate`](#8-loops-that-mutate).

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

- **Drums that ring in tune.** The resonators of [strings and bells](MANUAL.md#strings-and-bells) as an effect, struck by whatever plays on a track, as Rings does with the sound that goes into it.
  - **To decide:** where its notes come from, since those of a drum pattern choose the drum.
- **A crossfader between two scenes.** Move between them by hand instead of over a number of cycles: stop halfway, go back, or stay around the middle. The knobs would glide as they do in a [morph](MANUAL.md#morphing). Keys only move it in steps, so it needs a real fader, and comes after [MIDI controllers](#1-midi-controllers).
  - **To decide:** how to choose the two scenes, and at which point the mutes and solos change.
- **Sounds that play when a scene lands.** A crash or an impact that plays by itself on the drop, when a scene or a morph lands. The code declares the sound, as it does for a fill, and doesn't know what makes it play. It plays once, on the boundary where the change lands. It is a track like any other, so it can be muted, and has its own effects.
  - **To decide:** the name of the function, and which changes count: only scenes and morphs, or also revert, restore and mutes that land together. Without launch quantization, a scene lands at once, between two beats, so the sound may have to wait for the next one or stay out.

## Decided against

- **Track levels in the overlay** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#2-tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Chains of scenes written in the code.** The mixer is played, not programmed.
- **Fills that wait for a launch or the end of a morph.** Tapping Alt+F would mean something different while a change is waiting. Fills stay playable at any time, also during a morph.
