# Manual

Each feature works on its own. The [README](README.md) tells how to install them, [recipes](RECIPES.md) has things to make with them, and [internals](docs/internals.md) tells how they work inside.

| Feature | File | What it does |
| --- | --- | --- |
| [Performance mixer](#performance-mixer) | `mixer.js` | Mutes, solos, scenes, fills and knobs, from the keyboard and on screen |
| [Master effects](#master-effects) | `master.js` | Effects on the whole mix, such as a compressor, a limiter or one filter over everything |
| [Effects](#effects) | `effects.js` | Worn tape, tape speed, repeats, layered loops, grains, drums that ring in tune, filters, echoes that wear out and a reverb that climbs |
| [Synths](#synths) | `synths.js` | Two oscillators, strings and bells, and notes that slide |
| [Patterns](#patterns) | `patterns.js` | Strummed chords, melodies that change bit by bit, movement that never repeats, tracks that move each other, and notes that you play on your keyboard |
| [Live input](#live-input) | `live-input.js` | Your microphone as a sound: pitch correction, harmonies, takes and a vocoder |
| [Vim clipboard](#vim-clipboard) | `vim-clipboard.js` | The system clipboard in Strudel's Vim mode |
| [Theme](#theme) | `theme.js` | A red cursor, and a clearer active line |
| [Strudel fixes](#strudel-fixes) | `strudel-fixes.js` | Fixes for bugs in Strudel itself |

**In Strudel:** all functions here are also in its reference panel, each with its range and an example. Search for one, or choose `strudel-scripts` above the list. If the panel is open while the page loads, they show up as soon as you search.

Product names belong to their owners. This project isn't affiliated with or endorsed by any of them.

## Performance mixer

Mutes, solos, scenes, fills and knobs in the style of Elektron grooveboxes, played from the keyboard and shown on screen.

### Quick start

```js
bass: note("c2 eb2 g2").s("sawtooth")
  .lpf(knob('bass.lpf', 800, 100, 5000, 'log'))
  .fill(note("c2*8"))

hats: s("hh*8").fillAdd(s("hh*16").gain(0.6))
```

Evaluate it, then hold Alt and press 1 to mute `bass`, or tap F to play the fills. Hold Alt and `/` to see every shortcut.

### Tracks

Every `$:` or `name:` in your code is a track, numbered in order of appearance.

| In the code | Track | |
| --- | --- | --- |
| `bass:` | `bass` | |
| `$bass:` | `$bass` | Another track than `bass` |
| `$:` | `$0`, `$1`, ... | Numbered in order |
| `_bass:` or `bass_:` | `bass` | Starts muted |
| `S$bass:` | `$bass` | Starts soloed |

- **Name your tracks.** Mutes, solos and scenes belong to the name, not to the code. When you add or move a `$:`, the numbers below it shift, and so does what belongs to them.
- **Markers** (`_` and `S$`) only count when they change, so what you muted by hand stays as it is when you evaluate again.
- **Errors.** When your code has an error, the previous code goes on, and the mixer with it.
- **Orbits.** Each track gets an orbit of its own, and so its own reverb and delay, unless it sets `.orbit(n)`.
- **Ducking.** A muted kick doesn't duck the other tracks.

### Functions

| Function | What it does |
| --- | --- |
| `knob(name, def, min, max, curve)` | A knob, for any control. `min` is 0 unless you set it, and `max` twice `def`. `curve` is `'lin'` or `'log'`, or the size of its steps: `knob('pitch', 0, -12, 12, 1)`. With only two values, it is a [button](#buttons): `knob('hold', 0, 0, 1, 1)`. |
| `knobLink(leader, min, max, curve, label)` | Follows the knob `leader`, in a range of its own. With `min` above `max`, it goes the other way. |
| `.fill(alt)` | Plays `alt` instead of the track during a [fill](#fills). It is a pattern, or a function of the track: `.fill(x => x.ply(2))`. |
| `.fillAdd(extra)` | Plays `extra` on top during a fill: `.fillAdd(x => x.add(note(12)))` |
| `.fillSet(locks)` | Sets controls during a fill: `.fillSet(lpf(5000))` |
| `.perFill()` | Moves a pattern on with each fill, see [below](#fills-that-take-turns) |

A fill gets what comes before it in the code, and what comes after it applies to both.

### Keyboard

Hold Alt for all of them.

| Keys | Think of | Action |
| --- | --- | --- |
| 1-9 | | Mute a track. With Shift, solo it. A click on its name does the same. |
| X, then 1-9 | X is ten in Roman numbers | The same for tracks 10-18 |
| 0 | | Clear all mutes. With Shift, all solos. |
| . | | Mute everything |
| Q, then 1-9 | | Go to a [scene](#scenes). With Shift, store it. E exports the scenes of the pattern and its chain to a file, and I imports them. |
| W, then 1-9 | | [Morph](#morphing) to a scene. R morphs back to the active one. - and = set how long it takes, or that you move it [by hand](#crossfader). |
| N, then 1-9 | next | Make a [chain](#chains) of scenes, or change it. Enter plays it and . pauses it, and \[ and \] select one of its scenes. With Shift, glide into the scene. - and = set how long the next one lasts. |
| R | revert | Revert to the active scene. With Shift, go back to what you had before the last scene, revert or morph, as with a click on ⟲. |
| S | save | Save what you hear into the active scene |
| F | fill | Tap for one [fill](#fills), hold for as long as you hold it |
| G | grid | Choose the fill grid |
| \[ and \] | | Select the previous or next knob, or the [fader](#crossfader) |
| K, then 1-9 | knob | Select the knob with that number, or press it if it is a [button](#buttons). With Shift, give the number to the selected knob. |
| A, with - or = | all | Turn the same knob of [every track](#turning-a-knob-on-every-track), also with a drag |
| - and = | | Turn the selected knob. Ctrl makes the steps fine. |
| Backspace | | Put the selected knob back to its saved value |
| P | prepare | [Prepare](#preparing-changes) several changes, which land when you release Alt |
| B | beat | Choose the [launch quantization](#launch-quantization) |
| Tab | | Switch between immediate and momentary [mode](#modes) |
| Esc | | Cancel what is waiting, and stop a morph |
| Z | as in Cmd+Z | Undo the last change to the scenes, the [chain](#chains), the [takes](#takes) or the [splices](#splices), or save a [recording](#recording) that you just deleted |
| C | capture | Start or stop [recording](#recording). With Shift, each track gets a file too. |
| H | hide | Show only the tracks, hide the [dock](#dock), or show all of it |
| J | jam | Play [`jam()`](#jamming) with the letters, until you press it again |
| M | microphone | Turn the [live input](#live-input) on or off |
| T, then 1-9 | take | Record a [take](#takes) |
| L, then 1-9 | looper | Undo the last layer of a track's [loop](#looper), or with 0 of the one in `master`. With Shift, start a [splice](#splices). E exports the [reels](#reels), and I imports them. |
| / | | Show all shortcuts |

**Letters that change what the other keys do,** such as Q or N, work in two ways:

- **Hold it** for as long as you need it.
- **Tap it,** and it stays on while you hold Alt. Letting go of Alt ends it, and so does the same letter again. Another letter takes over from it. The mode line shows which one is on.

F only works by holding, as a tap is a fill of its own. C stays on after the tap that stops a recording.

**To clear a number,** tap or hold its letter, press Delete and then the digit: Q for scenes, K for knobs and T for takes. Delete twice clears all of them.

**Three of these do something else in Strudel.** There, Alt+. stops the music, and Alt+Q and Alt+W jump to the previous and next `$` in the code. With the mixer, use Ctrl+. to stop.

#### Modes

- **Immediate.** What you press stays.
- **Momentary.** A mute, a solo, a scene, a [button](#buttons) or a turn of [all knobs](#turning-a-knob-on-every-track) lasts for as long as you hold its key. With several tracks, the first one decides whether they are muted or opened.

#### Preparing changes

To change several things at the same moment, hold Alt, press P, and then the changes: P, 1, 3, X, 2 changes tracks 1, 3 and 11 when you release Alt. It works for mutes, solos, buttons, scenes, morphs, revert and restore, in both modes. Esc cancels them.

#### Launch quantization

With Alt+B, changes wait for the next multiple of 1, 2, 4 or 8 cycles. Hold Alt and press B until you are at the one you want, or click "launch" in the [dock](#dock) and then the one you want.

- **What waits.** Mutes, solos, [buttons](#buttons), scenes, revert and restore, with the knobs that they bring. They show a dashed outline, and the mode line counts down. Pressing a track again takes its change back.
- **What doesn't.** Turning a knob, saving, storing, fills, the console, and everything in momentary mode but the jump back of [all knobs](#turning-a-knob-on-every-track).
- **Press a bit early.** Strudel plans notes up to 0.3 seconds ahead, so a change just before the boundary waits for the next one.

#### Which change wins

The last one. A scene, a revert, a restore or a [morph](#morphing) replaces everything that waits, while a mute, a solo or a knob only changes its own track or value. So you can go to a scene and mute one more track, and both land together.

A morph that is under way goes on when you mute a track or turn a knob, and ends when you go to a scene. Another morph takes over from it at once.

Only one thing at a time goes from scene to scene: a morph, the [fader](#crossfader) or a [chain](#chains). Starting one ends the other.

### Scenes

A scene holds the mutes, solos and knobs of a pattern. There are nine for each pattern, in your browser.

- **To go to a scene,** press Alt+Q and its digit, or click its number in the dock.
- **The active scene** is what the dock compares with: dots mark tracks that differ, and an amber ring marks knobs. Alt+R goes back to it, and Alt+S saves into it.
- **To move them** to another browser, or keep them safe, export them with Alt+Q then E. The file has the [chain](#chains) as well. Importing replaces the scenes and the chain of the open pattern.

#### Picking up where you left off

What you hear is kept for each pattern, also without storing it. After a page reload, or when you open the pattern again, its mutes, solos, knobs and active scene are as you left them. Knobs that you didn't move follow the code.

A new tab starts as a new pattern. Open yours from Strudel's patterns panel to get its scenes.

#### Scenes that change what plays

A knob can choose between patterns, and a scene stores knobs. So one knob that several tracks share gives a song its parts:

```js
bass: pick([note("c2*4"), note("c2*8")], knob('part', 0, 0, 1, 1)).s("sawtooth")
lead: pick([silence, note("c4 eb4 g4 bb4")], knob('part', 0, 0, 1, 1)).s("square")
```

Store a scene with `part` at 0 and another at 1. The last `1` makes the knob move in whole steps, so here it is a [button](#buttons).

#### Morphing

Alt+W then a digit goes to a scene over a number of cycles, for a build-up: the knobs glide, and the mutes and solos land at the end, as the drop.

- **Length.** 4 cycles, until you change it with W and then - and =, from 1 to 64. Below 1, you move it [by hand](#crossfader).
- **It ends on the beat,** and starts there too with launch quantization.
- **You can go on playing.** What you change by hand stays, also after the end. Another morph takes over without stopping the knobs, and keeps the time of the drop.
- **Ending it early.** Esc stops the knobs where they are, and Alt+Shift+R goes back to before the morph.
- **In momentary mode,** it lasts for as long as you hold the digit, and letting go brings back at once what you had.

#### Crossfader

The dock shows a morph as a fader between two scenes. Drag it, and the clock lets go of it, so it is yours.

To move it by hand from the start, hold Alt+W and press - until it says "by hand". Then a digit puts up a fader from what you hear to that scene:

- **To move it,** drag it, with Shift for fine steps, or use - and =. It is selected as it comes up, and \[ and \] go back to the knobs.
- **The knobs** move with it, and the mutes and solos change when you get to an end. With [launch quantization](#launch-quantization), they land on the beat.
- **A muted track can't fade in,** as its mute only changes at the end. Give it a knob for its [`level`](#level) instead.
- **It stays,** so you can go back and forth, until you go to a scene, start a morph or press Esc. Esc leaves the knobs where they are, and Alt+Shift+R goes back to before the fader.
- **What you change by hand** is yours. A knob that you turn no longer follows the fader.
- **In momentary mode,** it stays as well.
- **All knobs that differ move.** To leave one out, give it the same value in both scenes.

To try it, store this in scene 1. Then turn `kick.level` down and the others up, and store that in scene 2:

```js
kick: s("sbd*4").decay(.3).gain(.7).level(knob('kick.level', 1, 0, 1))
hats: s("white*16").decay(.04).sustain(0).hpf(6000).gain(.4).grains(knob('hats.grains', 0, 0, 1)).grainsize(.2).grainpitch(-12)
bass: note("c2 c2 [~ c3] eb2").s("sawtooth").lpf(knob('bass.lpf', 300, 100, 5000, 'log')).haze(knob('bass.haze', 0, 0, 1))
```

#### Chains

A chain plays scenes one after the other, and around, so that both hands are free for the knobs. To make one, hold Alt+N, press the scenes in order, such as 1, 2, 2, 4, and then Enter to play it.

These keys work with Alt+N, held or tapped, also while it plays. A selected scene is inverted in the dock.

| Key | At the end of the chain | With a scene selected |
| --- | --- | --- |
| 1-9 | Add that scene. With Shift, glide into it. | The same, after the selected one |
| - and = | How long the next one lasts, from 1 to 64 cycles | How long this one lasts |
| Shift, on its own | | Glide into this one, or not |
| Delete | Take the last one out. Hold it for all of them. | Take this one out |
| Enter | Play, from where it was paused | Play from this one |
| . | Pause | Pause |
| \[ and \], or 0 | Select the previous, the next or the first one | After the last one, \] is back at the end |

What you change counts when N is off again, or with Enter and the dot. Alt+Z then undoes all of it at once.

- **When scenes start.** The first one starts on the next cycle, or on the next boundary with [launch quantization](#launch-quantization). So does one that you go to with Enter or a click, and it always has its whole turn.
- **A glide** starts before the turn of its scene, to be there as it begins. It takes as long as a [morph](#morphing), or 4 cycles when those are by hand, and never longer than the scene before it lasts.
- **You can go on playing.** What you change by hand stays until another scene starts. The same scene twice in a row only lasts longer.
- **When you pause it,** also with a click on the word "chain", you stay in its scene, and it goes on later with the cycles that were left. Another scene or a morph pauses it too, but Esc doesn't. In momentary mode, a scene that you hold only covers it.
- **When the music stops,** it goes back to its first scene. After a page reload too, and then it starts with the music, unless it was paused.
- **It is kept** with the pattern, with 8 scenes at most. One that you clear has no turn for as long as it is empty.

The dock shows the chain when there is no fader, and dims it while it is paused. Longer scenes are wider, the one that plays fills up, and a dashed one is where you go next. ↗ is one that it glides into.

#### Sounds for a scene

With `.perScene()`, a track plays when a scene lands, and is silent the rest of the time. It suits a crash on the drop:

```js
crash: s("cr").perScene()
// two sounds in turn
impact: s("<sbd [white*4]>").decay(.5).perScene()
```

It plays one cycle of the pattern, from where the scene lands. As with [`perFill`](#fills-that-take-turns), the first scene plays its first cycle and the next one its second, and it starts over when playback stops.

- **What plays it:** everything that brings a whole mix at once. That is going to a scene, also when you are in it already, the end of a [morph](#morphing), each scene of a [chain](#chains), a revert and a restore.
- **What doesn't:** mutes and knobs on their own, the [fader](#crossfader), as that gets there bit by bit, a scene that you hold in momentary mode, and one that a chain repeats, as that only makes it longer.
- **When:** exactly where a morph, a chain or a change with [launch quantization](#launch-quantization) lands. Anything else lands at once, and so does the sound, on the beat or not.
- **It is a track like any other,** with its own mutes, knobs and effects. If the scene mutes it, it stays silent.
- **Several scenes in a cycle:** the latest one cuts off what is still to come of the one before.

### Fills

A fill plays on every track that has a `.fill`, `.fillAdd` or `.fillSet`, and on [`master`](#master-effects).

- **Tap** Alt+F for one slot of the grid, or **hold** it for as long as you like. It starts and ends on the grid, which is a cycle, 1/4, 1/8 or 1/16.
- **Tap a bit early:** a slot is decided 0.2 to 0.35 seconds before you hear it.
- **A single value can have one too:** `lpf("500".fill("5000"))` changes the filter, and nothing else.
- **Notes that ring** when a fill starts go on.

#### Fills that take turns

Strudel's `<a b>` moves on with each cycle, so what you get in a fill depends on when you tap. With `.perFill()`, it moves on with each fill, and with each cycle of one that you hold:

```js
// a roll of 2, then one of 4
hats: s("hh*8").fill(x => x.ply("<2 4>".perFill()))
// two fills in turn
bass: note("c2*4").s("sawtooth").fill(cat(note("c2*8"), note("c3 g2")).s("sawtooth").perFill())
// no fill of its own: another groove after each one
drums: s("<bd*4 [bd*3 sd]>".perFill())
```

It only covers the pattern that it is on, and starts over when playback stops.

### Knobs

- **Name them after their track,** as in `bass.lpf`, to group them under it in the dock. Others get a group of their own.
- **With the mouse,** drag up or down. Shift makes it fine, and a double click goes back to the saved value.
- **With the keyboard,** give the knobs that you play most a number: select one, and press Alt+K, Shift and a digit. The numbers belong to the pattern, and stay when the code changes.

#### Turning a knob on every track

Hold Alt+A to sweep all filters shut, and let go on the drop. With `bass.lpf` selected, - and = then also turn `keys.lpf` and `pad.lpf`, and so does a drag of any of them. The dock outlines all that turn.

- **Which ones:** those with the same name after the dot, also of muted tracks. A knob in [`master`](#master-effects) and [buttons](#buttons) turn alone.
- **They move by the same share** of their range. One that gets to its end waits there, so turning back before you let go brings the differences back.
- **\[ and \]** go to the next knob with another name, as those that turn together count as one.
- **Backspace** puts all of them back to their saved values.
- **When you let go,** they stay where they are. In momentary mode, they jump back to what they were, and with [launch quantization](#launch-quantization) that lands on the beat.

#### Buttons

A knob with only two values is a button, such as `knob('voice.rec', 0, 0, 1, 1)`: from 0 to 1, in steps of 1. It suits what is on or off, such as [`looprecord`](#recording-a-loop).

- **To press it,** click it, or press Alt+K and its number.
- **It lands on the beat** with [launch quantization](#launch-quantization), and until then its outline is dashed. Pressing it again takes that back.
- **In momentary mode,** it changes for as long as you hold it.
- **On `loopclear`, it goes back by itself,** as that only empties the loop once. So each press clears it.
- **In the code, it is a knob** like any other. Scenes keep it, and in a morph it changes halfway.

#### Live knobs

Notes that ring follow their knobs, wherever Strudel allows it. What counts is the control that the knob is on. The others change with the next note.

| | Live | Only when |
| --- | --- | --- |
| Level | `gain`, `velocity`, `postgain`, `pan`, `room`, `delay` | |
| Filters | `lpf`, `lpq`, and all of the filter's envelope and LFO but `lpshape`. The same for `hp` and `bp`. | the filter, or its LFO, is set |
| Envelopes | `attack`, `decay`, `sustain`, `release`, and those of the pitch, wavetables, `warp` and FM | not on `sbd` and `zzfx`, and the one of the pitch not with FM |
| Pitch | `note`, `freq`, `octave`, `vib`, `vibmod` | on synths and wavetables. All but `octave` also on samples and soundfonts. |
| Samples | `speed` | the direction stays the same |
| Synths | `detune`, `spread`, `pw`, `wt`, `warp`, `fm` to `fm8`, `fmh`, with their LFOs, and all controls of [these synths](#synths) but `glide` | the sound has them |
| Effects | `stretch`, `coarse`, `crush`, `shape`, `distort`, `compressor`, `tremolo` and `phaser`, with most of their settings | the effect is set |
| Whole track | `djf`, `delaytime`, `delayfeedback`, and all [effects](#effects) | |
| Live input | all but `tunescale` and `note` | |

- **Not live:** what chooses the sound or its rhythm, such as `s`, `n`, `bank`, `unison`, `vowel` and `clip`, the size of a `room`, `tremolodepth`, and settings inside `env()` and `bmod()`.
- **You can calculate with a knob:** `.lpf(knob(...).mul(sine))` is live too. When it decides which notes there are, as in `.fast(knob(...))`, only new notes follow.
- **An envelope** goes on as if it had started with the new value. So a change to `lpattack` is only heard during the attack or the decay.
- **They cost a little:** with 48 notes a second and three knobs on each, about 3% of a core on an Apple M4. A knob on `room` keeps the reverb running at 0 too, for about 4%.

##### Knobs in an LFO

`lfo` moves any control, and its settings can be live knobs:

```js
pad: note("c3").s("sawtooth").lpf(800)
  .lfo({ c: 'lpf', rate: knob('pad.rate', 1, .1, 8, 'log'), depthabs: knob('pad.depth', 200, 0, 800) })
```

`depthabs` is in the unit of the control. `depth` is relative to its value, and only live for pitch and for controls that the note sets itself.

### Dock

The dock is under the code, in the colors of your theme. Alt+H shows only the tracks, hides it, or shows all of it.

- **Tracks** are green when they play, red when they are muted, yellow when they are soloed, and grey when the solo of another one silences them. A dot marks a difference with the active scene, and a dashed outline a change that is waiting.
- **Knobs** are under their track, and [buttons](#buttons) light up when they are on. When they don't all fit, they scroll sideways, and at the right are the numbers of the tracks that are out of sight. Click an arrow to go there.
- **Scenes** are solid when they hold something, and the active one has an outline.
- **The mode line** tells what is going on after the scenes. At the right, it has what is recording, the fill grid when something has a fill, launch quantization and the mode.
- **Its settings take clicks.** One on the mode switches it, and one on the fill grid or launch quantization shows what you can choose from.
- **A click stops** a recording, a take or the microphone. The recording is saved, and the take is canceled.
- **While a letter is on,** the mode line says what the other keys do with it, as far as there is room. When that gets tight, what is at the right makes room for it, from the left. Alt+/ shows all of it. ⇧ is Shift, ⌫ Delete and ↩ Enter.

### Recording

Alt+C starts recording what you hear, and stops it. You get a WAV file, in 32-bit floating point, so nothing clips.

- **To delete it instead,** press Delete before you let go of Alt. Alt+Z still saves it for the next 50 seconds.
- **For a file of each track too,** start it with Alt+Shift+C. See [Recording every track](#recording-every-track).
- **For a single track,** solo it first.
- **Length.** Almost 3 hours at most. An hour takes about 1.4 GB, on your disk until it is saved.
- **After a crash,** the mode line says that a recording was cut short. Alt+C or a click on that saves it, all but the last 2 seconds or so.

#### Recording every track

Alt+Shift+C records the mix and each track, to mix them again in another program. The mode line says `rec tracks`, and Alt+C stops and saves it. You get `recording-2027-01-01.wav` with the mix, and files such as `recording-2027-01-01 bass.wav` next to it.

- **Each track is as you hear it,** with its mutes, knobs, reverb and delay. What [`master`](#master-effects) does is only in the mix. Without it, the tracks add up to exactly the mix.
- **They line up,** as all files start and end together. A track that you add later starts with silence, and one that never played has no file.
- **Tracks that share an orbit** share a file, such as `kick + snare`.
- **The browser may ask** whether the page can download several files. Allow it, or you only get the mix.
- **Each file is as large as the mix,** about 1.4 GB an hour. So an hour of 8 tracks takes about 13 GB, on your disk until it is saved and once more in the files.

### Console

In the browser's console, `mixer` can do all that the keyboard can. Tracks go by number or name. Changes apply at once, also with launch quantization.

| | Methods |
| --- | --- |
| Mute and solo | `mute`, `unmute`, `toggleMute`, `muteAll`, `unmuteAll`, `solo`, `unsolo`, `toggleSolo`, `unsoloAll` |
| Knobs | `set(name, value)`, `nudge(name, delta)`, `nudgePos(name, deltaPosition)`, `nudgeAll(name, deltaPosition)`, `selectKnob(direction)`, `assignKnob(number)`, `clearKnobKey(number)`, `clearKnobKeys` |
| Session | `commit`, `save`, `revert`, `restore`, `prepareRevert`, `prepareRestore` |
| Scenes | `recallScene(n)`, `storeScene(n)`, `prepareScene(n)`, `morphScene(n, cycles)`, `morphBack(cycles)`, `morphRestore(cycles)`, `setMorphLen(cycles)`, `setFader(position)`, `playChain([1, 2, { scene: 4, glide: true, cycles: 16 }])`, `pauseChain`, `clearScene(n)`, `clearScenes`, `undoClear`, `exportScenes`, `importScenes` |
| Modes | `setMode(mode)`, `cycleMode`, `setLaunchQuant(cycles)`, where 0 is off, `cycleLaunchQuant` |
| Fills | `setFillQuant(mode, steps)`, `cycleFillGrid`. `setFillQuant('step', 3)` sets any number of slots in a cycle. |
| Dock | `setView('full')`, `'tracks'` or `'hidden'`, `cycleView` |
| Recording | `toggleRecording`, or `toggleRecording(true)` for each track too, `deleteRecording` |
| Diagnostics | `diag()`, `check()`, `hardReset()`, and the list `tracks` |

### Troubleshooting

- **A muted track still sounds.** It shares its orbit with another track, so notes that ring play to their end. Or it plays into a `.bus(1)`: mute the track that plays that bus instead.
- **A shortcut does nothing.** The browser or the system may have taken it.
- **The dock is missing.** Try Alt+H, in case it is hidden.
- **The sound is broken after sleep.** The mixer notices within a few seconds, and opens the audio again. If that doesn't help, the console says to reload the page.
- **The sound is broken otherwise.** Before you reload, look at `mixer.diag()`: `speed` should be 1, and `underruns` low.
- **Something broke after an update of Strudel.** `mixer.check()` tells what is missing.

## Master effects

`master` puts effects on the whole mix, after all your tracks:

```js
master(x => x.compressor("-20:4").lpf(knob('master.lpf', 20000, 100, 20000, 'log')).limit(-1))
```

It goes on a line of its own, anywhere in the code. They go in this order, whatever the order in the code:

| Effect | Controls |
| --- | --- |
| Level into the effects | `gain` |
| Filters | `lpf` and `lpq`, `hpf` and `hpq`, `bpf` and `bpq` |
| Lo-fi | `coarse`, `crush` |
| Saturation | `distort`, `distortvol`, `distorttype` |
| Compressor | `compressor`, `compressorRatio`, `compressorKnee`, `compressorAttack`, `compressorRelease` |
| Level after the compressor | `postgain` |
| [Effects](#effects) | `glow`, `peaks`, `brine`, `sway`, `looper`, `grains`, `haze`, `shimmer`, `wow` and `flutter`, `tapespeed`, `wear`, `dropout` and `hiss`, `stutter`, `tapestop`, with their settings |
| DJ filter | `djf` |
| Level at the end | [`level`](#level) |
| Limiter | `limit`, only here |

[`fxorder`](#order) changes the order of the effects and the DJ filter.

Other controls do nothing, and the browser's console tells which ones.

- **It hears the sum,** so a compressor reacts to all tracks at once. An effect in Strudel's `all(...)` is on each note separately.
- **Knobs and patterns** move it at once, also while notes ring: `lpf(sine.range(200, 2000).slow(8))`. Name the knobs `master.` and something to group them in the dock.
- **Fills** work too, with the mixer. `master(x => x.fill(x => x.hpf(800)))` takes the lows out for as long as you hold Alt+F, and `x.fill(x => x.stutter("8 16 32 64"))` or `x.fill(x => x.tapestop(1))` lead into a drop.
- **The limiter** keeps every peak below a level in dB: `postgain(1.5).limit(-1)` makes the mix louder without harsh clipping.
- **The compressor makes quiet parts louder,** as browsers add gain to make up for what it takes away. Turn that down with `postgain`.
- **Delay.** The limiter adds 2 ms and the compressor 6 ms, which matters with live input.

## Effects

More effects for any track. All but `lpg` and `fxbus` also work on the whole mix in [`master`](#master-effects):

```js
keys: note("c4 eb4 g4 bb4").s("triangle").wow(.6).flutter(.3).wear(.5).dropout(.2)
master(x => x.wow(.3).hiss(.3))
```

| | Control | What it does |
| --- | --- | --- |
| **A recording to play with** | [`grains`](#grains) | A cloud of small pieces of the sound |
| | [`looper`](#looper) | A loop that everything new is added to |
| **Another instrument** | [`glow`](#glow) | Bells, strings and chords that ring when the sound strikes them |
| **Filters** | [`peaks`](#peaks) | Two peaks on each side, which you can pull apart, up to vowels |
| | [`brine`](#brine) | A dirty filter that sings, and that a click makes ring as a kick |
| | [`lpg`](#low-pass-gate) | A low-pass gate, which makes a woody pluck of each note |
| **Movement** | [`sway`](#sway) | From a wide chorus to a vibrato |
| **Tricks with the whole sound** | [`tapespeed`](#tape-speed) | Plays at another speed, or backwards |
| | `stutter` | Repeats the first bit of sound it hears: `stutter(16)` repeats a 1/16. 0 brings the sound back. |
| | `tapestop` | Slows down until it stands still, over a number of cycles. 0 brings the sound back. |
| **The sound of a tape** | `wow` | Bends the pitch slowly, as a tape machine that turns unevenly, from 0 to 1. `wowrate` is how many times a second, 1 unless you set it. |
| | `flutter` | The same, but faster: a tremble. `flutterrate` is 12 unless you set it, and rough from about 30. |
| | `wear` | Ages the tape: the highs fade, loud parts saturate, and the level is uneven. From 0 to 1. |
| | `dropout` | Loses the sound for a moment, at random, from now and then, close to 0, to several times a second at 1 |
| | `hiss` | Adds the noise of a tape, from 0 to 1 |
| **Echoes and reverb** | [`haze`](#haze) | Echoes that blur into a room and wear out |
| | [`shimmer`](#shimmer) | A reverb that climbs |
| **At the end** | [`fxbus`](#cables) | Sends the finished sound to another track |
| | [`level`](#level) | Turns all of it up or down, also what still rings |

- **Several settings fit in one string,** as with Strudel's own `lpf("800:5")`. First comes the effect, and then its settings in the order of their table: `haze(".5:.25:.7")` is `haze(.5).hazetime(.25).hazedecay(.7)`. You can stop after any of them. `wow` and `flutter` take their rate this way, and `tapespeed` its `tapelength`. A [knob](#live-knobs) needs the setting by its own name.
- **They are on the whole track,** after everything else on it. Only `lpg` is on each note, as every hit opens it. They change when a note starts, and go on until a note without them. Knobs move them at once.
- **Layers share them.** In `x.off(1/8, x => x.wear(1))`, the notes with and without `wear` keep turning it on and off. Put the effect after the `off` or `stack` instead, or make the layer a track of its own.
- **Without the mixer,** tracks share an orbit unless they set `.orbit(n)`, and then they share these too.
- **What came before is there to play,** so `x.fill(x => x.tapespeed(-1))` plays the last cycle backwards, also the first time.
- **`wow` delays the sound** by a few milliseconds, up to 30 with a slow `wowrate`.
- **Strudel's own export** to a file doesn't have them. [Recording with the mixer](#recording) does.

### Order

The order in the code makes no difference. On a track, Strudel's own effects on each note come first, then its `delay` and `room`, and then these:

`glow` → `peaks` → `brine` → `sway` → `looper` and `grains` → `haze` → `shimmer` → `wow` and `flutter` → `tapespeed` → `wear`, `dropout` and `hiss` → `stutter` → `tapestop` → `djf` → [`fxbus`](#cables) → `level`

`fxorder` changes that. The first effect that it names stays where it is, and each of the others comes right after the one before it. The rest keep their order:

```js
pad: note("c3 eb3 g3 bb3").s("sawtooth").haze(.5).peaks(1).peaksfreq(sine.range(300, 2000).slow(8)).fxorder("haze:peaks") // filters the echoes too
stop: s("bd*2, hh*8").haze(.4).fill(x => x.tapestop(1)).fxorder("tapestop:haze") // the echoes go on when the tape stops
master(x => x.shimmer(.2).glow(.3).fxorder("shimmer:glow"))
loop: s("bd*2, hh*8").djf(.3).looper(.9).fxorder("djf:looper") // only filters what goes into the loop, not the loop
```

- **Those that share a place** above move together, whichever of them you name.
- **It moves only these,** not `fxbus` and `level`, which stay last, `lpg` or Strudel's other effects. The browser's console tells which names it doesn't know.
- **A track has one order,** from its latest note with one of these effects. Its layers share it.
- **It can change while they play,** also in a fill: `x.fill(x => x.fxorder("haze:peaks"))` puts the filter over the echoes that ring for as long as you hold Alt+F.

### Level

`level` turns the whole track up or down, after all of its effects. So it also fades out echoes and loops, which go on ringing with `gain(0)` or `postgain(0)`:

```js
drone: note("c2 ~ eb2 ~").s("sawtooth").haze(.7).hazedecay(.97).level(knob('drone.level', 1, 0, 1))
master(x => x.shimmer(.2).level(knob('master.level', 1, 0, 1)).limit(-1))
```

It is 1 unless you set it, and 0 is silent. As with the other effects, it goes by the latest note: `level("1 .5")` also turns down what still rings. For notes that are softer than others, use `gain`.

### Cables

`fxbus` sends the finished sound of a track, with all of its effects, to a bus. Any other track can play that bus, as if a cable went from one to the other:

```js
drums: s("bd*2, hh*8").glow(.6).glownote("<c3 eb3 g2 bb2>").fxbus(1)
dirt: s("bus:1").attack(.01).distort(2).lpf(800).haze(.5)
```

- **`fxbus` or `bus`?** Strudel's own `bus` takes each note before `glow`, `haze` and the other effects here. `fxbus` takes the track after all of them, but before [`level`](#level).
- **To hear only the second track,** put `level(0)` on the first one. In between, it sets how much you hear of it directly.
- **To several buses:** `fxbus("1:2")`. So one track can go through different effects side by side, or through the same one twice.
- **`fxbusgain`,** or `fxbgain` for short, is how much goes to the bus, 1 unless you set it. So several tracks can share one, each with its own amount:
  ```js
  hats: s("hh*8").haze(.3).fxbus(1).fxbusgain(.3)
  keys: note("c3 eb3 g3 bb3").s("triangle").fxbus(1).fxbusgain(knob('keys.room', .8, 0, 1))
  room: s("bus:1").attack(.01).shimmer(1)
  ```
- **Any of Strudel's effects** can come after ours this way, such as `distort` on the echoes.
- **Playing a bus:** `s("bus:1")` is a note that lasts a cycle, so effects such as `lpf` start again with each one. `attack(.01)` makes them follow each other smoothly. `gain(1)` plays the bus as loud as it is, as Strudel's default is a bit softer.
- **Muting the first track** also silences what the others get from it.

**Feedback:** a track can go back to where its sound came from, and then the two feed each other:

```js
seed: stack(note("c3 ~ ~ ~").s("triangle"), s("bus:2").attack(.01).gain(knob('seed.back', .8, 0, 1.5))).peaks(1).fxbus(1)
answer: s("bus:1").attack(.01).haze(1).hazedensity(.2).fxbus(2)
```

The `gain` of the bus is how much comes back. Around 1, the sound no longer fades, and above it, it grows until it saturates. It stays within bounds, but can get loud, so put [`limit(-1)`](#master-effects) in `master`. Muting one of the tracks ends it.

### Modulation

Strudel's `lfo`, `env` and `bmod` also move the settings of these effects, with the same options as on its own controls. They move the control right before them, or the one that you name with `c`:

```js
pad: note("<[c3,eb3] [ab2,c3]>").s("sawtooth").peaks(1).peaksfreq(800).lfo({ s: .5, depth: 1.2 }).haze(.4).lfo({ r: .3 })
keys: note("c3 ~ g3 eb3").s("triangle").haze(.6).level(0).env({ a: .1, d: .2, s: .4, r: .3, depthabs: 1 }) // cuts the echoes too
```

- **They belong to the track,** as these effects do, and not to each note. The latest note sets them, and a note without them ends them.
- **`lfo`** goes on from note to note, and while echoes ring. With `retrig: 1`, it starts again with each note. Its settings can be [live knobs](#knobs-in-an-lfo), and it has the [random shapes](#random-lfos).
- **`env`** starts with each note, and holds until the note ends.
- **`bmod`** follows a bus, and so another track. A bus can carry a finished track too, by [`fxbus`](#cables).
- **At the speed of a sound:** `peaksfreq`, `peaksspread`, `level` and `fxbusgain` follow one exactly, so a `bmod` or a fast `lfo` on them makes new tones. The others take a new value every 3 milliseconds, and most of them glide.
- **In [`master`](#master-effects),** `lfo` and `bmod` work on all of its effects, also on `lpf` and the others of Strudel. There are no notes there, so `env` and `retrig` do nothing.
- **Not on** `stutter` and `tapestop`, nor on settings that aren't numbers.

```js
growl: note("c2 ~ eb2 c2").s("sawtooth").peaks(1).peaksfreq(700).bmod({ b: 1, depthabs: 500 })
shake: note("g2").s("sine").gain(1).attack(.01).bus(1).dry(0) // only heard in the filter of the other
bell: note("c4 g4").s("sine").level(0).bmod({ b: 1, depthabs: 1 }) // ring modulation
```

### Glow

`glow` lets the sound of a track strike something that rings: a bar, a string or a chord. So drums play notes. It takes after the Mutable Instruments Rings, and uses the same resonators as [these synths](#strings-and-bells):

```js
bells: s("bd*2, hh*8").glow(.6).glownote("<c3 eb3 g2 bb2>").glowdamping(.6)
rubber: s("bd*2, ~ sd").glow(.7).glowmodel("string").glowstructure(.1).glownote("<c2 c2 eb2 g1>")
chords: s("hh*8").glow(.9).glowmodel("sympathetic").glownote("<c3:eb3:g3 ab2:c3:eb3>")
```

| Control | Default | What it does |
| --- | --- | --- |
| `glow` | | How much of it you hear, from 0 (only the sound) to 1 (only what rings) |
| `glownote` | `c3` | The note that it rings at, or up to four of them, as in `"c3:eb3:g3"` |
| `glowmodel` | `"modal"` | What is struck: `"modal"` for bars, plates and bells, `"string"`, or `"sympathetic"` for a string with seven others that ring along |
| `glowstructure` | | What it is made of, as [`structure`](#strings-and-bells) for the synth of that name |
| `glowbrightness` | 0.5 | From wood and nylon to glass and steel |
| `glowdamping` | 0.5 | How long it rings, and higher is longer: from about 0.2 to 15 seconds |
| `glowposition` | | Where it is struck: hollow in the middle, at `.5`, and thin near the ends |

- **`note` is still for the sound,** as it can choose a drum or pitch it. `glownote` changes with the next hit, and the note before rings out. Less than a semitone away, it bends instead.
- **For a scale,** put it on the numbers: `glownote("<0 2 4 6>".scale("C:minor"))`.
- **Notes can send different amounts:** `glow("0 .8")` only lets every other hit strike it. The other settings are for the whole track.
- **Hits add up** in what still rings, so many of them with a high `glowdamping` become a drone.
- **Loud hits bend a slack string,** which is `"string"` with a `glowstructure` below .5. It starts higher, and sags to its note.
- **It comes before the other effects** here. So a [`looper`](#looper) records the notes that ring, and `shimmer` puts them in a room.
- **What rings is in mono,** in the middle.

### Peaks

`peaks` is a stereo filter with two peaks on each side, after the Make Noise QPAS. The distance between them is a control of its own, so the filter can do more than open and close:

```js
acid: note("c2 c2 eb2 c3 c2 g2 bb1 c2").s("sawtooth").peaks(1).peakstype("lp")
  .peaksfreq(knob('acid.freq', 400, 50, 8000, 'log')).peaksspread(knob('acid.spread', 2, 0, 6)).peaksq(knob('acid.q', .6, 0, 1))
wide: s("white*8").decay(.15).sustain(0).peaks(1).peaksq(.8).peakswidth(.6).peaksfreq("<600 900 1400 2100>")
// a vowel is mostly two peaks. These are a, e, i, o and u.
vowels: note("c2*5").s("sawtooth").peaks(1).peaksq(.7).peaksfreq("860 890 710 590 480").peaksspread(".8 2 2.8 .9 .8")
```

| Control | Default | What it does |
| --- | --- | --- |
| `peaks` | | How much of it you hear, from 0 (only the sound) to 1 (only the filter) |
| `peaksfreq` | 800 | The frequency halfway between the two peaks, in Hz |
| `peaksspread` | 1 | How far they are from each other, in octaves. At 0 they are one. |
| `peakswidth` | 0 | How different left and right are. The peaks get closer on the left and move further apart on the right, up to 1. |
| `peaksq` | .5 | From a soft color to peaks that ring, from 0 to 1 |
| `peakstype` | `"bp"` | What else gets through: `"bp"` for what is between the peaks, `"lp"` for all that is below too, `"hp"` for all that is above, or `"smile"` for what is below and above, but not between |

- **It needs a sound with many partials,** such as a sawtooth, `complex`, noise or drums. A sine only gets louder and softer.
- **For vowels,** use `"bp"` and low notes, and keep it moving. `peaksfreq` alone makes the voice bigger or smaller, from a giant to a child.
- **[`levelOf`](#following-other-sounds) or a knob** moves it while a note rings, and a pattern when a note starts.
- **It comes after [`glow`](#glow) and before the others,** so a loop records what it does.

### Brine

`brine` is a dirty filter that sings by itself, after the Winterbloom Neptune. It follows the circuit of that one, which its makers published. A short click makes it ring, which is a kick:

```js
kick: s("square*4").freq(1).decay(.01).sustain(0) // only a click
  .brine(1).brinelp(3).brinesalt(knob('kick.salt', 0, 0, 1))
  .brinefreq(knob('kick.pitch', 50, 25, 200, 'log'))
  .env({ c: 'brinefreq', a: .001, d: knob('kick.drop', .05, .01, .3, 'log'), s: 0, depthabs: knob('kick.bend', 100, 0, 400) })
  .brineq(knob('kick.reso', .6, 0, 1))
  .env({ c: 'brineq', a: .001, d: knob('kick.length', .3, .05, 1.5, 'log'), s: 0, depthabs: .35 })
bass: note("c2 c2 eb2 c3 c2 g1 bb1 c2").s("sawtooth").brine(1) // and as a filter like any other
  .brinefreq(knob('bass.freq', 500, 50, 8000, 'log')).brineq(knob('bass.reso', .7, 0, 1)).brinesalt(knob('bass.salt', 0, 0, 1))
  .brinelp(knob('bass.lows', 1, 0, 3)).brinehp(knob('bass.highs', 0, 0, 3))
```

| Control | Default | What it does |
| --- | --- | --- |
| `brine` | | How much of it you hear, from 0 (only the sound) to 1 (only the filter) |
| `brinefreq` | 800 | Its frequency in Hz, and the pitch that it rings at |
| `brineq` | .5 | The resonance, from 0 to 1. It rings longer and longer up to .9, and sings by itself from there. A loud sound already makes it sing from about .86. |
| `brinesalt` | 0 | Lets its sound shake its own frequency: from grit to chaos, up to 1 |
| `brinelp` | 1 | How loud the sound goes in, up to 3, to lose what is above the frequency |
| `brinehp` | 0 | The same, to lose what is below the frequency instead. With both, the sound keeps its lows and its highs. |

- **The kick** sings for a moment with each click, as the `env` on `brineq` lifts it above .9. So `kick.length` is how long it is, and with a `kick.reso` close to .9 it never ends. Without that `env`, it only rings, which is softer.
- **Salt and resonance work together.** With a `brineq` below .6, salt does little.
- **A soft sound lets it ring more,** and a loud one covers it. That is what `brinelp` is for.
- **It is flat when it sings,** by less than a semitone in the kick and about 1.5 with a `brineq` of .95. It gets to its pitch as it fades.
- **It is on the whole track,** so it goes on ringing from one note to the next. When you mute or stop the track, it fades out.

### Sway

`sway` goes from a chorus to a vibrato. It makes a copy of the sound whose pitch goes up and down, and mixes the two:

```js
pad: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("sawtooth").lpf(1200).sway(.5)
lead: note("c4 eb4 g4 bb4").s("triangle").sway(1).swayrate(6).swaydepth(30).swaywidth(0) // a vibrato
```

| Control | Default | What it does |
| --- | --- | --- |
| `sway` | | How much of the copy you hear: 0 is only the sound, 0.5 is the fullest chorus, and 1 is only the copy, which is a vibrato |
| `swayrate` | 0.5 | How many times a second it goes up and down, from 0.05 to 10 |
| `swaydepth` | 8 | How far the pitch bends each way, in cents, up to 100. A slow one can't go as far: at the default rate, up to about 28. |
| `swaywidth` | 1 | How different left and right are. At 1 they move in opposite directions, and at 0 together. |

- **The Juno-106:** its button I is what you get with `.sway(.5)`, and II is close to `.sway(.5).swayrate(.84).swaydepth(10)`. Unlike there, the copy stays in stereo, and there is no noise.
- **`sway` or `wow`?** `sway` is even, and can be mixed with the sound. `wow` is as uneven as a tape, and bends all of the sound.
- **It delays the copy** by a few milliseconds, up to 17 when it is slow and deep.

### Low-pass gate

`lpg` turns any sound into a pluck: each note opens at once, and then its level and its brightness close together, as in the woody sounds of Buchla synths:

```js
pluck: note("c3 eb3 g3 bb3").fast(2).s("sawtooth").lpg(.5)
drops: note("c5 g4 eb5 bb4").s("sine").fm(3).lpg("<.3 .6 .9>")
drums: s("hh*8").lpg(.1).velocity("[1 .5]*4")
```

- **The number is how long it rings,** from 0 to 1: about 0.1 seconds at 0, 0.7 at `.5` and 4.5 at 1.
- **Loud notes are brighter and ring longer.** That goes by `velocity`, so `gain` is only for the level.
- **It remembers.** When notes come fast, it has no time to close, so they get brighter and ring longer.
- **Notes ring past their end,** and over each other. A `release` of your own ends them sooner.
- **It is for notes,** so not for `master`. A knob on it changes the next note.

### Tape speed

`tapespeed` plays a track, or the whole mix, slower, faster or backwards, and its pitch goes along:

```js
drums: s("bd hh sd hh").tapespeed("<1 1 -1 .5>")
```

It goes from -4 to 4. As a live sound can't be played before it was heard, it plays in pieces that start over on the beat:

| `tapespeed` | What a piece plays |
| --- | --- |
| Between 0 and 1 | The same piece from its start. At 0.5, that is its first half. |
| Above 1 | What was just heard, so that it has caught up at the end |
| Below 0 | The piece before, from its end |
| 0 | Nothing, as the tape stands still |

A piece is a cycle long, unless you change that with `tapelength`: `tapespeed(-1).tapelength(1/4)` turns each beat around. A change at the start of a piece is there at once. Anywhere else, as with a knob, it slides like a tape.

### Haze

`haze` goes from a few echoes to a dense room, and gets darker and dirtier each time around, up to a drone. It takes after the Make Noise Bruxa, Strega and Plexiphon.

```js
dub: note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazedecay(.7) // echoes
blur: note("c4 eb4 g4 bb4").s("triangle").haze(.5).hazedensity(.6).hazefilter(.6)
room: s("bd*2, hh*8").haze(.3).hazedensity(1).hazetime(1/64) // small, as the time is short
drone: note("<c2 g2>").s("sawtooth").clip(.2).haze(.8).hazedensity(.8).hazedecay(.97).hazedegrade(.7)
```

| Control | Default | What it does |
| --- | --- | --- |
| `haze` | | How much of it you hear, from 0 (only the sound) to 1 (only the echoes) |
| `hazetime` | 3/16 | The time between the echoes, or the size of the room, in cycles. Up to about 5 seconds. |
| `hazedecay` | 0.5 | How much is left after each time around. From about 0.95, it goes on forever. |
| `hazedensity` | 0.3 | How many echoes there are: one on each side at 0, then more in rhythm. From about 0.4 they blur, and at 1 they are a room. |
| `hazewidth` | 0 | Makes the echoes on the left faster than those on the right, twice as fast at 1 |
| `hazefilter` | 0.4 | The filter that the echoes go through each time around: it takes the highs below 0.5, and the lows above it |
| `hazeq` | 0 | The resonance of that filter. It colors the echoes, then rings, and whistles from about 0.9. |
| `hazedegrade` | 0.2 | How cheap the delay is: clean at 0, then warmer and duller. From about 0.4, you hear its clock, and it hisses. |
| `hazeself` | 0 | How much the echoes influence themselves. From about 0.2, a drone keeps moving by itself, and from about 0.6, the pitch goes all over the place. |

- **Where to start:**
  - Clean echoes: `.haze(.4).hazedensity(0).hazedegrade(0).hazefilter(.5)`
  - A room: `.haze(.3).hazedensity(1).hazetime(1/32).hazedecay(.7).hazedegrade(0)`
  - A drone: `.haze(.7).hazedensity(.2).hazedecay(.96).hazedegrade(.8).hazeq(.6).hazeself(.3)`
- **Moving `hazetime`** bends the pitch of what is in it, as on a tape.
- **It can't get out of hand.** What builds up saturates, and new notes push it aside. A drone ends when a note comes without `haze`, or when you mute or stop the track.
- **Notes can send different amounts:** `haze("<0 0 0 .6>")` only puts every fourth into it. The other settings are for the whole track.

### Shimmer

`shimmer` is a reverb of which the tail goes around again an octave higher, and then another, so that it climbs:

```js
pad: note("<c3 eb3>").s("sawtooth").lpf(2000).shimmer(.5)
room: s("bd*2, hh*8").shimmer(.2).shimmerfeedback(0) // a plain reverb
```

| Control | Default | What it does |
| --- | --- | --- |
| `shimmer` | | How much of it you hear, from 0 (only the sound) to 1 (only the reverb) |
| `shimmersize` | 0.7 | How large it is, and how long it lasts, from 0 to 1 |
| `shimmerfeedback` | 0.5 | How much of the tail climbs again, from 0 to 1. At 0, it is a plain reverb. `shimmerfb` is the same. |
| `shimmerpitch` | 12 | How far it climbs each time, from -24 to 24 semitones: 7 for fifths, -12 to go down |

As with `haze`, notes can send different amounts. It comes after `grains` and `haze`, so it puts them in a room. Unlike with `room`, all of its settings follow knobs.

### Grains

`grains` records a sound all the time, and plays many short pieces of it at once: a cloud or a rhythm. It shares its tape with the [looper](#looper). It is inspired by the [Mutable Instruments Beads](https://pichenettes.github.io/mutable-instruments-documentation/modules/beads/), and its envelopes, panning and feedback come from there.

```js
cloud: note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.5).grainpitch(12).grainjitter(1).shimmer(.3)
rhythm: s("bd*2, hh*8").grains(.6).graindensity(16).grainsize(1/32).grainshape(0).graindelay("<.25 .5>")
```

| Control | Default | What it does |
| --- | --- | --- |
| `grains` | | How much of it you hear, from 0 (only the sound) to 1 (only the grains) |
| `graindensity` | 16 | How many there are in a cycle, up to 256 |
| `grainjitter` | 0 | From on the beat, at 0, to random, at 1 |
| `graindelay` | 0 | How long ago they play from, in cycles, up to 40 seconds |
| `grainsize` | 0.25 | How long they are, in cycles, up to 4 seconds. Below 0, they play backwards. |
| `grainpitch` | 0 | How much higher they play, from -48 to 48 semitones |
| `grainshape` | 0.5 | From even, through a sharp attack that decays and a bell, at 0.5 and up, to a slow attack that ends at once |
| `grainfeedback` | 0 | How much of them is recorded again. With `grainpitch`, they climb each time around. `grainfb` is the same. |
| `grainfreeze` | 0 | At 1, it stops recording, and the grains go on with what is there. When that is silence, it waits for a sound and records it first. |
| `grainseek` | | Where they play from in a [loop](#looper), from 0 to 1, instead of `graindelay` |
| `loopwear` | 0 | How fast the sound wears out, from 0 to 1: frozen grains each time they play, and with `grainfeedback` or the [looper](#looper) each time around. `grainwear` is the same. |

Muting a track lets its grains ring out, but silences frozen ones. When you stop playing, freeze and feedback end.

#### A value for each grain

With `.perGrain()` at the end of a pattern, every grain takes a value of its own, rather than every note:

```js
cloud: note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.7).graindensity(32).grainjitter(1)
  .grainpitch("0 7 12".perGrain())           // the next step for each grain
  .grainsize(rand.range(.1, .4).perGrain())  // random
  .graindelay(sine.slow(4).perGrain())       // where the sine is when the grain starts
```

It works on `graindelay`, `grainseek`, `grainsize`, `grainpitch` and `grainshape`. Steps are taken in turn, whatever their rhythm, and knobs in the pattern move the next grains at once.

#### As a delay, and as a loop

Grains that are as long as the time between them join up. That is a delay, of which each repeat can move in pitch:

```js
echo: s("bd*2, hh*8").grains(.5).graindensity(16).grainsize(1/16).grainshape(0)
  .graindelay(3/16).grainfeedback(.6).grainpitch(12)
```

Frozen, they loop a piece of the sound, or play its parts in any order:

```js
loop: s("bd*2, hh*8").grains(1).graindensity(8).grainsize(1/8).grainshape(0)
  .graindelay(".125 .5 .25 .875".perGrain()).grainfreeze(knob('freeze', 0, 0, 1, 1))
```

### Looper

`looper` is for sound on sound. It turns the tape into a loop, and adds everything new to it. So a track builds up out of its own past, as with the Make Noise Morphagene.

**The looper and the [grains](#grains) of a track share one tape.** So the grains can play from the loop, and be recorded in it, and what stops the recording or empties the tape does so for both. The looper also works without grains:

```js
// a few random notes at a time become a texture
layers: n(irand(12).segment(4)).scale("C:minor").degradeBy(.6).s("triangle").gain(.5).looper(.85)
// a cloud out of all of the loop
cloud: n(irand(8).segment(2)).scale("C:minor").s("sawtooth").lpf(900).gain(.4).looper(.8)
  .grains(.6).graindelay(rand.range(0, 4).perGrain()).grainpitch("0 12".perGrain())
// the grains are added to the loop too, an octave higher each time around
climb: n(irand(8).segment(2)).scale("C:minor").s("triangle").gain(.5).looper(.6).looptime(2)
  .grains(.5).graindelay(2).grainpitch(12).grainfeedback(.5)
```

| Control | Default | What it does |
| --- | --- | --- |
| `looper` | | How much of the old sound stays each time around, from 0 to 1. At 1 everything piles up, and below that the oldest layers fade. |
| `looptime` | 4 | How long the loop is, in cycles, up to about 40 seconds. A longer one is halved until it fits. |
| `looplevel` | 1 | How loud you hear the loop next to what is new, from 0 to 2. It doesn't change what stays in it, or how loud the grains are. |
| `looprecord` | 1 | At 1, what is new is added to the loop. At 0, nothing is recorded, and the loop plays on as it is. `looprec` is the same. |
| `looprounds` | 0 | How many times around it records before it [stops by itself](#recording-a-loop). At 0 it goes on until you turn it off. |
| `loopclear` | 0 | Empties the loop at once, each time that it gets to 1. |
| `loopreel` | | A name for the loop, such as `loopreel("pads")`. It is then kept for all patterns, see [below](#reels). |

[`loopwear`](#grains) makes the loop duller each time around. `loop`, `loopAt`, `loopBegin` and `loopEnd` have nothing to do with it: those are Strudel's, for samples.

#### Recording a loop

Without `looprecord`, it always records, which suits patterns that keep changing. To play it like a looper pedal, give it a [button](#buttons):

```js
voice: s("liveinput").looper(1)
  .looprecord(knob('voice.rec', 0, 0, 1, 1))
  .loopclear(knob('voice.clear', 0, 0, 1, 1))
```

- **It lights up while it records,** and the mode line shows which layer it is on, and how many cycles are left of it. Each time around in which you add something is a layer, and so is each time that you turn it on. While it is off, the loop plays on without fading, and you hear what you play over it. Give the button a number to press it with Alt+K, and use [launch quantization](#launch-quantization) to start and stop on the beat.
- **To record one layer at a time,** add `.looprounds(1)`. It then records for as long as the loop is, from wherever it starts, and the button goes back to off by itself. Press it again to stop earlier. Without `looprecord`, it records when the track starts, and again after each `loopclear`.
- **To record for as long as you hold it,** use momentary [mode](#modes).
- **In the code,** `looprecord("<1 0!3>")` records one cycle out of four, and `loopclear("<1 0!7>")` starts over every 8 cycles.
- **Alt+L and the number of the track undo** all that was added since you last turned recording on, also `loops.undo('voice')` in the console. For a loop in `master`, it is 0. If it was always on, or that is too long ago, it is what was added the last time around. It works once, until you add something new, and it brings back a loop that you just cleared.
- **How far back undo goes.** The tape holds about 40 seconds, of the loop and what was there before. That time stands still while it doesn't record.
- **Your voice loops in time.** The delay of the microphone is corrected, so that what you sing comes back on the beat. For that, it has to be a track of its own.
- **`grainfreeze` stops recording too,** but if there is nothing in the loop yet, it records the first time around. So it suits grains, and `looprecord` a looper.

#### What is recorded

- **In the loop:** the notes with all of Strudel's effects, such as `lpf`, `distort`, `room` and `delay`, and with [`glow`](#glow). When you turn one of these, only what is new changes.
- **Not in the loop:** the other [effects](#effects), such as `haze`, `wow`, `tapespeed` and `wear`. They come after it, whatever the order in the code, so they work on all of the loop.
- **To filter what is in the loop already,** use `master`, which filters the whole mix, or record a [take](#takes) of it.
- **In `master`,** the loop has the whole mix, after the filters, the compressor and all else that is above the looper in [its table](#master-effects).

#### With grains

With `grains`, these play from the loop:

- **`grainseek`** plays from one place in it, from 0, where the loop starts, to 1. A knob slides through it: `grainseek(knob('cloud.seek', 0, 0, 1))`. With a value for each grain, its parts play in another order: `graindensity(8).grainsize(1/8).grainshape(0).grainseek("0 .5 .25 .75".perGrain())`.
- **`graindelay`** counts back from now instead, so it moves along with the loop.
- **`grainfeedback`** records the grains into it.

As they share the tape, `grainfreeze` stops the loop from recording too. For a cloud that you can freeze while the loop goes on, give it a track of its own, which gets the notes through a bus:

```js
keys: note("c3 eb3 g3 bb3").s("triangle").looper(.85).bus(1)
cloud: s("bus:1").grains(1).grainfreeze(knob('cloud.hold', 0, 0, 1, 1))
```

It only hears the notes, without the loop and the other effects of `keys`. With [`fxbus(1)`](#cables) instead of `bus(1)`, it hears those too. To put grains in a loop of all tracks, use the looper in [`master`](#master-effects), which records the whole mix, or a [take](#takes) of the track.

#### Looper or take?

Both give you a sound to play, chop and pitch: a loop once it is a [reel](#reels), and a [take](#takes) as it is.

- **Use the looper to build something up.** It records one track in layers, for as long as you like, and needs `looper` in the code. It hears the notes before [most of the effects](#what-is-recorded).
- **Use a take to capture something as it sounds.** It records what is soloed, also several tracks at once, with all the effects of those tracks. It needs no code, and stops by itself.
- **For your voice,** a take keeps it without the pitch correction, so you can choose its notes afterwards. A loop has the correction in it.

To go from one to the other, solo the track and record a take of the loop, or put a take on the tape with `s("take1").slow(4).looper(1)`.

#### More about it

- **Put a knob on how much stays:** `looper(knob('layers.keep', .85, 0, 1))`. At 1 the loop stays, and at 0 it is erased, bit by bit, as it goes around and records. Turn it back up halfway, and only that part is gone.
- **To turn it around or slow it down,** use `tapespeed`, with pieces as long as the loop: `tapespeed(-1).tapelength(4)`. That goes for the new sound too, and isn't recorded in the loop.
- **It needs something that changes,** such as random notes, a fill or your voice. A pattern that is the same each time only gets louder, until the loop holds it back.
- **Muting** silences the loop, which goes on, and is there again when you unmute. Nothing new is recorded until then. Stopping erases it, and so does a note without `looper`, as 0 does. Give it [a name](#reels) to keep it.
- **At another tempo,** what is in it is no longer on the beat.

#### Reels

A loop with a name is a reel: it is kept in your browser, and any pattern can go on with it:

```js
// one pattern records it
layers: n(irand(12).segment(4)).scale("C:minor").degradeBy(.6).s("triangle").gain(.5).looper(.9).loopreel("pads")
// and another one plays grains out of it, on some other day
cloud: n(irand(8).segment(1)).scale("C:minor").s("sine").gain(.2).looper(1).loopreel("pads")
  .grains(1).grainseek(rand.perGrain())
```

- **It saves itself:** when you turn [`looprecord`](#recording-a-loop) off, after an undo or `loopclear`, when you stop playing, and about every 30 seconds while something changes. After that, you can only undo what you added since you started playing, so give it another name to keep both.
- **Below 1, `looper` fades what is saved too.** Use `looper(1)` to only add to it, or `looprecord(0)` to play it as it is.
- **It fills the loop,** whatever its length and the tempo. So at another tempo, or with another `looptime`, it changes in pitch, as tape does.
- **A name for a loop that plays already** keeps what is in it, unless there is a reel with that name, which replaces it. Changing the name goes to another reel, and taking it away leaves the reel as it was.
- **It is a sound too,** as it was last saved: `s("pads").loopAt(4)` plays all of it in 4 cycles, and `s("pads").loopAt(4).chop(8).rev()` plays it in pieces. So it can be cut, pitched and layered as any other sound. A name that is already a sound, such as `piano`, stays that sound.
- **Use each name once at a time.** Two tracks with the same one overwrite each other.
- **To get them out of the browser,** press Alt+L and then E: each one becomes a `.wav` file. Alt+L and then I imports sound files, each as a reel with the name of the file. In the console, these are `loops.exportReels()` and `loops.importReels()`. `loops.reels()` lists them, and `loops.clearReel('pads')` deletes one. A loop with that name that is playing changes to what you import, or becomes empty.

##### Splices

Markers cut a reel into splices, and each one is a sound with a number:

```js
s("pads")           // all of it
s("pads:2").clip(1) // the second splice
s("pads").n("1 3 2 <4 5>").clip(1)
```

- **To set a marker while the loop plays,** press Alt+L, then Shift and the number of its track, or 0 for `master`, when you hear where a splice should start. Alt+Z takes it back. The loop needs a name, by `loopreel`.
- **To set them exactly,** use the console: `loops.setMarkers('pads', [.25, .5, .75])`, from 0 to 1. This replaces the ones that are there, so `[]` takes all of them away. `loops.markers('pads')` tells where they are.
- **They only change the sound,** not how the loop plays. To play the parts of a loop while it records, use [`grainseek`](#with-grains).
- **They stay where they are** when you record more. With another `looptime`, they move along with the sound.

##### As an oscillator

With `wt_` before its name, a reel is an oscillator. Each moment of it becomes a wave with the partials that it has there, and `wt` goes through them, from the start at 0 to the end at 1:

```js
pad: note("<[c3,eb3,g3] [c3,f3,ab3]>").s("wt_pads").wt(knob('pad.place', .3, 0, 1)).attack(.2).release(.5)
bass: note("c2*4").s("wt_pads:2").wt(sine.slow(8)).lpf(1200) // only from the second splice
```

- **It plays in tune, whatever the reel.** It looks for the note in each moment, and what lies between the partials of that note goes to the nearest one. So a melody keeps its color and loses its notes, and a chord, a bell or noise turns into something like an organ.
- **It is always as loud,** also where the reel is soft. In a silence, it stays on the last loud moment.
- **It is one of Strudel's wavetables,** so it takes all of their controls: `wtenv` and `wtrate` to move `wt`, `warp` and `warpmode` to bend the wave, and `unison` and `detune`.
- **The first note may be missing,** while it is made. After that, it changes when the reel is saved.

##### With a Morphagene

Exported reels are as the Morphagene has them: 48 kHz, 32 bits, in stereo, with the splices as markers.

- **To the module:** it only sees files with names from `mg1.wav` to `mg9.wav`, and from `mga.wav` to `mgw.wav`. Rename the file, or give the loop that name: `loopreel("mg1")`. Then put it on the SD card, not in a folder.
- **From the module:** import the files of its card. `mg1.wav` becomes the reel `mg1`, with all its splices.
- **A long reel** is best played as a sound, as `s("mg1:3")`. With `loopreel("mg1")`, all of it is squeezed into the loop. To loop one splice, put it on the tape: `s("mg1:3").slow(4).looper(1)`.

## Synths

New sounds, which take Strudel's own controls too, such as `attack` to `release`, `penv`, `vib` and all effects. With the mixer, their controls follow [live knobs](#live-knobs).

### DCO

`dco` is a ramp, a pulse and a sub from one oscillator, so they stay locked together. The layout comes from the Roland Juno synths, and the hard sync from the [Winterbloom Castor & Pollux](https://gemini.wntr.dev/):

```js
bass: note("c2 c2 eb2 g1").s("dco").dcosub(.6).lpf(900)
pad: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("dco").dcoramp(.5).dcopulse(.8).pw(0).pwrate(.4).pwsweep(.6).lpf(2000)
lead: note("c3 eb3 g3 bb3").s("dco").warpenv(.8).warpdecay(.3)
```

| Control | What it does |
| --- | --- |
| `dcoramp` | Level of the ramp, 1 unless you set it |
| `dcopulse` | Level of the pulse, 0 unless you set it |
| `dcosub` | Level of the sub, a square an octave lower, 0 unless you set it |
| `pw`, `pwrate`, `pwsweep` | Width of the pulse and an LFO that moves it, as on Strudel's `pulse`: 0 is a square, and it gets thinner towards 1 |
| `warp` | Hard sync: the note stays, and the sound gets brighter. `.5` is an octave up, and 1 is four. `warpenv`, `warprate` and the others that go with it work too. |

- **The levels add up,** so turn `gain` down when you use all three.
- **`warp` takes the low end of the sub away.** To keep it, play a second `dco` without `warp` under it.

### Complex oscillator

`complex` starts as a sine and gets brighter as you turn it up, where `dco` starts bright and is filtered. It takes after the Buchla 259 and the Make Noise DPO: one oscillator that is folded, and a second one that modulates it.

```js
pluck: note("c3 eb3 g3 bb3").s("complex").warp(.45).foldbias(.3).lpg(.5)
bass: note("c2 c2 eb2 g1").s("complex").warp(.2).warpenv(.5).warpdecay(.15).selfmod(.15)
wide: note("<c3 ab2>").s("complex").warp(sine.range(.2, .6).slow(8)).foldwidth(.8).attack(.3).release(.5)
bell: note("c4 g4 eb5 bb4").s("complex").cross(.6).crossratio(3.5).decay(1.5).sustain(0)
snarl: note("c2 c2 eb2 g1").s("complex").warp(.3).crossfold("<.2 .5>").crossratio(2).complexsub(.6)
growl: note("c1*4").s("complex").cross(.5).crossback("<0 .3 .5 .7>").warp(.3)
```

| Control | What it does |
| --- | --- |
| `warp` | The wavefolder: how far the sine is folded over, from 0 to 1. `warpenv`, `warpdecay`, `warprate` and the others that go with it work too. |
| `foldbias` | How uneven the folds are: odd harmonics at 0, as in a square, even ones at 1, and both in between |
| `foldwidth` | Folds the left less and the right more, from 0 to 1 |
| `cross` | How much the second oscillator modulates the first, from 0 to 1 |
| `crossratio` | The pitch of the second, as a multiple of the note, 1 unless you set it. Whole numbers are in harmony, and others sound like metal. |
| `crossback` | How much the first modulates the second back. It gets rough, and wild near 1. It needs some `cross`. |
| `crossfold` | How much the second moves the folds of the first: from a growl to a snarl |
| `selfmod` | How much the first modulates itself: from a sine to a ramp around `.6`, and to noise above `.9` |
| `complexsub` | Level of a sine an octave lower, which skips everything else, so a bass stays solid |

- **Struck sounds** are bright at first, and then go back to a sine. Give the `warp` an envelope, or use the [low-pass gate](#low-pass-gate).
- **Strudel's `fm`** works on top, with envelopes of its own. For an electric piano: `note("c4 eb4 g4").s("complex").warp(.1).fm(1).fmh(14).fmdecay(.1).fmsustain(0).decay(1.5).sustain(0)`.

### Strings and bells

Three sounds that are struck or plucked. Each note is a short burst that rings in a tuned resonator, as on the Mutable Instruments Rings:

```js
bells: note("c4 g4 eb5 bb4").s("modal").structure(.6).damping(.6)
marimba: note("c3 eb3 g3 c4").s("modal").brightness(.3).damping(.25)
plucked: note("c3 g3 eb3 bb3").s("string").damping(.6)
rubber: note("c1 c1 eb1 g0").s("string").structure(.05).brightness("<.8 .4 .6>*4").damping(.45)
wire: note("<[c3,g3,d4] [ab2,eb3,bb3]>").s("string").structure(.85).damping(.8)
strings: note("<c3 ab2>").s("sympathetic").brightness(.6)
```

| Sound | What it is |
| --- | --- |
| `modal` | Something solid that is struck: bars, plates and bells |
| `string` | One plucked string, from slack to tight |
| `sympathetic` | A plucked string, with seven others that ring along |

They have the same controls, all from 0 to 1:

| Control | What it does |
| --- | --- |
| `structure` | What it is made of: see below |
| `brightness` | From wood and nylon to glass and steel, `.5` unless you set it |
| `damping` | How long it rings, and higher is longer: from about 0.2 to 15 seconds, `.5` unless you set it |
| `position` | Where it is struck: hollow in the middle, at `.5`, and thin near the ends |

| `structure` | Low | Middle | High | Unless you set it |
| --- | --- | --- | --- | --- |
| `modal` | A bowl or a gong | A string from `.25` to `.3`, then plates and bells | A metal bar at `.78`, as in a glockenspiel | `.78` |
| `string` | Slack, as a rubber band: it starts too high, sags to its pitch, and buzzes | A plain string at `.5` | Tight, as a wire that clangs | `.5` |
| `sympathetic` | The others are one or two octaves lower | The note, the fifth and the octave, at `.4` | Up to two octaves higher | `.4` |

- **They ring until they are over,** as samples do. `clip(1)` ends each note when the next one starts, and `release` where the note does.
- **How many ring at once.** For each track, 16 of `modal`, 16 of `string` and 4 of `sympathetic`. After that, the oldest one makes place.
- **A slack string needs time** to get to its pitch, so it suits basslines and drums more than fast melodies and chords.
- **For accents that are brighter too,** as on a real instrument, use one pattern for both: `const hit = "1 .5 .7 .4"`, and then `.velocity(hit).brightness(hit.mul(.6))`.
- **Strudel's `fm`** doesn't work on them.

### Glide

`glide` makes a note of any of these synths slide from the one before it. The number is how many seconds that takes:

```js
lead: note("c3 eb3 g3 bb3").s("dco").glide(.2)
// only the last note of each four, as on a TB-303
acid: note("c2 c2 c3 g2").s("dco").glide("0 0 0 .1").lpf(400).lpq(12).lpenv(4)
```

- **It never takes longer than the note.** After a rest, it still slides from the last one that played.
- **Chords** slide note by note, in the order in which they are written.
- **Without the mixer,** give each track that uses it an orbit of its own, as in `.orbit(2)`.

## Patterns

Functions, signals and LFO shapes for patterns, which work with any sound.

### Strum

`strum` plays the notes of a chord one after the other, as a hand does on a guitar or a harp. The number is how many seconds there are between the first and the last:

```js
guitar: note("<[a2,e3,a3,c4,e4] [f2,c3,f3,a3,c4,f4]>")
  .struct("x ~ x x ~ x x x")
  .strum("[.06 -.06]*4")        // down on the beat, and up between two of them
  .velocity("[1 .7]*4")
  .s("string").clip(1)
harp: chord("<Am7 F^7>").voicing().strum(.8).s("string").damping(.8)
```

- **Up and down.** Write the notes from low to high. A negative number starts with the last one.
- **The rhythm is that of the chords.** So the hand can keep going up and down, while `struct` picks the strokes that hit the strings.
- **It's for the notes before it,** not for those that you add after it, as with `superimpose`.

### Mutate

`mutate` repeats the first cycle of a pattern, and replaces some of its steps by those of later cycles. The melody stays recognizable, and now and then one of its notes is another, as on a Turing Machine:

```js
// every note is replaced about once in 8 cycles
drift: n(irand(8).segment(8)).mutate(time.slow(8)).scale("C:minor").s("triangle")
// by hand: turn the knob until you like it
hold: n(irand(8).segment(8)).mutate(knob('hold.drift', 0, 0, 16)).scale("C:minor").s("triangle")
// away from the first loop for 16 cycles, and back to it
back: n(irand(8).segment(8)).mutate(tri.slow(32).range(0, 2)).scale("C:minor").s("triangle")
```

- **The number is how far the loop has changed.** At 0 it is the first one, at 1 every step has been replaced once, and in between it is some of them.
- **The same number is always the same loop.** So a melody that you found with a knob stays, and you can write its number in the code.
- **It works on any pattern that differs from cycle to cycle,** such as `s("bd*8").degradeBy(.4)`. One that is the same every cycle stays as it is.
- **Signals** such as `irand(8)` need `segment` before it.
- **Longer loops:** `.fast(4).mutate(...).slow(4)` loops 4 cycles.

### Branch

`branch` plays a melody that you wrote, and then variations of it, each made from the one before. So it wanders off and comes back, as with the Qu-Bit Bloom:

```js
// the melody, and three variations
tree: n("0 2 4 1 5 3 2 7").branch(3).scale("C:minor").s("triangle")
// by hand: each path is another set of variations
paths: n("0 ~ 4 2 [5 4] 2 ~ 1").branch(3, knob('paths.path', 0, 0, 7, 1)).scale("D:dorian").s("sawtooth").lpf(900)
// another path each time around, and a random melody that changes with it
wood: n(irand(8).segment(8)).branch(3, irand(8)).scale("C:minor").s("triangle")
```

- **Each variation takes a cycle.** So with 3 of them, the melody is back every 4 cycles.
- **The path is a number,** which chooses one of two changes for each variation. The same path always gives the same melody. With 2 variations there are 4 paths, with 3 there are 8, and with 4 there are 16, all counted from 0.
- **The changes:** the first variation is two steps higher, or starts from the middle note. The second is backwards, or upside down. Then these two pairs take turns.
- **It comes before `scale`,** as it moves the numbers of `n`. Without numbers, as in `s("bd ~ sd bd")`, only the rhythm changes.
- **A melody of several cycles** goes on by one each time around. To play all of it first, use `.fast(2).branch(3).slow(2)` for one of 2 cycles.
- **`branch` or [`mutate`](#mutate)?** `mutate` replaces single notes by those of later cycles, and `branch` changes the whole of a melody that stays the same.

### Lengths

`lengths` gives each note a length of its own, in cycles, and the next note starts when it ends. So the rhythm comes from the notes, and not from the cycle:

```js
// five notes against four lengths, so they meet again after 20 notes
uneven: n("0 4 2 7 5").lengths("<.25 .5 .125 .75>").scale("C:minor").s("triangle")
// no rhythm at all, and a knob for how slow it is
free: n(irand(12).late(9)).lengths(rand.mul(knob('free.slow', 1, .1, 4)).add(.1)).scale("D:dorian").s("sine").release(.5)
```

- **It counts notes, not time.** The notes come in turn, and so do the lengths. Rests don't matter, and a chord counts as one. For silences, use `degradeBy` after it, or `clip(.5)`.
- **Signals** such as `rand` give their value when a note starts, and don't need `segment`.
- **Chance is the same everywhere at the same moment.** So with `irand` and `rand`, high notes would be long and low ones short. `late(9)` on one of them takes them apart. It can be useful too: `const long = rand.range(.2, 2)`, and then `.lengths(long).lpf(long.mul(1000))` makes long notes brighter.
- **A knob** changes the next notes.
- **The shortest length** is 1/64 of a cycle.
- **`lengths` or [`trigBy`](#trigs-from-other-sounds)?** With `lengths`, the code decides when the next note comes, and with `trigBy`, another sound does.

### Open

`open` sets how many notes of its scale a melody has. The most important ones come first: the root, the fifth, the third, the seventh, and then the second, the fourth and the sixth, which are the 9th, the 11th and the 13th of a chord. Each note goes to the nearest one that is there, so the melody keeps its shape while it opens from a drone, and closes again:

```js
// by hand: from the root to the whole scale
bloom: n(irand(12).segment(8)).scale("C:minor").open(knob('bloom.open', 3, 1, 7)).s("triangle")
// by itself, over 16 cycles
tide: n(lorenz.x.slow(4).range(0, 14).segment(8)).scale("D:dorian").open(sine.slow(16).range(1, 7)).s("triangle")
// a melody that you wrote, a bit more of it in each cycle
steps: n("0 2 4 5 7 5 4 2").scale("C:<minor lydian>").open("<1 3 5 7>").s("sine")
```

- **It comes right after `scale`,** and follows it when the scale changes.
- **Chords open too:** `n("[0,2,4,6,8,10,12]").scale("C:dorian").open(5)` is a ninth chord, and 7 a thirteenth. In major, the 11th clashes with the third, and `lydian` avoids that.
- **Between two whole numbers,** some steps have the next note already, so the notes change one at a time as you turn a knob.
- **For a chord progression,** give the root of each chord and the mode that has the same notes: `scale("<C:major F:lydian G:mixolydian>")` stays in C major, and opens from the root of each chord.

### Tie

`tie` joins equal notes that follow each other into one long note, as a tie does in sheet music. So a line only plays when it gets to another note, and its movement makes the rhythm too:

```js
// the line decides when the next note comes, and the knob how often
ebb: n(lorenz.x.slow(4).range(0, 14).segment(16)).scale("C:minor").open(knob('ebb.open', 5, 1, 7)).tie().s("sawtooth").lpf(900)
// the notes that two chords share go on, and only the others move
pad: chord("<C Am F Fm>").voicing().tie().s("sawtooth").lpf(800).attack(.1).release(.3)
```

- **Only the note and the sound have to be equal.** The long note has the settings of its first step, so `gain`, `lpf` and the like belong after `tie`.
- **It starts over every 4 cycles,** so a note that doesn't change is played again then.
- **With a knob before it,** a note that rings already lasts as long as it was going to, and the new ones come on top.

### Trail

`trail` plays each note together with those that came just before it. So a melody makes its own chords, and runs through them one step behind the other, like a canon. In modular terms, it is an analog shift register, of which each output has an oscillator:

```js
// the last three notes, as a chord that changes one note at a time
choir: n(irand(10).segment(4)).scale("D:dorian").trail(3).tie().s("sawtooth").lpf(700).attack(.2).release(.5)
// a synth and a place for each of them, where 0 is the newest
canon: n("0 4 2 7 5 ~ 9 6").scale("D:dorian")
  .trail(3, (x, i) => x.s(["triangle", "sawtooth", "sine"][i]).pan([.5, .2, .8][i]).gain([1, .4, .7][i])).lpf(1500)
// by hand: from the melody alone to five notes
thick: n(irand(12).segment(8)).mutate(time.slow(8)).scale("D:dorian").trail(knob('thick.trail', 2, 1, 5)).s("triangle").decay(.2).sustain(0)
```

- **It counts notes, not time.** Rests don't matter, and a chord counts as one.
- **All of them play in the rhythm of the newest,** and last as long as it does. With [`tie`](#tie) after it, each note rings for as long as it is among the last ones instead.
- **The same note twice** is louder, as with two oscillators. `tie` makes one of them.
- **With a knob before it,** the earlier notes change too, as if the knob had always been where it is now.
- **With a knob or a pattern for the number,** the most is 8.

### Chaos

`lorenz` and `rossler` are signals between an LFO and randomness. They go around about once per cycle, but never the same way twice. Each has three, `x`, `y` and `z`, which belong together: settings that follow them move as one.

```js
swarm: note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).lpq(lorenz.z.slow(2).range(0, 12)).pan(lorenz.y.slow(2))
accents: note("c3 eb3 g3 bb3").fast(4).s("triangle").gain(rossler.z.slow(2).range(.4, 1)).lpf(rossler.x.slow(2).rangex(400, 3000))
master(x => x.lpf(lorenz.x.slow(8).rangex(2000, 16000)))
```

- **`lorenz`** circles on one side for a while, and flips to the other when you don't expect it.
- **`rossler`** goes around evenly, but for `z`, which stays close to 0 until it suddenly jumps up. That suits accents.
- **They go from 0 to 1,** as `sine` and `perlin` do, and the same cycle always plays the same.
- **A note takes its value when it starts,** so long notes don't move. The [random LFOs](#random-lfos) do that.

### Random LFOs

`lfo` gets two more shapes, which get to a new random value each time that it goes around, also while a note rings:

- **`"steps"`** jumps there and holds it. That is sample and hold, as in the burbling filter of old synths.
- **`"drift"`** glides there. Slow, it keeps a drone alive, and fast, it makes it tremble unevenly.

```js
burble: note("<c2 ab1>").s("sawtooth").lpf(900).lpq(8).lfo({ c: 'lpf', shape: 'steps', sync: 8, depth: 1.6 })
robot: note("c3").s("complex").lfo({ c: 'warp', shape: 'steps', rate: knob('robot.rate', 6, .5, 30, 'log'), depthabs: .8 })
drone: note("<c2 g1>").s("complex").warp(.3).lfo({ c: 'warp', shape: 'drift', rate: .7, depthabs: .5 }).lfo({ c: 's', shape: 'drift', rate: 3, depth: .01 })
```

- **`sync` or `rate`** is how many values there are: in a cycle, or in a second. [Knobs](#knobs-in-an-lfo) move it.
- **Two with the same `rate` move together.** For other values, give one a `phaseoffset`, such as 100.
- **Other LFOs have them too:** `lpshape`, `hpshape`, `bpshape`, `tremoloshape`, `warpshape` and `wtshape`, as in `.lpf(900).lpsync(8).lpshape("steps")`. Those of `warpshape` and `wtshape` differ each time you play.
- **For a value for each note,** you don't need them: `lpf(rand.range(200, 3000).segment(4))` takes 4 in a cycle, and holds them.

### Following other sounds

`levelOf` follows how loud another track is, as an envelope follower does. So one track moves any control of another. With the [live input](#live-input), your voice does, and `pitchOf` follows its notes:

```js
drums: s("white*8").decay(.05).sustain(0).gain("1 .3 .6 .3 1 .3 .8 .5")
// the drums open the filter of the pad
opens: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("sawtooth").lpf(levelOf('drums', 200, 4000, 'log'))
// the other way around: this one makes place for them
hides: note("<g4 c5>").s("triangle").gain(levelOf('drums', .8, .1))
// a synth that sings your melody, in the scale
sings: s("supersaw*8").note(pitchOf('liveinput', "C:minor"))
```

| Function | What it gives |
| --- | --- |
| `levelOf(track, min, max, curve)` | How loud the track is, from `min` at -50 dB to `max` at -10 dB. `curve` is `'lin'` or `'log'`. With `'liveinput'`, it is how loud you sing. |
| `pitchOf('liveinput', scale)` | The note that you sing, or without a scale the exact pitch |

- **For a track, it needs the [mixer](#performance-mixer),** which knows the tracks by their name. Notes that ring follow it too, on the same controls as [live knobs](#live-knobs), when it is right on the control: `lpf(levelOf('drums', 1, 2).mul(400))` waits for the next note.
- **It hears what you hear** of the track, after its effects and its mute. So a muted track doesn't move anything.
- **It is a little late,** by a few hundredths of a second, as it has to hear the sound first. To make place for a kick, Strudel's `duck` is quicker.
- **For your voice,** the live input has to be on, but you don't have to hear it. It works without the mixer, but then notes that ring don't follow it.
- **For a melody that you sing, use long notes or many short ones.** Strudel plans notes up to 0.3 seconds ahead, so a new one starts with your pitch from then. While you don't sing, `pitchOf` plays no new notes.
- **`pitchOf` doesn't follow tracks,** as the code has their notes: give both tracks the same pattern, as in `const line = "c3 eb3 g3"`.
- **Tracks that share an orbit,** because both set the same one, are heard together.

### Trigs from other sounds

`trigBy` plays the next note of a pattern each time that another track makes a hit. So its rhythm is what you hear of that track, and the notes keep going around by themselves:

```js
beat: s("white*8").decay(.05).sustain(0).gain("<[1 0 0 .8 0 0 1 0] [1 0 .7 0 0 .9 0 0]>")
melody: n("0 2 4 7 5 4 3").scale("C:minor").trigBy('beat').s("triangle").decay(.3).sustain(0)
// waits for the next 1/8, so it answers
answers: n("7 9 11").scale("C:minor").trigBy('beat', 1/8).s("sine").decay(.2).sustain(0).haze(.4)
```

With `'liveinput'`, you play it by tapping on the microphone, or on the table next to it:

```js
taps: n("0 2 4 7 5 4 3").scale("C:minor").trigBy('liveinput').s("string")
```

And two tracks can keep each other going, once something starts them. `late` is how long each one waits:

```js
ping: stack(n("0 4 2 7 3").scale("C:minor").trigBy('pong').late(3/16), n("0 ~ ~ ~").scale("C:minor").slow(4)).s("triangle").decay(.2).sustain(0)
pong: n("7 5 9 4").scale("C:minor").trigBy('ping').late(1/8).s("sine").decay(.2).sustain(0)
```

- **At once, or on a grid.** By itself, the note comes about 0.03 seconds after the hit. The second value is a grid in cycles, and then it waits for the next place on it, with one note for each place.
- **Only the loud hits:** the third value is how loud one has to be, in dB, and -40 unless you set it. `trigBy('beat', 0, -20)` leaves out the soft ones. A knob finds the right level by ear, such as for your microphone: `trigBy('liveinput', 0, knob('taps.level', -30, -50, -5))`. Each `trigBy` has its own.
- **A hit** is a sudden rise of the level, at most 20 times a second. So it suits drums, plucks and taps, and not notes that flow into each other or swell. It hears the track after its effects and its mute.
- **It counts notes, not time.** Rests don't matter, a chord counts as one, and each note is as long as it is in the pattern. It starts over when you evaluate, and when playback stops.
- **What comes after it** works as usual: `trigBy('beat').off(1/8, x => x.add(note(12)))` adds an echo to each note.
- **When the hits are in the code already,** Strudel's `struct` is exactly on time: `const beat = "x ~ x x"`, and then `.struct(beat)` on both tracks. `trigBy` is for what only the sound knows, such as your voice, [grains](#grains), a [loop](#looper) or `degradeBy`.
- **For a track, it needs the [mixer](#performance-mixer),** which knows the tracks by their name. For taps, it only needs the live input.

### Jamming

`jam()` is a track that you play on the letters of your keyboard. What you record becomes notes in the code. It needs the [mixer](#performance-mixer):

```js
lead: jam().scale("C:minor").s("complex").warp(.4).sustain(.8).release(.2)
```

Evaluate it, and press Alt+J. Until you press that again, the letters play notes and nothing is typed. The shortcuts with Alt still work. Loading another pattern turns it off too, and drops what you are recording.

| Keys | What they do |
| --- | --- |
| A to ; | The white keys. W, E, T, Y, U, O and P are the black ones. |
| Z and X | An octave lower or higher |
| C and V | Less or more velocity |
| R | Record [live](#recording-what-you-play), and again to write it into the code |
| Shift+R | Record by step |

- **A note lasts** for as long as you hold its key, and 30 seconds at most. When you let go, its volume and its filter go through their release.
- **What comes after it** works as with any notes, also for what you record: a `scale` moves each note to the nearest one in it, and `.add(note("0,7"))` adds a fifth.
- **What moves notes in time,** such as `fast`, `late`, `swingBy`, `off`, `ply` or `arp`, is for what you recorded. A note that you play starts right away, without the copies that come later, and with some of these it doesn't sound at all. For echoes as you play, use `delay`.
- **Any sound** works. One that rings by itself, such as `string` or a sample, is cut short when you let go, so give it a longer `release`.
- **The music can be stopped,** once you evaluated the code.
- **Several tracks** with `jam()` all play the same notes.

#### Recording what you play

- **Live,** with R, it goes around over 4 cycles. You hear what you recorded, and each round adds to it. \- and = make it shorter or longer.
- **By step,** with Shift+R, each note or chord goes on the next step, however long you take. Space is a rest, or makes the notes that you hold a step longer.

| Keys | While you record |
| --- | --- |
| \[ and \] | Longer or shorter steps, from a whole cycle to 1/32 of one |
| 1 | By step: fit all steps in one cycle, however many there are. So 5 of them are a quintuplet. |
| 2 | Straight steps |
| 3 | Triplets, three steps in the time of two. 1/8T is 12 steps in a cycle. |
| Delete | Take out the last note or step. Hold it for more of them. |
| Enter, or R | Write it into the code |
| Esc | Drop it |

The length of the steps only counts when you write, so you can still change it after playing.

What you recorded is written in place of `jam()`, such as `note("<c4 ~ [eb4,g4]@2>*16")`, with a `velocity` if that isn't 1. It plays on meanwhile. Evaluate the code to play it from there, and change it as you like. Undo in the editor brings back `jam()`.

## Live input

`s('liveinput')` plays your microphone or line input, as a sound like any other:

```js
voice: s("liveinput").tunescale("C:minor").tunespeed(.1).room(.4)
```

Turn it on with Alt+M in the mixer, or with `liveInput.start()` in the browser's console. **Use headphones,** as it doesn't cancel echoes. The mixer shows `● mic`, with the note that you sing and the one that it is corrected to.

| In the console | |
| --- | --- |
| `liveInput.start()`, `.stop()`, `.toggle()` | Turns it on and off |
| `liveInput.setBoost(12)` | Makes it louder, in dB. The input level in the settings of your computer is better, as this makes the noise louder too. |
| `liveInput.setGate(-45)` | Silences all that is quieter, in dB, such as the noise of the room. Raise it from -80 until the room is silent. -100 turns it off. |
| `await liveInput.devices()` | The devices, with their `id`. `liveInput.start(id)` chooses one, and `liveInput.start('default')` goes back. |
| `liveInput.status()` | Whether it runs, and its settings |

All of it is remembered after a page reload. Without the mixer, give each track that uses the input an orbit of its own, as in `.orbit(2)`.

### Pitch and formants

Start from one of these:

```js
// robotic
voice: s("liveinput").tunescale("C:minor")
// natural: takes a moment to get to the note, and keeps your vibrato
voice: s("liveinput").tunescale("C:minor").tunespeed(.1).tunevibrato(1)
// another voice, in the scale: higher and from a smaller throat, or the other way around with both below 0
voice: s("liveinput").tunescale("C:minor").tunespeed(.1).tuneharmony(5).formant(2.5)
// harmonies: you, with a third and a fifth above, in the scale
voice: s("liveinput").tunescale("C:minor").tuneharmony("[0,2,4]").tunedrift(.5)
// a choir that sings chords
choir: s("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>").tunebreath(0).tunedrift(.7)
```

These do most of the work:

| Control | What it does |
| --- | --- |
| `tunescale` | Corrects the voice to a scale, by the names that `scale` uses. For all twelve notes, use `tuneamount(1)` instead. |
| `tunespeed` | How long it takes to get to the note, in seconds. 0, the default, is the hard, robotic effect. From about 0.15, vibrato and slides start to come through. |
| `note`, `freq` | Corrects the voice to this note instead, in the octave closest to the voice. Each note of a chord is a voice. |
| `tuneharmony` | Moves the voice by steps of the scale, up or down, an octave at most. 2 is a third above, and 0 the voice itself. |
| `tunetranspose` | Moves the pitch by semitones, up to 12 up or down. Strudel's own `transpose` does nothing here. |
| `formant` | Moves the vowels by semitones, but not the pitch: up sounds like a smaller singer, down like a larger one |

And these are for fine-tuning:

| Control | What it does |
| --- | --- |
| `tuneamount` | How much of the correction there is, from 0 to 1. In between, held notes stay partly out of tune. |
| `tunevibrato` | Keeps your vibrato at 1, flattens it at 0, and boosts it up to 3. Without it, vibrato is corrected like the rest. |
| `tunehumanize` | Slows the correction down on held notes, from 0 to 1, so that they start in tune and then move |
| `tuneflex` | Only corrects close to a note, from 0 (everywhere) to 1 (very close), so that slides and bends come through |
| `tunebreath` | How loud everything without a pitch is, from 0 to 1, mostly breaths and some consonants. 0 suits a choir, and around 0.3 a lead voice. |
| `tunedrift` | How far the notes of a chord drift apart, from 0 to 1, so that they sound like several singers |

- **For a more natural sound,** try `tunespeed`, `tunevibrato(1)`, `tunehumanize` and `tuneflex`, in this order, and stop when it sounds right.
- **For another voice,** formants move much less than the pitch. From male to female, try `tunetranspose` from 7 to 12 with `formant` from 1.5 to 3, and the same below 0 for the other way. One knob can move both: `.tunetranspose(knob('pitch', 0, -12, 12, 1)).formant(knobLink('pitch', -3, 3))`.
- **For several tracks,** put what they share in a function:

  ```js
  const sing = (x) => x.tunescale("C:minor").tunebreath(.3)
  lead: sing(s("liveinput")).tunespeed(.1)
  high: sing(s("liveinput")).tuneharmony(2).gain(.5)
  ```

- **One singer at a time.** Several voices or instruments at once aren't corrected, and neither are whistles and other pure tones.
- **The first 10 to 20 ms** of a note aren't corrected yet, as its pitch isn't known.

### Takes

A take is the live input, or a track of yours, recorded in time with the pattern. There are nine, which play as the sounds `take1` to `take9`:

```js
// four cycles, as you sang them
voice: s("take1").slow(4)
// chopped, and every other part reversed
voice: s("take1").chop(16).slow(4).speed("<1 -1>*8")
// sung as chords, long after you sang it
choir: s("take1").slow(4).note("<[c3,eb3,g3] [c3,f3,ab3]>").tunebreath(0)
// a texture that you recorded, cut into 8 pieces, in another order
pieces: s("take2").slice(8, "0 3 5 2 <6 1> 3 7 4").clip(1)
```

**To record a track,** solo it first. While something is soloed, a take records that instead of the live input, and the mode line shows its name. So you can build a texture with [`looper`](#looper) and grains, and then play it as a new sound. See [which of the two to use](#looper-or-take).

| Keys | Console | What it does |
| --- | --- | --- |
| Alt+T, then 1-9 | `liveInput.recordTake(1)` | Records a take, of what is soloed or else the live input. The same again cancels it. |
| Alt+T, then - or = | `liveInput.setTakeLen(4)` | How many cycles a take lasts, from 1 to 64 |
| Alt+T, Delete, then 1-9 | `liveInput.clearTake(1)` | Clears a take. Delete twice, or `liveInput.clearTakes()`, clears all of them. |
| Alt+Z | `liveInput.undoTake()` | Undoes the last change |
| Alt+T, then E | `liveInput.exportTakes()` | Downloads the takes as files |
| Alt+T, then I | `liveInput.importTakes()` | Adds audio files as takes. Files named `take1` to `take9` replace that take. |
| | `liveInput.takes()` | The takes there are, by number |

- **In time.** Recording starts at the next cycle that is a multiple of its length, and the mode line counts down to it.
- **A track is as you hear it,** in stereo and with its effects, but without those of [`master`](#master-effects), as the take goes through them when it plays. What still rings when it starts is on it too. With `gain(1)`, it is as loud as the track was.
- **Your voice is as you sang it,** after the gate and the boost, but without the pitch correction and effects. All [pitch controls](#pitch-and-formants) work on a take, so the notes can still change.
- **At another tempo,** use `.loopAt(4)`, which also changes the pitch, or chop it.
- **They stay in this browser,** and don't travel with a link that you share. Export them to keep or move them.

### Input as a control

Your voice can move other sounds, also when you don't hear it. [`levelOf` and `pitchOf`](#following-other-sounds) in `patterns.js` follow it:

```js
// how loud you sing opens the filter
pad: note("<[c3,eb3,g3] [c3,f3,ab3]>").s("sawtooth").lpf(levelOf('liveinput', 200, 4000, 'log'))
// a synth that sings your melody, in the scale
lead: s("supersaw*8").note(pitchOf('liveinput', "C:minor"))
```

### Vocoder

`.vocoder(16)` makes any sound say what you say. The sound is the synth's, and only the vowels and consonants are yours.

```js
// a pad that talks
pad: note("<[c3,eb3,g3] [c3,f3,ab3]>").s("supersaw").vocoder(20)
// drums that move with your voice
drums: s("hh*16").vocoder(8)
// a take as the voice, which isn't heard itself
words: s("take1").slow(4).bus(1).dry(0)
robot: note("c2").s("sawtooth").vocoder(16).vocoderbus(1)
```

| Control | What it does |
| --- | --- |
| `vocoder` | Turns it on, with this number of bands, from 4 to 40. More are clearer, fewer more robotic. |
| `vocoderbus` | Takes the voice from this bus of Strudel, instead of the live input. Any track can play into it, with `.bus(1)`. `vocoder("16:1")` sets both. |

- **Use sounds with many harmonics,** such as `sawtooth` and `supersaw`, and long, low notes. They are the easiest to understand.
- **Too quiet?** Use `liveInput.setBoost(dB)`.
- **Load.** With 16 bands, each note takes about 0.4% of a processor core, and twice that in stereo.

### Latency

What you hear is late by the sum of these. On a MacBook Air with its own microphone and speakers:

| Part | Delay | |
| --- | --- | --- |
| Input | up to 10 ms | `liveInput.status().latency` tells what it got, in seconds |
| Pitch and formants | 0 to 10 ms | Only with these controls, and less for higher voices |
| Output | about 40 ms | `mixer.diag().outputLatency`. The browser and the device decide. |

- **Avoid Bluetooth,** for both the microphone and the headphones. It can add far more than all of the above.
- **To hear yourself without any delay,** use the direct monitoring of an audio interface, and play only the harmonies in Strudel.
- **To make the output faster,** put these lines at the top of your prebake, and reload the page. The MacBook Air goes from 40 to 32 ms. Remove them if the sound crackles.

```js
globalThis.AudioContext = class extends AudioContext {
  constructor(options) {
    super({ latencyHint: 0, ...options })
  }
}
```

## Vim clipboard

Makes Strudel's Vim mode use the system clipboard, as `set clipboard=unnamedplus` does.

- **Out.** Everything that you yank, delete or change also goes to the system clipboard, unless you name a register: `"ayy` leaves it alone.
- **In.** `p` pastes what is in the clipboard, wherever you copied it. Register `+` is the same.
- **Permission.** The browser may ask before it lets the page read the clipboard. If you refuse, yanks still go out.

## Theme

A red cursor, also as Vim's block, and an active line in the selection color of your Strudel theme.

## Strudel fixes

Fixes for clear bugs in Strudel, until it has them itself. Patterns that already play as they should sound the same.

- **Missing notes.** A note of `pulse`, `bytebeat` or `goabd`, an LFO or an envelope could stay silent when the browser was busy.
- **Silent notes with a filter.** Now and then, a note with a filter was silent from start to end, most of all in fast ones.
- **Silent tracks with a delay.** A filter that moves very fast can break. With `delay`, its track then stayed silent, even with other code.
- **Hydra in a window that changes size.** The picture was cropped or stretched until you reloaded the page.
