# Changelog

What changed in each version, for those who use the features. To update, replace the number after `@` in the lines of your [prebake](README.md#install). Only when the first number goes up, such as from 1 to 2, do you have to change your code.

## 2.1.0 (2026-12-26)

**Mixer**

- **Morphs.** Alt+W and a digit glides the knobs to a scene over a number of cycles, and its mutes and solos come at the end. Alt+W then R glides back to the active scene, and with Shift to what you had before. See [Morphing](MANUAL.md#morphing).
- **Scenes in momentary mode** last while you hold the digit. This changes what recalling a scene does in that mode. Morphs work the same way.
- **Export and import.** Alt+Q then E saves the scenes of a pattern to a file, and Alt+Q then I loads one.
- **Undo.** Alt+Z also undoes storing a scene over another one, and importing.
- **Restore.** Alt+Shift+R also brings back the scene that was active, so it returns to the previous scene. Before, saving after it wrote over the other scene.
- Fixed: long notes with live knobs on their envelopes made moving a knob very heavy, which could choke the audio.

## 2.0.1 (2026-12-26)

**Vim clipboard**

- Fixed: it now works like `set clipboard=unnamedplus` in all cases. Named registers stay separate, and `p` also pastes what you copied without leaving the window.

## 2.0.0 (2026-12-26)

The live input is now a feature of its own, which also works without the mixer.

**Change in your code**, if you use the live input:

| Before                          | Now                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------ |
| Part of `mixer.js`              | Add the line for `live-input.js` to your [prebake](README.md#install)          |
| `mixer.liveInput`               | `liveInput`                                                                    |
| `.autotune(1)`                  | `.tuneamount(1)`. Next to `note` or `tunescale` you can leave it out           |
| `.autotune(1).note("c3")`       | `.note("c3")`                                                                  |
| `.note("c3")`, not corrected    | `.note("c3").tuneamount(0)`                                                    |
| `.tunegate(-50)`, on each track | `liveInput.setGate(-50)` in the console, once for all tracks. It is remembered |

The gate now comes before the boost, so its level may need setting again. It no longer leaves out typing.

**Live input**

- `tunedrift` lets the notes of a chord stray from each other, like several singers.
- The mode line of the mixer shows the note you sing, and the one it is corrected to.
- It remembers the device you chose.
- Chords take much less of the processor.

## 1.1.0 (2026-12-26)

**Live input**

- **Pitch correction,** from subtle to robotic: to a scale with `tunescale`, or to a melody or chords with `note`. See [Pitch and formants](MANUAL.md#pitch-and-formants) for all the controls.
- **Harmonies** in the scale with `tuneharmony`, and other voices with `tunetranspose` and `formant`.
- A boost for quiet microphones, and a gate.
- Tracks with the live input no longer cut each other off.
- Fixed: its notes end at their end, instead of going on until the next one.

**Mixer**

- Knobs can move in steps: `knob('pitch', 0, -12, 12, 1)`.
- Fixed: a knob could stay stuck to the mouse after you let go.

## 1.0.0 (2026-12-25)

The first version: the performance mixer with its live input, the Vim clipboard and the theme.
