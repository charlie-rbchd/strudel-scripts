# Roadmap

What may come next for the mixer, and what won't. Nothing here is built yet.

**Guiding rules**

- What shapes the sound belongs in the code. The mixer plays what the code declares (tracks, knobs, fills), and doesn't add sound settings that can't be seen there.
- Code never addresses the mixer. A pattern declares its knobs and fills without knowing what plays them, and everything the mixer does with them is on the keyboard and in the dock.
- What Strudel does by itself stays as it is.

| #   | Feature                                           | Size   | Builds on |
| --- | ------------------------------------------------- | ------ | --------- |
| 1   | [Knob motion](#1-knob-motion)                     | Medium | Knobs     |
| 2   | [MIDI controllers](#2-midi-controllers)           | Large  |           |
| 3   | [Recording every track](#3-recording-every-track) | Medium | Recording |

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
- The keys of a MIDI keyboard play [`played()`](MANUAL.md#playing-it-yourself), with their velocity. The player and its recorder are ready for that (`src/played/`).
- Later: light the pads to show what is muted, queued or active.

**In Strudel:** `midin()` already gives the value of a dial to a pattern, but it would bypass the mixer's knobs, and so scenes, revert and the dock. The mixer needs to listen to the controller itself, and can call the same actions as the keyboard (`src/mixer/actions.ts`). The browser asks for permission first, and not every browser supports MIDI.

**To decide:** which controller to design for first, and whether knobs without an assignment are filled in automatically, in display order.

## 3. Recording every track

A file for each track from one performance, to mix it afterwards, as Elektron Overbridge does. For now, a [recording](MANUAL.md#recording) is of the whole mix, and a single track has to be soloed first.

- Alt+Shift+C starts it, and Alt+C goes on recording only the mix. So it is chosen each time, and there is no setting to forget. The mode line tells which one is running.
- Alt+C stops either one, and deleting and undoing work as they do now.
- Each track is recorded as you hear it, with its mutes, knobs, reverb and delay. The mix is always there too, as the effects in `master` are only in that one.
- All files are as long as the mix, so they line up. A track that is added halfway starts with silence, and one that never played gets no file.

**In the way:** every file takes as much room as the mix, about 1.4 GB an hour. Each track is also captured on its own, so what that costs has to be measured first: dropouts would be worse than no separate tracks.

**To decide:** how to save them. Several downloads at once may need a permission, and a zip has to be unpacked. Asking for a folder to write them to looks best, where the browser can do that.

## Decided against

- **Track levels in the dock** (a meter and a volume per track). A volume set in the mixer isn't reflected in the code. Use a knob instead: `.gain(knob('bass.gain', 0.8, 0, 1))`.
- **Recognizing unnamed and renamed tracks by their code**, so that they keep their mutes and scenes. It took a lot of code, and naming a track already solves it. [How tracks are named](MANUAL.md#tracks) is the expected behavior.
- **Code changes that wait for the launch boundary.** They would change what evaluating does in Strudel.
- **Fills that wait for a launch or the end of a morph.** Tapping Alt+F would mean something different while a change is waiting. Fills stay playable at any time, also during a morph.
