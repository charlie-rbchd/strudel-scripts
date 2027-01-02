# Roadmap

What may come next for the mixer and the effects, and what won't. Nothing here is built yet.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and in the dock.
- What Strudel does by itself stays as it is.

| #   | Feature                                     | Size   | Builds on  |
| --- | ------------------------------------------- | ------ | ---------- |
| 1   | [Knob motion](#1-knob-motion)               | Medium | Knobs      |
| 2   | [MIDI controllers](#2-midi-controllers)     | Large  |            |
| 3   | [More live settings](#3-more-live-settings) | Small  | Live knobs |
| 4   | [Faster grains](#4-faster-grains)           | Medium |            |

## 1. Knob motion

Record what you do with a knob, and have it go on by itself, as with the live recording of parameter locks on Elektron grooveboxes. So both hands are free for something else.

- Hold a key, turn a knob, by drag or by keys, and let go. The movement then loops over a number of cycles, in time with the music.
- It works for any knob that the code declares, and nothing about it is in the code.
- Several knobs can move at once, each with a loop of its own.
- The dock shows which knobs move by themselves.

**To decide:** the key, how long a loop is, whether scenes store the movement, and what ends it: touching the knob, a scene that lands, or both.

## 2. MIDI controllers

Play the mixer from hardware: dials for knobs, pads for mutes, solos, scenes and fills.

- A learn mode: select a knob, move a dial, done. The same for pads.
- Assignments are saved per controller, and survive a page reload.
- Pads follow the mode and launch quantization, like the keyboard.
- Soft takeover: after a scene recall, a dial does nothing until it passes the knob's current value, so values don't jump.
- The keys of a MIDI keyboard play [`jam()`](MANUAL.md#jamming), with their velocity. The player and its recorder are ready for that (`src/jam/`).
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the dock. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 3. More live settings

More of what [follows a knob while a note rings](MANUAL.md#live-knobs).

- **The settings inside `env()`** come first: `attack`, `decay`, `sustain`, `release`, `depth` and `depthabs`. They can work as those of `lfo()` do, since Strudel has a parameter for each (`lfoTargets` in `src/mixer/live-targets.ts`). A first try worked for the depth, attack and sustain.
- **`tremolodepth`** has to move two parameters together, and Strudel only gives one of them a name.
- **`dry` and `busgain`** are plain volumes, but Strudel doesn't name their nodes.
- **`lpg`** could only get shorter, as the length of a note is set when it starts.
- **`tunescale`** already is a parameter of the pitch correction. A knob or a button would need a way to choose a scale by name.

**To decide:** whether `env()` on the [effects of a track](MANUAL.md#modulation) follows knobs as well. Those have envelopes of their own (`src/effects/modulate.ts`).

## 4. Faster grains

Make [`grains`](MANUAL.md#grains) and [`looper`](MANUAL.md#looper) take less of the processor, for sets with many of them, without changing how they sound.

On an Apple M4, one track takes about this much of a processor core, measured outside the browser:

| Settings                        | Of a core |
| ------------------------------- | --------- |
| `looper` alone                  | 0.9%      |
| `grains` as they are, 4 at once | 1.1%      |
| 16 grains at once               | 2.4%      |
| 30 at once, which is the most   | 3.9%      |
| 30, frozen, with `loopwear`     | 4.7%      |

- **Each grain adds about 0.1%,** so what it does for each sample counts most: reading the tape, its envelope and its level (`render` in `src/effects/grains.ts`).
- **The rest, about 0.7%,** is there for any sound, also with few grains.
- **The sound has to stay the same.** So first record what the engine puts out for many settings, and compare each step with that. It has about 540 lines that depend on each other, which is why it was left alone so far.

**To decide:** whether it is worth it, by how much of the audio thread a real set takes.

## Decided against

- **Track levels in the dock** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Fills that wait for a launch or the end of a morph.** Tapping Alt+F would mean something different while a change is waiting. Fills stay playable at any time, also during a morph.
- **Changing [`fxorder`](MANUAL.md#order) without any dip.** The new order runs one block (2.7 ms) behind the old one while they fade over, so some steady tones get quieter for about 12 ms. The only other way found takes the effect that moves out for at least 15 ms, and the sound would pass without its filter.
- **A sampler of our own for [takes](MANUAL.md#takes).** Strudel keeps each sound that it loaded until the page is reloaded, also a take that was replaced: about 1.5 MB for 4 cycles of the live input, and 3 MB for tracks. Avoiding that means building again what its sampler does, such as `speed`, `begin` and `chop`.
