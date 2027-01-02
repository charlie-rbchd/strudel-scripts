# Changelog

What changed in each version, for those who use the features. To update, replace the number after `@` in the lines of your [prebake](README.md#install). Only when the first number goes up, such as from 1 to 2, do you have to change your code.

## 5.4.0 (2027-01-01)

Play a track on the letters of your keyboard, and record it into the code.

**Jamming**

- **`jam()`** is a track that you play yourself. Press Alt+J, and the letters are a piano for any sound, with the effects that you give it. It needs the mixer. See [Jamming](MANUAL.md#jamming).
- **Recording:** R records live, around a loop that you hear while you add to it, and Shift+R records by step. What you played is written into the code as notes, in place of `jam()`. See [Recording what you play](MANUAL.md#recording-what-you-play).

**Playing the mixer**

- **The help** of Alt+/ has two columns over the full width, so that more of it fits.
- **Keys that repeat:** hold - or = to change a length, and \[ or \] to go through the scenes of a chain.

## 5.3.0 (2027-01-01)

A dirty filter that sings, and a mode line that takes clicks.

**Effects**

- **Diode:** `diode` is a dirty filter that sings at the top of its resonance, for basses, and for a kick when a short click strikes it. It works on a track and in `master`. See [Brine](MANUAL.md#brine), which is its name now.

**Playing the mixer**

- **Settings with the mouse:** click the mode to switch it, and the fill grid or launch quantization to choose another one. Launch quantization now also shows while it is off. See [Dock](MANUAL.md#dock).
- **Stopping with the mouse:** a click on a recording saves it, one on a take cancels it, and one on the microphone turns it off.

**Recipes**

- "Worn echoes" has more shape, and a knob for everything in its delay. Recipes are now named after what they do. See [Recipes](RECIPES.md).

## 5.2.0 (2027-01-01)

Scenes that follow each other, a crossfader between them, and a mixer that you can also play with the mouse.

**Scenes**

- **Chains:** with Alt+N, scenes play one after the other, each for as long as you want, and glide into the next one if you like. A chain is kept with the pattern, and goes into the file when you export the scenes. See [Chains](MANUAL.md#chains).
- **Crossfader:** the dock shows a morph as a fader, which you can take over by hand, or move by hand from the start. See [Crossfader](MANUAL.md#crossfader).
- **Sounds for a scene:** `perScene()` plays a track when a scene lands, such as a crash on the drop. See [Sounds for a scene](MANUAL.md#sounds-for-a-scene).

**Playing the mixer**

- **All knobs at once:** Alt+A turns the same knob of every track, such as all filters. See [Turning a knob on every track](MANUAL.md#turning-a-knob-on-every-track).
- **Tap instead of hold:** a letter such as Q or N stays on after a tap, for as long as you hold Alt. Holding it still works. See [Keyboard](MANUAL.md#keyboard).
- **With the mouse:** click a track to mute it, with Shift to solo it, and click a scene to go there. "chain" plays or pauses the chain, and ⟲ restores.
- **The mode line** tells what each key does in fewer words, always at the same place, and has the settings at the right. A message makes way for the next key that you press.
- **Deleting a recording:** after the tap on Alt+C that stops it, press Delete before you let go of Alt.

**Fixed**

- On a Mac, exporting and importing with E and I no longer leaves an accent in the code.

## 5.1.0 (2026-12-31)

Cables between tracks, movement for every effect, and notes that find their own rhythm.

**Effects**

- **Cables:** `fxbus` sends the finished sound of a track to a bus that any other track can play, so tracks can go through each other, or feed back. `fxbusgain`, or `fxbgain`, sets how much. See [Cables](MANUAL.md#cables).
- **Modulation:** Strudel's `lfo`, `env` and `bmod` also move the settings of these effects, on a track. In `master`, `lfo` and `bmod` do. See [Modulation](MANUAL.md#modulation).
- **Several settings in one string:** `haze(".5:.25:.7")` is `haze(.5).hazetime(.25).hazedecay(.7)`. See [Effects](MANUAL.md#effects).
- **Shorter names:** `grainfb`, `shimmerfb` and `looprec` are the same as `grainfeedback`, `shimmerfeedback` and `looprecord`.

**Patterns**

- **Lengths:** `lengths` gives each note a length of its own, and the next one starts when it ends. See [Lengths](MANUAL.md#lengths).
- **Branch:** `branch(3)` plays a melody and then three variations of it, each made from the one before. See [Branch](MANUAL.md#branch).
- **Trigs from other sounds:** `trigBy('drums')` plays the next note with each hit of another track, which needs the mixer, or with each tap on your microphone. See [Trigs from other sounds](MANUAL.md#trigs-from-other-sounds).

**Reference**

- All functions are in Strudel's reference panel, each with its range and an example.

**Recipes**

- The [recipes](RECIPES.md) now rebuild hardware: sequencers, voices, a dub desk and a tape system. The voice that plays all drums is gone.

## 5.0.0 (2026-12-31)

Drums that ring in tune, a filter that makes vowels, a chorus, and effects in any order.

**Change your code**, if you use one of these:

| Before                                        | Now                                                                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `inputLevel(200, 4000, 'log')`                | `levelOf('liveinput', 200, 4000, 'log')`, which is in `patterns.js`                                                    |
| `inputPitch("C:minor")`                       | `pitchOf('liveinput', "C:minor")`, which is in `patterns.js`                                                           |
| `lpg` in `synths.js`                          | `lpg` in `effects.js`. Only the file is another one.                                                                   |
| `djf` before the looper and the other effects | `djf` after them, on tracks and in `master`. So a loop no longer has it in it, unless you add `fxorder("djf:looper")`. |

**Effects**

- **Glow:** `glow` lets a sound strike a bar, a string or a chord that rings, so drums play notes. See [Glow](MANUAL.md#glow).
- **Peaks:** `peaks` is a stereo filter with two peaks on each side, which you can pull apart, up to vowels. See [Peaks](MANUAL.md#peaks).
- **Sway:** `sway` goes from a wide chorus to a vibrato. See [Sway](MANUAL.md#sway).
- **Order:** `fxorder("haze:peaks")` changes the order of the effects and the DJ filter, also while they play. See [Order](MANUAL.md#order).
- **Level:** `level` turns a track or the whole mix up or down after all of its effects, so it also fades out echoes and loops. See [Level](MANUAL.md#level).
- **Reels as an oscillator:** with `wt_` before its name, as in `s("wt_pads")`, a reel plays in tune, and `wt` goes through it. See [As an oscillator](MANUAL.md#as-an-oscillator).

**Patterns**

- **Tracks that move each other:** `levelOf('drums', 200, 4000)` follows how loud another track is, and moves any control. It needs the mixer. See [Following other sounds](MANUAL.md#following-other-sounds).

**Manual**

- There are new [recipes](RECIPES.md), for drums that thin out and for one voice that plays all drums.

## 4.0.0 (2026-12-30)

A looper that builds a track up in layers, and loops that you can keep, cut and take to a Morphagene.

**Change your code**, if you use `graintime`: it is now `graindelay`.

**Some keys moved**, so that their letters are easier to remember:

|                      | Now   | Before |
| -------------------- | ----- | ------ |
| Tracks 10-18         | Alt+X | Alt+T  |
| Takes                | Alt+T | Alt+V  |
| Live input           | Alt+M | Alt+L  |
| Looper, which is new | Alt+L |        |

**Effects**

- **Looper:** `looper` turns the sound of a track, or of the whole mix, into a loop that everything new is added to. `looprecord` and `loopclear` play it like a pedal, `looprounds` stops the recording by itself, and Alt+L and a digit undo the last layer. See [Looper](MANUAL.md#looper).
- **Reels:** a loop with a name, by `loopreel`, stays in your browser for all patterns, and is a sound too: `s("pads").loopAt(4).chop(8)`. See [Reels](MANUAL.md#reels).
- **Splices:** markers cut a reel into sounds with a number, such as `s("pads:2")`. Reels go to and from the Make Noise Morphagene as files, with their splices. See [Splices](MANUAL.md#splices).
- `grainseek` plays the grains from one place in the loop. See [With grains](MANUAL.md#with-grains).
- Grains can go back 40 seconds instead of 10.
- `grainfreeze` no longer freezes silence: it waits for a sound, and records it first.
- `grainwear` is now called `loopwear`, as it wears out the loop too. The old name still works.

**Mixer**

- **Buttons:** a knob with only two values is now a button, which you click, or press with Alt+K and its number. It lands on the beat with launch quantization, and in momentary mode it lasts for as long as you hold it. See [Buttons](MANUAL.md#buttons).
- The help is now at the right, in place of the knobs, so you see more of your code next to it.

**Live input**

- **Takes of your tracks:** while something is soloed, Alt+T and a digit record that instead of the live input, in stereo and with its effects. See [Takes](MANUAL.md#takes).

**Manual**

- There is a new file with [recipes](RECIPES.md), to start from.

## 3.3.0 (2026-12-30)

A new place for the mixer, and melodies that open, hold and follow themselves.

**Give your knobs their numbers again**, if you select them with Alt+K and a digit: you now choose which knob gets which number, instead of counting them in order. Select a knob, and press Alt+K, Shift and a digit. In the browser's console, `mixer.toggleOverlay` is now `mixer.cycleView`.

**Mixer**

- **The dock:** the mixer is now in a bar under your code, instead of on top of it. The knobs are under their track, and the scenes and the mode line are along the bottom. See [Dock](MANUAL.md#dock).
- Alt+H goes through three views: all of it, only the tracks, or nothing.
- The numbers of knobs belong to the pattern, and stay when the code changes. Alt+K, Delete and a digit clears one, and Delete twice clears all. See [Knobs](MANUAL.md#knobs).
- Hold Alt+\[ or Alt+\] to go on through the knobs.

**Patterns**

- `open` sets how many notes of its scale a melody has, from only the root to all of them. See [Open](MANUAL.md#open).
- `tie` joins equal notes that follow each other into one long note. See [Tie](MANUAL.md#tie).
- `trail` plays each note together with those before it, so a melody makes its own chords. See [Trail](MANUAL.md#trail).
- **Random LFOs:** the shapes `"steps"`, which is sample and hold, and `"drift"`, which glides. They work in `lfo`, and in controls such as `lpshape` and `tremoloshape`. See [Random LFOs](MANUAL.md#random-lfos).

**Manual**

- It is half as long, and has a new part on melodies that take [paths on a grid](RECIPES.md#snake). How the features work inside is now in [a file of its own](docs/internals.md).

## 3.2.0 (2026-12-28)

An oscillator that folds, a gate that plucks, and echoes that fall apart.

**Synths**

- **Complex oscillator:** the sound `complex` starts as a sine and gets brighter as you fold it with `warp`. A second oscillator bends the first (`cross`) and moves its folds (`crossfold`), and `selfmod` takes it from an edge to noise. See [Complex oscillator](MANUAL.md#complex-oscillator).
- `lpg` is a low-pass gate, which turns any sound into a pluck: the level and the brightness of each note close together. See [Low-pass gate](MANUAL.md#low-pass-gate).

**Effects**

- **Haze:** `haze` goes from a few echoes to a dense room, and wears out each time around, up to a drone. It works on tracks and on the whole mix. `hazedegrade` takes it from clean to warm to noisy, and `hazeself` lets the echoes influence themselves, so that a drone keeps moving. See [Haze](MANUAL.md#haze).
- **`wow` and `flutter` sound different.** They now turn as a tape machine does, never twice the same, and `flutter` no longer changes the level. `wow` goes much further at the same setting, so you may want to turn it down.
- `wowrate` and `flutterrate` set how fast they turn. See [Effects](MANUAL.md#effects).

## 3.1.0 (2026-12-28)

Patterns come back as you left them, loops that change bit by bit, and chaotic movement.

**Add a line to your prebake**, if you use `strum`: it moved from `synths.js` to the new `patterns.js`. See [Install](README.md#install).

**Patterns**

- A new feature: functions and signals for patterns, which work with any sound. To use it, add the line for `patterns.js` to your [prebake](README.md#install).
- `mutate` lets a loop change a step at a time, by itself or with a knob. See [Mutate](MANUAL.md#mutate).
- `lorenz` and `rossler` are chaotic signals: they go around like an LFO, but never the same way twice. See [Chaos](MANUAL.md#chaos).

**Mixer**

- **Picking up where you left off:** after a page reload, a pattern has its mutes, solos, the knobs you moved and its active scene again. See [Picking up where you left off](MANUAL.md#picking-up-where-you-left-off).
- Each pattern now has its own mutes and knobs. They no longer carry over when you open another one.
- Fixed: notes with live knobs could cause errors as they ended, after you opened another pattern.

**Strudel fixes**

- Notes with a filter, such as `lpf`, were silent now and then, which you heard most in fast ones. That no longer happens.

## 3.0.0 (2026-12-28)

New sounds that are plucked and struck, notes that slide, and a reverb that climbs.

**Change in your prebake**, if you use `dco`: its file is now `synths.js` instead of `dco.js`.

**Change in your code**, if you use `grains`:

| Before                              | Now                                                                                            |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| `.graintime(.25).graintimerand(.2)` | `.graintime(rand.range(.25, .45).perGrain())`                                                  |
| `.grainpitch(0).grainpitchrand(5)`  | `.grainpitch(rand.range(-5, 5).perGrain())`. It spreads evenly, where most used to stay close. |
| `.grainroom(.4)`                    | `.shimmer(.4).shimmerfeedback(0)`. Set the amount again by ear.                                |

**Synths**

- **Strings and bells:** the sounds `modal`, `string` and `sympathetic`, inspired by the Mutable Instruments Rings. `structure`, `brightness`, `damping` and `position` shape them. See [Strings and bells](MANUAL.md#strings-and-bells).
- `glide` makes a note slide from the one before it, on `dco` and the new sounds. See [Glide](MANUAL.md#glide).
- `strum` plays the notes of a chord one after the other, with any sound. See [Strum](MANUAL.md#strum).

**Effects**

- `shimmer` is a reverb that climbs an octave each time around, for tracks and for the whole mix. With `shimmerfeedback(0)`, it is a plain one. See [Shimmer](MANUAL.md#shimmer).
- `perGrain()` gives each grain a value of its own from any pattern, such as `.grainpitch("0 7 12".perGrain())`. See [A value for each grain](MANUAL.md#a-value-for-each-grain).
- Fixed: loud grains could still get too loud with `grains` turned up.

**Mixer**

- Fixed: Alt+\[ and Alt+\] go through the knobs in the order in which they are on screen.
- Fixed: Ctrl+Enter and Ctrl+. also work after you click a knob.

## 2.4.1 (2026-12-28)

**DCO**

- Fixed: the ramp and the pulse cancelled each other out, which took away most of the note itself when you used both. Now they add up. A `dco` with both is fuller and louder, by up to about 11 dB, so you may want to turn it down.

**Effects**

- Fixed: many grains at once, long ones and those with feedback were up to 16 dB louder than the sound they are made of. Now they stay close to it.

**Mixer**

- The text on the overlay can be read in all of Strudel's themes, and your code no longer shows through the scenes and the mode line.

## 2.4.0 (2026-12-27)

**Effects**

- A new feature: more effects, for tracks and for the whole mix. To use it, add the line for `effects.js` to your [prebake](README.md#install). See [Effects](MANUAL.md#effects).
- **An old tape:** `wow` and `flutter` bend the pitch, `wear` ages the sound, `dropout` loses it for a moment, and `hiss` adds noise.
- **Other speeds:** `tapespeed` plays what you just heard slower, faster or backwards. `stutter` repeats a bit of it, and `tapestop` slows it down until it stands still. See [Tape speed](MANUAL.md#tape-speed).
- **Grains:** `grains` plays small pieces of what came before, at another pitch, frozen, or spread into a cloud. See [Grains](MANUAL.md#grains).
- **In a fill,** they have the sound from before it to play, also the first time: `x.fill(x => x.tapespeed(-1))` plays the last cycle backwards.

**DCO**

- A new feature: the sound `dco` has a ramp, a pulse and a sub in one, with hard sync. To use it, add the line for `dco.js` to your [prebake](README.md#install). See [DCO](MANUAL.md#dco).

**Master effects**

- **Fills.** `master(x => x.fill(x => x.stutter(16)))` works as on a track, and the mode line shows it.
- `crush`, `coarse` and all of the new effects also work in `master`.

**Mixer**

- **Knobs stack along the side,** up to five wide, with the first ones at the bottom, so that they cover less of your code. They only go wider when they don't fit.
- **More controls follow knobs at once:** `pwsweep`, `wtdepth`, `wtdc`, `warpdepth`, `warpdc`, `phasersweep`, and the knobs in `lfo()`.
- The manual shows how [scenes can change what plays](MANUAL.md#scenes-that-change-what-plays).

**Strudel fixes**

- Fixed: hydra kept drawing at the old size after you resized the window.

## 2.3.0 (2026-12-27)

**Master effects**

- A new feature: `master(x => x.compressor("-20:4").limit(-1))` puts effects on the whole mix, after all your tracks. There are filters, distortion, a compressor, a DJ filter, and a limiter that keeps the mix from clipping. Knobs and patterns move them, and recordings have them too. To use it, add the line for `master.js` to your [prebake](README.md#install). See [Master effects](MANUAL.md#master-effects).

**Mixer**

- **Fills made from the track.** `fill` and `fillAdd` also take a function: `.fill(x => x.ply(2))` plays every note twice.
- **Fills that take turns.** With `.perFill()`, a pattern such as `<2 4 8>` moves on with each fill, and with each cycle of a fill you hold. See [Fills that take turns](MANUAL.md#fills-that-take-turns).
- **Preparing changes** is a key instead of a mode. Hold Alt, press P and then what you want to change, and it all lands together when you release Alt. It works in both modes, and Alt+Tab now switches between those two. See [Preparing changes](MANUAL.md#preparing-changes).
- **Alt+B and Alt+G** show all their settings while you go through them, and only apply the one you stop at, when you release Alt.
- **Another morph during a morph** takes over at once, also with launch quantization, and ends when the first one would have. So the drop stays where it was.
- The manual tells [which change wins](MANUAL.md#which-change-wins) when several are waiting.
- The help is shorter to read, and the live input is on the left of the recording on the mode line.
- Removed: prepared mode, and with it `mixer.setMode('prepared')`.
- Fixed: fills stopped for a while when you chose a coarser fill grid while playing.

## 2.2.0 (2026-12-26)

**Mixer**

- **Recording.** Alt+C records everything you hear to a WAV file, for up to almost 3 hours at 48 kHz. A crash or a reload only loses the last few seconds. Alt+C then Delete stops without saving. See [Recording](MANUAL.md#recording).
- **Undo.** Alt+Z undoes your very last change, whether to a scene or a take, or a recording you deleted. Pressing it again does nothing.
- Removed: the keys Alt+I, Alt+P and Alt+M for the modes. Alt+Tab goes through them.
- Removed: `mixer.setShotLen`. A one-shot fill always lasts one slot of the fill grid.

**Live input**

- **Takes.** Alt+V and a digit records your voice in time with the pattern, and `s("take1")` plays it like any sample. The pitch controls work on it, so you can change the chords after you sang. See [Takes](MANUAL.md#takes).
- **Your voice moves other sounds.** `inputLevel` follows how loud you sing, and `inputPitch` the note. See [Input as a control](MANUAL.md#input-as-a-control).
- **Vocoder.** `.vocoder(16)` makes any sound say what you say. See [Vocoder](MANUAL.md#vocoder).
- The note on the mode line stays still while you don't sing.
- Fixed: the pitch of low voices was sometimes mistaken for a higher one.

**Strudel fixes**

- A new feature, for clear bugs in Strudel itself. The first fix is for notes of `pulse` and a few other sounds that sometimes go missing. To use it, add the line for `strudel-fixes.js` to your [prebake](README.md#install).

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
