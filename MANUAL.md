# Manual

Each feature works on its own. See the [README](README.md) for how to install them.

| Feature | File | What it does |
| --- | --- | --- |
| [Performance mixer](#performance-mixer) | `mixer.js` | Mute, solo, scenes, fills and knobs, from the keyboard and on screen |
| [Master effects](#master-effects) | `master.js` | Effects on the whole mix, such as a compressor, a limiter or a filter over everything |
| [Effects](#effects) | `effects.js` | A worn tape and its wear, other tape speeds, repeats, a tape stop, grains, echoes that wear out and a reverb that climbs |
| [Synths](#synths) | `synths.js` | An oscillator with three waves and hard sync, one that folds a sine, strings and bells, notes that slide, and a low-pass gate |
| [Patterns](#patterns) | `patterns.js` | Strummed chords, loops that change bit by bit, scales that open, notes that go on, chords from the last notes of a melody, and chaotic and random movement, with any sound |
| [Live input](#live-input) | `live-input.js` | Plays your microphone or line input, corrects its pitch, sings harmonies, records takes, and makes synths talk |
| [Vim clipboard](#vim-clipboard) | `vim-clipboard.js` | Shares yanks between Strudel's Vim mode and the system clipboard |
| [Theme](#theme) | `theme.js` | A red cursor, and an active line in the color of the selection |
| [Strudel fixes](#strudel-fixes) | `strudel-fixes.js` | Fixes for clear bugs in Strudel itself |

Evaluating the prebake again first undoes what the previous run of a feature did, so nothing piles up.

## Performance mixer

Elektron-style mute, solo, scenes, fills and knobs for Strudel, played from the keyboard and shown on screen. This part covers what it does, its API, and everything it adds to or changes in Strudel and the browser.

### 1. Quick start

```js
bass: note("c2 eb2 g2").s("sawtooth")
  .lpf(knob('bass.lpf', 800, 100, 5000, 'log'))
  .fill(note("c2*8"))

hats: s("hh*8").fillAdd(s("hh*16").gain(0.6))
```

Evaluate it, hold Alt and press 1 to mute `bass`, hold Alt and tap F to play the fills for one grid unit. Hold Alt and `/` at any time to list every shortcut. The help panel is generated from the keymap, so it is always current.

### 2. Tracks

Every `$:` or `name:` block is a track. The mixer wraps each one when it is evaluated.

| Label in the code | Track key | Notes |
| --- | --- | --- |
| `bass:` | `bass` |  |
| `$bass:` | `$bass` | A different track from `bass` |
| `$:` | `$0`, `$1`, ... | Anonymous blocks, numbered in order |
| `_bass:` or `bass_:` | `bass` | Starts muted |
| `S$bass:` | `$bass` | Starts soloed |

- **Numbering.** Alt+1..9 address tracks in order of appearance. The dock shows the numbers.
- **Names.** Mutes, solos and scenes belong to the name of a track, not to its code. This is on purpose:
  - `$:` blocks are numbered in order. Adding, removing or moving one shifts the numbers of those below it, and what is stored for a number then applies to another block. Give a track a name to keep its mutes and scenes.
  - A renamed track is a new track, and starts without those of its old name. They apply again if you change the name back.
- **Markers** (`_`, trailing `_`, `S$`) only take effect when they change, so mutes you toggled by hand survive re-evaluation. The marker is stripped before Strudel sees the label, so Strudel does not silence the block itself.
- **Errors.** When your code has an error, the previous code keeps playing, and its tracks and knob values stay as they were.
- **Deleted tracks.** The solo of a deleted track is ignored, so the other tracks are heard again. It is remembered, and applies again if the track comes back.
- **Orbits.** Each track gets its own orbit, starting at 20 and reused after a track is deleted, unless the pattern sets `.orbit(n)`. Numbers that your code uses itself are skipped: a track that already had one moves to another from its next note. A separate orbit means a separate reverb and delay. Muting a track that shares its orbit silences its next notes, see section 12.
- **Ducking.** A muted track keeps playing into closed gates but loses its `duckorbit`, `duckattack` and `duckdepth` controls, so a muted kick does not pump the pad.
- **Track headers.** In the [dock](#8-dock), green is playing, red is muted, yellow is soloed, grey is silenced by someone else’s solo. A dot marks a state that differs from the active scene, and a dashed outline marks a queued change.

### 3. What the mixer adds to Strudel

#### Functions

| Function | Description |
| --- | --- |
| `knob(name, def, min, max, curve)` | A live control. Returns a signal. `min` defaults to 0, `max` to twice `def` (or 1), `curve` to `'lin'`. `'log'` needs `min > 0`. A number instead of a curve is the size of the knob's steps, as for Strudel's `slider`: `knob('pitch', 0, -12, 12, 1)`. |
| `knobLink(leader, min, max, curve, label)` | A follower of the `leader` knob, mapped onto its own range and curve. A reversed range (min above max) inverts it. Shown as a dimmed dial. |

#### Pattern methods

| Method | Description |
| --- | --- |
| `.fill(alt)` | While a fill is on, replaces the main events with `alt`. `alt` is a control pattern such as `note(...)` or `s(...)`, or a function that makes one from the track, as in Strudel's `every`: `.fill(x => x.ply(2))`. |
| `.fillAdd(extra)` | While a fill is on, plays `extra` on top of the main events. It can be a function too: `.fillAdd(x => x.add(note(12)))` adds an octave above. |
| `.fillSet(locks)` | While a fill is on, the control values in `locks` replace the event’s own (parameter locks). |
| `.perFill()` | Makes a cycle of this pattern last one [fill](#fills-that-take-turns): `.fill(x => x.ply("<2 4>".perFill()))`. |

Put `.fill(...)` before any chain that should apply to both versions. A function gets what comes before it. Do not set the same parameter inside `alt` and in a shared chain after it.

### 4. Keyboard

Every shortcut is Alt plus a key. Keys are read by physical key code, so they work the same on macOS.

| Keys | Action |
| --- | --- |
| 1-9 | Mute track N. With Shift, solo it. |
| 0 | Clear all mutes. With Shift, clear all solos. |
| . | Mute everything |
| Q, then 1-9 | Recall scene. In momentary mode, only while you hold the digit. With Shift, store the current state into it. Delete then a digit clears that scene. Delete twice clears all scenes. E exports the scenes to a file, and I imports them. |
| W, then 1-9 | [Morph](#morphing) to a scene. R morphs back to the active one, and Shift+R to what you had before the last recall or revert. With - and =, set how many cycles it takes. |
| T, then 1-9 | Tracks 10-18: mute, or solo with Shift |
| F | Tap for a one-shot fill. Hold for a continuous fill. |
| K, then 1-9 | Select the knob with that number. With Shift, give that number to the selected knob. Delete then a digit clears that number. Delete twice clears all of them. Each pattern has its own numbers. They belong to the names of the knobs, so they stay when the code changes. |
| \[ and \] | Previous and next knob on screen: \] goes right, and then down. Hold it to keep going. |
| - and = | Nudge the selected knob down and up. Holding accelerates. Ctrl makes the steps fine. |
| Backspace | Snap the selected knob back to its saved value |
| R | Revert to the active scene. With Shift, restore what you had before the last recall, revert or morph, and the scene that was active. |
| S | Save what you hear into the active scene, at once in every mode |
| G | Cycle the [fill grid](#6-fills), which changes when you release Alt |
| B | Cycle [launch quantization](#launch-quantization): off, 1, 2, 4 or 8 cycles. It changes when you release Alt. |
| Tab | Switch between immediate and momentary [mode](#modes) |
| P | [Prepare](#preparing-changes) several changes: what you press next lands together, when you release Alt |
| Z | Undo the last change, whether to the [scenes](#5-scenes) or the [takes](#takes): store, save, record, clear or import. Also saves a [recording](#9-recording) that you just deleted. Only the very last one: pressing it again does nothing. |
| Esc | Cancel queued changes, and stop a morph |
| C | Start or stop [recording](#9-recording). With Delete, stop without saving it. |
| H | Show only the tracks, hide the dock, or show all of it |
| L | Toggle the [live input](#live-input), when that feature is installed |
| V, then 1-9 | Record a [take](#takes) of the live input, or cancel it. With - and =, set how many cycles it lasts. Delete then a digit clears that take, and Delete twice clears all of them. E downloads the takes as files, and I imports audio files as takes. |
| / (hold) | Show the help panel |

#### Modes

- **Immediate.** Every change applies at once.
- **Momentary.** A track is muted or soloed only while its key is down. The first key of a chord decides the direction: if it is audible the chord mutes, if it is muted the chord opens. In this mode Alt+. is a momentary mute-all, and a [scene](#5-scenes) also only lasts while you hold its key.

The mode is saved and restored across page reloads.

#### Preparing changes

To change several things at the same moment, hold Alt, press P, and then what you want to change. It all lands together when you release Alt. For example, hold Alt and press P, 1, 3, T+2 to change tracks 1, 3 and 11 at once.

- **What it takes.** Mutes, solos, scene recall, morphs, revert and restore. They show dashed outlines, and the mode line says `RELEASE to apply`. Esc cancels them.
- **In both modes.** In momentary mode, prepared changes last, and P ends what you hold.
- **Only this once.** After you release Alt, everything is as before. For a combination that you use more often, store a [scene](#5-scenes).

#### Launch quantization

With Alt+B, changes land on the next multiple of 1, 2, 4 or 8 cycles instead of at once. It is off by default, and saved across page reloads. The mode decides how changes are collected, launch quantization decides when they land.

Alt+B goes through the settings, and the one you stop at applies when you release Alt, or press another key. Until then, the mode line shows all of them, with that one inverted. Alt+G does the same for the [fill grid](#6-fills), and Alt+H for what the [dock](#8-dock) shows. What is already waiting then moves to the next boundary of the new setting, or lands at once when you turn it off. A [morph](#morphing) keeps its start and end.

- **Immediate.** Each change waits for the boundary. Changes made before it land together. Pressing a track key again takes that change back.
- **Momentary.** Not affected.
- **[Prepared](#preparing-changes) changes** wait for the boundary once you release Alt, in both modes. Preparing more while they wait holds them all until you release Alt again.
- **What waits.** Mutes, solos, scene recall, revert and restore, including the knob values they bring. Turning a knob, saving, storing a scene and the console API apply at once, and fills have their own grid.
- **While waiting.** The mode line counts down the cycles, and changes show dashed outlines. Esc cancels them. When playback stops, they apply at once.
- **Late presses.** Strudel plans notes up to about 0.3 seconds ahead. A press after the notes of a boundary are planned waits for the next one. For the same reason, the dock shows a change as landed slightly before you hear it.

#### Which change wins

The last thing you press wins, but it only replaces what it also controls. A scene, a revert, a restore or a [morph](#morphing) sets everything. A mute or a solo only changes its track.

While changes wait for the boundary:

| Waiting | Then you press | What happens |
|---|---|---|
| Mute or solo | Scene, revert or restore | Only the scene, revert or restore lands |
| Scene, revert or restore | Mute or solo | Both land together |
| Scene, revert or restore | Another one of them | The last one lands |
| Scene, revert or restore | Morph | Only the morph starts |
| Mute or solo | Morph | The mute lands as the morph starts, and stays after its end |
| Morph | Mute or solo | The same |
| Morph | Scene, revert or restore | It lands, and the morph never starts |
| Morph | Another morph | The last one starts |

During a morph:

| You press | What happens |
|---|---|
| Scene, revert or restore | Ends the morph. With launch quantization, the morph goes on until the boundary. |
| Mute or solo | Applies as usual, and stays after the end of the morph |
| Another morph | Replaces the morph at once, from where the knobs are, and ends when that one would |

- **Knobs.** One that you turn wins over a waiting change and over a morph. The other knobs carry on.
- **Prepared changes** follow the same rules, except that a mute you prepare together with a morph lands at its end.
- **A scene you hold** in momentary mode covers a morph, which carries on underneath. A waiting change that lands ends what you hold.
- **Saving and storing a scene** take what you hear, not what is waiting.

### 5. Scenes

A scene is a snapshot of mutes, solos and knob values. The active scene is the baseline that the dock compares against, that Alt+R reverts to, and that Alt+S writes to.

- **Slots 1-9.** The dock shows four slots, and more once higher ones are used.
- **Banks.** Scenes are stored per pattern, keyed by the id the REPL gives it. A pattern without an id uses a `default` bank. Banks of patterns that no longer exist in your saved patterns are removed.
- **Persistence.** Banks live in `localStorage` under `mixer-scenes`, and every store or clear writes immediately.
- **Picking up where you left off.** What you hear is kept too, without storing it: after a page reload, mutes, solos, the knobs you moved and the active scene are as you left them. See [below](#picking-up-where-you-left-off).
- **Going back.** Alt+Shift+R returns to the scene you were in before the last recall, with what you had changed by hand. Pressing it again returns to the other one.
- **In momentary mode**, a scene lasts while its digit is down. Letting go of it brings back what you had before, without anything you changed in the meantime. With several digits down, you hear the scene of the last one. The active scene stays the same, saving goes by what you had before, and a revert ends it. It never waits for launch quantization. Knobs that aren't [live](#live-knobs) change with the next note.
- **Undo.** Alt+Z undoes the last change to the scenes of the pattern (storing, saving, clearing or importing), unless you changed a take after it. What you hear stays as it is.
- **Export and import.** Scenes only live in the browser, so clearing its data loses them. Alt+Q then E downloads the scenes of the pattern as a file. Alt+Q then I loads such a file into the pattern that is open, on this computer or another. It replaces all of its scenes, which Alt+Z undoes, and doesn't change what you hear. The mode line tells when the scenes have tracks or knobs that the code doesn't, and the console which ones.
- **Switching patterns** loads the new bank after the evaluation finishes, resets the active slot to 1 and drops the restore state.

#### Picking up where you left off

Each pattern remembers how you left it, within half a second of a change. It comes back after a page reload, and when you open another pattern and return to this one.

- **Scenes only change when you store or save.** Alt+R still goes back to the active scene, or to the code when there is none.
- **Knobs that you didn't move** follow the code, also when their default changes there.
- **Another pattern starts as its code says,** or as you left it. Mutes and knobs of the one before don't carry over, and neither do they to a duplicate.
- **What isn't kept:** a scene or a track that you hold, changes that wait, and what Alt+Shift+R and Alt+Z go back to. After a reload in the middle of a [morph](#morphing), the knobs are where they were, and the scene is the one it came from.
- **A new tab** starts with a copy of your last code, which Strudel treats as a new pattern. To get your mutes, knobs and scenes, open the pattern itself in Strudel's patterns panel.

#### Scenes that change what plays

A scene stores knobs, and a knob can choose between patterns. So one knob that several tracks share gives a song its parts, such as an intro and a drop:

```js
bass: pick([note("c2*4"), note("c2*8")], knob('part', 0, 0, 1, 1)).s("sawtooth")
lead: pick([silence, note("c4 eb4 g4 bb4")], knob('part', 0, 0, 1, 1)).s("square")
```

Store a scene with `part` at 0 and another at 1, and recalling them switches both tracks, on the boundary with launch quantization. The last `1` makes the knob move in whole steps. For three parts, add a pattern to each `pick` and make the highest value 2.

In a [morph](#morphing), the knob glides like any other, so the part changes on the way there and not at the end.

#### Morphing

Alt+W then a digit goes to a scene over a number of cycles instead of at once, for a build-up. The knobs glide, and the mutes and solos of the scene come at the end, as the drop.

- **Length.** 4 cycles to start with. While you hold W, - and = halve and double it, from 1 to 64. It is saved across page reloads.
- **Start and end.** With launch quantization, it starts on the boundary. Without it, it starts at once, and ends on the cycle closest to its length, so that the drop is always on the beat. When you [prepare](#preparing-changes) it, it starts when you release Alt.
- **Changing your mind.** Another morph replaces the one under way at once, also with launch quantization, so that the knobs don't stop. The time already spent counts, so the drop stays where it was: 3 cycles into a morph of 4, the new one takes 1. If you change the length in between, it counts from the start of the first morph. When that is already over, the new one ends on the next cycle, or on the next boundary with launch quantization.
- **Knobs** follow their curve and their steps. Each note gets the value for its own time. Notes that ring follow too, where knobs are [live](#live-knobs).
- **In the meantime,** you can go on playing. A knob you move or a track you mute stays as you leave it, also after the end. The mode line counts down, and the dials and tracks show where they are going.
- **In momentary mode,** it lasts while the digit is down. The knobs glide for as long as you hold it, and letting go brings back at once what you had before, for a build-up that you end by hand. If you hold it to the end, the scene stays until you let go. It starts at once, also with launch quantization. Alt+W then R is not momentary.
- **Going back.** Alt+W then R glides back to the active scene, after you changed things by hand. With Shift, it glides to what Alt+Shift+R restores: what you had before the last recall, revert or morph, and the scene that was active then.
- **Ending it early.** Esc stops the knobs where they are. Going to another scene, by morph or at once, goes on from there. Alt+Shift+R goes back to before the morph.
- **When playback stops,** it goes to the scene at once.

### 6. Fills

Fills are decided per grid slot, so they start and end on the grid.

- **Grid.** `cycle`, `1/4`, `1/8` or `1/16` (Alt+G cycles them, and the one you stop at applies when you release Alt or press another key). Any step count can be set with `mixer.setFillQuant('step', n)`.
- **One-shot.** A tap of Alt+F plays the fill on every track that declares one, for one slot. An unused one-shot expires after 8 seconds.
- **Continuous.** Holding Alt+F longer than 200 ms fills until release.
- **Timing.** The scheduler decides a slot about 100 ms before it is heard. A fill starts at the first slot not yet decided, so tap early. A late tap lands one slot later.
- **Badge.** Tracks that declare a fill show `fill` in their cell. It shows `… fill` while waiting for the boundary, a framed `FILL` while active, and `FILL …` until it ends.
- **Sustained notes** that started before a fill keep ringing. A fill only replaces events that start inside it.

Which tracks fill is decided in the code: only tracks that call `.fill`, `.fillAdd` or `.fillSet`. The [master effects](#master-effects) can have fills too.

#### Fills that take turns

Strudel's `<a b>` and `cat(a, b)` move on with each cycle, so in a fill, what you get depends on when you tap. With `.perFill()`, they move on with each fill instead, and with each cycle of a fill you hold:

```js
// a roll of 2, then one of 4
hats: s("hh*8").fill(x => x.ply("<2 4>".perFill()))
// two fills in turn
bass: note("c2*4").s("sawtooth").fill(cat(note("c2*8"), note("c3 g2")).s("sawtooth").perFill())
// no fill of its own: another groove after each one
drums: s("<bd*4 [bd*3 sd]>".perFill())
```

- **What it covers.** Only the pattern that it is called on. In the first line, the notes of the track go on as usual, and only the roll takes turns.
- **When it moves on.** At the end of a fill, so a fill leads into what comes next. A held fill also moves on with each new cycle, whatever the fill grid: `<2 4 8>` held for three cycles plays all three.
- **For all tracks.** Every tap or hold of Alt+F counts, also for tracks without a fill.
- **Starting over.** When playback stops. Evaluating code keeps the count.

### 7. Knobs

- **Groups.** The part of the name before the first dot is the group, and it must equal a track key exactly (`bass.lpf` for `bass`, `$bass.lpf` for `$bass`). The group header takes the track’s color and number, and the group dims while the track is muted. A prefix that matches no track gets a plain header, and names without a dot go in `global`.
- **Dial.** Drag up or down. Hold Shift for fine control. Double-click snaps to the saved value. A grey needle marks the saved value, and an amber ring with `was X` marks a difference from it.
- **Curves.** `'lin'` or `'log'`. Position-based steps (keyboard and drag) follow the curve.
- **Steps.** With a number instead of a curve, the dial and the keyboard only give values that far apart, counted from the minimum. The keyboard moves at least one step.
- **Selection.** Click a dial, use \[ \], or Alt+K then a digit. Numbers 1-9 are shown on the dials in display order.
- **Cleanup.** After each evaluation, knobs the code no longer declares are removed, and a renamed knob starts from its default. Code with an error removes nothing.
- **Revert and scenes** include knob values. Dragging a knob during a queued revert wins for that knob.

#### Live knobs

A note that is already ringing follows its knobs, wherever Strudel's audio engine allows it. There is nothing to turn on. What counts is the control the knob is given to, not the knob's name: `.lpf(knob('x', 800, 100, 5000))` is live because `lpf` is. Everywhere else, a change is heard at the next note.

| Live | Controls | Only when |
| --- | --- | --- |
| Level | `gain`, `velocity`, `postgain`, `pan` | |
| Sends | `room`, `delay` | |
| Filters | `lpf`, `hpf`, `bpf`, and `lpq`, `hpq`, `bpq` | the filter is set |
| Filter LFOs | `lprate`, `lpsync`, `lpdepth`, `lpdepthfrequency`, `lpskew`, `lpdc`, and the same for `hp` and `bp` | the filter has an LFO |
| Level envelope | `attack`, `decay`, `sustain`, `release` | on synths, noises, wavetables, samples and the `gm_` soundfonts, but not on `sbd` and `zzfx`. The release can get shorter, not longer than it was when the note started. |
| Filter envelopes | `lpenv`, `lpattack`, `lpdecay`, `lpsustain`, `lprelease`, the same for `hp` and `bp`, and `fanchor` | the filter is set |
| Pitch envelope | `penv`, `pattack`, `pdecay`, `psustain`, `prelease`, `panchor` | like `note`, but not on `sbd`, and not with FM |
| Wavetable envelopes | `wtenv`, `wtattack`, `wtdecay`, `wtsustain`, `wtrelease`, and the same for `warp` | on wavetables, and those of `warp` on [`dco`](#dco) and [`complex`](#complex-oscillator) too |
| FM envelopes | `fmattack`, `fmdecay`, `fmsustain`, `fmrelease`, and those of `fm2` to `fm8` | on synths and wavetables, with FM |
| Effects | `stretch`, `coarse`, `crush`, `shape`, `distort`, `distortvol`, `compressor`, `compressorRatio`, `compressorKnee`, `compressorAttack`, `compressorRelease` | the effect itself is set |
| Tremolo and phaser | `tremolo`, `tremolosync`, `tremoloskew`, `phaser`, `phasercenter`, `phasersweep`, `phaserdepth` | the effect itself is set, and `phaserdepth` didn't start at 0 |
| Pitch | `note`, `freq` | on synths, wavetables, samples and the `gm_` soundfonts |
| | `octave` | on synths and wavetables, with a `note` or `freq` |
| | `speed` | on samples. It can't change direction, and the sample still stops when it would have. |
| LFOs | `rate`, `sync`, `depth`, `depthabs`, `skew` and `dcoffset` of [`lfo({...})`](#knobs-in-an-lfo) | `depth`: see there |
| Vibrato | `vib`, `vibmod` | on synths, wavetables, samples and the `gm_` soundfonts |
| Synths | `detune`, `spread` | on `supersaw` and wavetables |
| | `pw`, `pwrate`, `pwsweep` | on `pulse` and [`dco`](#dco) |
| | `dcoramp`, `dcopulse`, `dcosub`, and `warp` with its LFO | on `dco` |
| | `foldbias`, `foldwidth`, `cross`, `crossratio`, `crossback`, `crossfold`, `selfmod`, `complexsub`, and `warp` with its LFO | on [`complex`](#complex-oscillator) |
| | `structure`, `brightness`, `damping`, `position` | on [`modal`, `string` and `sympathetic`](#strings-and-bells) |
| | `wt`, `warp`, and `rate`, `sync` and `skew` of both, such as `wtrate`, `wtdepth` and `wtdc` | on wavetables |
| | `fm`, `fm2` to `fm8`, matrices such as `fm21`, and `fmh`, `fmh2` to `fmh8` | on synths and wavetables. The amounts can't start at 0 when a knob is on the pitch envelope. |
| Orbit | `djf`, `delaytime`, `delaysync`, `delayfeedback` | the last note on the orbit took it from the knob |
| | [`grains`](#grains), [`haze`](#haze), [`shimmer`](#shimmer) and their settings, `wow`, `wowrate`, `flutter`, `flutterrate`, `tapespeed`, `tapelength`, `wear`, `dropout`, `hiss`, `stutter`, `tapestop` | the last note on the orbit took it from the knob |
| [Live input](#pitch-and-formants) | all of its controls but `tunescale` and `note` | the knob gives every note of a chord the same value |

These can't be live. They change at the next note:

| Not live | Why |
| --- | --- |
| `s`, `n`, `bank`, `begin`, `end`, `loop`, `cut`, `unison`, `partials`, `vowel`, `ftype`, `distorttype`, `warpmode` | They choose how the note is built, or what it plays. That is done once, when it starts. |
| `clip`, `nudge`, `glide`, `lpg`, `duckorbit`, `duckattack`, `duckdepth` | They are about timing, which is also fixed when the note starts. |
| `roomsize`, `roomfade`, `roomlp`, `roomdim`, `ir` | Each value needs a new reverb, which has to be calculated and would cut the tail. |
| `lpshape` and the other LFO shapes | Shapes are numbered. Anything between two whole numbers, as in a smooth change, stops the LFO with an error. |
| `tremolophase`, `transient` | The audio code reads these once, when the note starts. |
| `tremolodepth`, and the pitch envelope with FM | Two things have to change together, and Strudel only reaches one. The result would be a sound no new note has. |
| `dry`, `busgain`, `drive`, `noise`, `density`, `transsustain` | Strudel offers no way to reach them on a ringing note. |
| The other settings of `lfo()` | They choose the shape of the LFO, or what it moves, when the note starts. |
| Settings inside `env()` and `bmod()` | They are read as part of the modulator, so the mixer can't tell a knob is there. |

A ringing note continues with the envelope it would have had, had it started with the new value. So a change to `lpattack` is only heard while the note is still in its attack or decay, and a change to `lpenv` for as long as the filter is away from where it started. With `.lpsustain(0)`, that is until the decay is over.

The code can do anything with a knob on its way to a live control. `.lpf(knob(...).mul(2))`, `.lpf(knob(...).mul(sine))`, `.lpf(knob(...)).add(lpf(100))` and knobs in `all(...)` are all live. When the value isn't simply that of the knob, the mixer asks your pattern for the same note again each time a knob moves. Two things then only change at the next note:

- **Rhythm.** When a knob decides which notes there are, as in `.fast(knob(...))`, a ringing note may not be found again. It keeps its value.
- **Flat calculations.** The mixer tries the knob in one other position to see whether a value depends on it. If the calculation gives the same value there, as `Math.min(1, ...)` can, the note keeps its value.
- **New code.** After you evaluate the pattern again, notes that still ring from before keep a calculated value. Plain knobs go on.

A knob at 0 on `fm`, `vib`, `room`, `delay`, `pwsweep`, `wtdepth`, `warpdepth` or the depth of a filter LFO still starts the effect, too quiet to hear, so that there is something to turn up. For `room` and `delay`, that also means the track's reverb or delay is running.

Some controls are approximate until the next note:

- **`gain` and `velocity`**, `octave` with `note` or `freq`, or `fmh` with any of these three, when both come from knobs and both have moved since the note started.
- **Modulators of modulators**, such as `fm2`, get the right amount, but the sound can differ a little from that of a new note, because the change shifts the phase of what they modulate.
- **LFO speeds** are exact, but the LFO goes on from where it is, while a new note follows the cycle.

Each live knob adds a few audio nodes to each note. On an Apple M4, with 48 notes a second and three knobs on each, the browser's audio thread went from about 3.5% to 6% of a processor core, and the main thread, which also draws the page, took 1 to 2% more. With twelve times as many notes, the audio thread reached 65% and the sound dropped out once. A few things cost more:

- **Dragging a knob** took about 4% more of a core on the main thread. When the knob is on an envelope, it took about 10% more, because the envelope is drawn again for each ringing note.
- **A knob at 0 on `room`** keeps a reverb running, which took about 4% of a core for each track, the same as a reverb you can hear.

##### Knobs in an LFO

`lfo` moves any control, and its settings can be knobs:

```js
pad: note("c3").s("sawtooth").lpf(800)
  .lfo({ c: 'lpf', rate: knob('pad.rate', 1, .1, 8, 'log'), depthabs: knob('pad.depth', 200, 0, 800) })
```

`depth` is relative to the value of the control when the note starts, and `depthabs` is in the unit of the control. A `depth` is live for `s`, `note` and `freq` on synths and wavetables, and for controls that are set on the note. Use `depthabs` for the rest.

### 8. Dock

The dock is mounted inside `.code-container`, under the code, so it covers neither the code nor the settings panel. The editor gets shorter by its height, and scrolls when that would hide the cursor. A bar along the bottom has the scenes and the mode line. Above it are the tracks and their knobs. All of it starts at the left, like the code:

1. Help panel (only while `/` is held), on top of the knobs and the code.
2. Tracks with their knobs, next to each other. The header of a group is the track, which is also there when it has no knobs. Its color is the state of the track, a dot marks a difference with the active scene, a dashed outline a queued change, and the second line says what will change, or that the track has a fill. The knobs are two rows high, so that the code keeps the rest of the height. Those of a silent track look disabled, but still turn. Other groups, and the knobs without one (`global`), come after the tracks. A name that is too long is cut off: point at it to see all of it.

   When the groups don't fit, they scroll sideways, and follow the knob you select. At their right, between two arrows, are the numbers of the tracks that are out of sight, in the color of their state. The arrows show on which side there are more knobs, and light up when one of those has changed or is about to. Click one to go there.
3. Scene slots (filled slots are solid, the active one is outlined, a queued recall or the end of a morph is dashed, and one you hold is inverted).
4. The mode line, next to the scenes. First comes what applies: always the mode, then the fill grid, launch quantization, a restore marker, a take, the live input and a recording. After it is the hint, which changes with what you are doing (queued changes, an armed key, the undo message). It is cut off when it doesn't fit.

Colors and font follow the current Strudel theme (`--background`, `--foreground`, `--gutterForeground`, `--selection` and the editor font), re-read about twice a second.

Alt+H goes from all of it to only the tracks, on a single line, then hides it, and then shows all of it again. While you hold Alt, the mode line shows which one you are at. This is saved across page reloads. Shortcuts keep working whatever it shows, also those of knobs you don't see.

### 9. Recording

Alt+C starts a recording of what you play, and stops it. You get a WAV file of everything you hear, with mutes, fills, knob moves and effects.

- **At once.** It starts and stops when you press the key, also with launch quantization.
- **Length.** An hour takes about 1.4 GB at 48 kHz. It stops by itself just below 4 GB, the most that a WAV file can hold, which is after almost 3 hours.
- **Format.** 32-bit floating point in stereo, so nothing clips.
- **Deleting it.** Hold Alt+C and press Delete to stop without saving. The recording ends when you press C, and is saved when you let go of it. For the next 50 seconds, Alt+Z saves it after all.
- **A single track.** Solo it first.
- **It only listens.** It adds nothing to the sound, and goes on when you evaluate other code. Evaluating the prebake again ends and saves it.
- **After a crash or a reload,** the mode line says that a recording was cut short, and Alt+C saves it, or Alt+C then Delete deletes it. Only the last 2 seconds or so are lost. Until it is saved, a recording is in the storage of the browser, so it needs that much room on the disk. Without it, it is kept in memory.

### 10. Console API

All methods are on `mixer`. Track arguments are a track number or a track key.

| Area | Methods |
| --- | --- |
| Mute and solo | `mute`, `unmute`, `toggleMute`, `muteAll`, `unmuteAll`, `solo`, `unsolo`, `toggleSolo`, `unsoloAll` |
| Knobs | `set(name, value)`, `nudge(name, delta)`, `nudgePos(name, deltaPosition)`, `selectKnob(direction)`, `assignKnob(number)` for the selected one, `clearKnobKey(number)`, `clearKnobKeys` |
| Session | `commit`, `save`, `revert`, `restore`, `prepareRevert`, `prepareRestore` |
| Scenes | `recallScene(n)`, `storeScene(n)`, `prepareScene(n)`, `morphScene(n, cycles)`, `morphBack(cycles)`, `morphRestore(cycles)`, `setMorphLen(cycles)`, `clearScene(n)`, `clearScenes`, `undoClear`, `exportScenes`, `importScenes` |
| Modes | `setMode(mode)`, `cycleMode`, `setLaunchQuant(cycles)` (0 = off), `cycleLaunchQuant` |
| Fills | `setFillQuant(mode, steps)`, `cycleFillGrid` |
| Dock | `setView(view)` (`'full'`, `'tracks'` or `'hidden'`), `cycleView` for the next one |
| Recording | `toggleRecording`, `deleteRecording` |
| Diagnostics | `diag()`, `check()`, `hardReset()`, and the read-only `tracks` list |

`mixer.diag()` reports orbits, gate entries, scenes and audio context health (sample rate, state, input and output latency, speed, underruns). `mixer.check()` reports which of the things the script relies on are missing. `mixer.hardReset()` tears the mixer down and deletes its shared state, but not what is stored, after which you re-evaluate the pattern and then the prebake. If the mixer was loaded by URL, reload the page instead: the browser only runs such a file once.

### 11. What the mixer changes

| Where | What |
| --- | --- |
| `Pattern.prototype.p` | Replaced by an accessor that wraps whatever the REPL assigns at the start of each evaluation |
| `Pattern.prototype.fill`, `fillAdd`, `fillSet`, `perFill` | Added, and removed on teardown |
| `AudioNode.prototype.connect` | Wrapped so that connections into an orbit’s input nodes go through a gain node the mixer controls. Restored on teardown. |
| `getSuperdoughAudioController().buses` | A bus for each knob and control, named `knob:…`, which carries the knob’s value. Notes with a calculated value get one each, until they end. |
| `strudelMirror.repl.scheduler.setPattern` | Wrapped, so that mutes and live knobs come after everything else, `all()` included. Restored on teardown. |
| Events | Those with a live knob get an entry in `bmod`, Strudel’s bus modulation, next to the ones in your code |
| `AudioWorkletNode.prototype.rate`, `sync`, `Q` | Added where missing: the names by which Strudel looks for the speed of filter LFOs and the resonance of the ladder filter. Without them it can’t modulate those. Removed on teardown. |
| Globals | `mixer`, `knob`, `knobLink` |
| DOM | `#mixer-dock` inside `.code-container` (which gets `position: relative` if it has none, and a `padding-bottom` of its height) |
| Window | `keydown` and `keyup` listeners in the capture phase (so they run before the editor), and `blur` and `pagehide` listeners |
| Timers | A 15 ms gate sync, a 15 ms knob sync, a 15 ms check for quantized changes that land, one for morphs, a check of the audio speed every second, a check every 500 ms for changes to keep, and a 100 ms wait after each evaluation starts |
| Reads | `sessionStorage.activePattern` and `viewingPatternData`, `localStorage['strudel-settingsuserPatterns']`, `getSuperdoughAudioController()`, `strudelMirror.repl.state` and `.scheduler` |
| Writes | `localStorage['mixer-scenes']`, `localStorage['mixer-kept']` (what you hear, for each pattern) and `localStorage['mixer-prefs']` (mode, launch quantization, morph length, fill grid, what the dock shows), and `localStorage['mixer-knob-keys']` (the numbers of knobs, for each pattern). A recording is in IndexedDB until it is saved, in `mixer-recording`. |

For audio, each orbit’s dry input and its reverb and delay inputs get a gain node. Muting closes those gains with a 5 ms time constant (30 ms while a solo is active, and 5 ms just ahead of the boundary for quantized changes), which silences sustained notes immediately while the reverb and delay tails already in the orbit decay naturally. The gates are added when the first note reaches a new orbit. If that track is muted, its first note also gets `gain: 0`.

### 12. Architecture

The mixer lives in `src/mixer/`, one factory per file, wired together in `src/mixer/index.ts`. The UI components are in `src/mixer/ui/`. The types of the shared state are in `state.ts`, those of the console API in `types.ts`, those of event values in `src/shared/controls.ts`, and the parts of Strudel it uses are declared in `src/strudel.d.ts`.

| Factory | Owns |
| --- | --- |
| `createMixes` | The mute, solo and params data type, and its snapshots |
| `src/shared/strudel.ts` (functions, no factory) | Everything the mixer uses of Strudel that may change with an update, and the list behind `check()` |
| `createState` | The single shared state object, updated in place so earlier patterns keep seeing it |
| `createMixStore` | The live, saved, queued and previous mix. The only code that changes them. |
| `createPrefs` | Settings saved across page reloads |
| `createEvaluation` | The start, ready, settled and failed events of an evaluation |
| `createQuantize` | When queued changes land, and which mix each event gets |
| `createMorph` | Glides to a scene |
| `createMutes` | Mute and solo logic, momentary holds, the mute API |
| `createSession` | Modes, and when queued changes are launched |
| `createScenes` | Banks, slots, persistence, clear, undo, export and import |
| `createKeep` | What you hear, for each pattern, across page reloads. `pattern-store.ts` stores it, and the scenes. |
| `createKnobs` | `knob`, `knobLink`, dial math, groups, selection |
| `createKnobKeys` | The numbers that you give to knobs, for each pattern |
| `createLiveKnobs` | Lets ringing notes follow their knobs. `live-targets.ts` lists the controls that can, and how each is scaled. |
| `createAskAgain` | Finds the notes whose values are calculated from knobs, and what they would be now |
| `createFills` | Fill methods, the slot grid, one-shots |
| `createAudio` | Orbits and the gates |
| `createTracks` | Turns each block into a gated track |
| `createActions` | What a key does under the current mode and launch quantization. A new kind of control, such as MIDI, would call these too. |
| `createRecorder` | Records the output. `src/shared/capture.ts` has the audio worklet that listens, `files.ts` makes the WAV file, and `recording-store.ts` keeps it on disk until then. |
| `createKeyboard` | The keymap tables, handlers and hints. It turns keys into actions. |
| `createUi` | Helpers, colors and styling shared by the UI components |
| `createThemeSync` | Makes the dock’s colors from the editor theme, as CSS variables. `contrast.ts` moves those that would be hard to read towards black or white. |
| `trackStatus` | What the dock shows of a track: its state, the one that is queued, and whether it differs from the scene |
| `createSceneSlots` | Scene slots |
| `createModeLine` | The mode line |
| `createHelpPanel` | The help panel |
| `createDials` | Knob and follower dials, including dragging |
| `createKnobGroup` | One group of dials, with the track as its header |
| `createKnobPanel` | Which groups and dials exist, and their order |
| `createDock` | Mounts the UI components and redraws them every frame |
| `createOutputWatch` | Notices when the audio runs at the wrong speed, and opens its output again |
| `createDiagnostics` | `diag`, `check`, `hardReset` |

Features subscribe to evaluation events and reach each other through `mixer` at runtime. To add a shortcut, add one entry to `KEYS` (or `ARMS` for a hold-to-arm key). The handlers, the mode-line hints and the help panel all read those tables.

Other features can add six things to the mixer, by giving them to `extend()` of `src/shared/extensions.ts`: a text on the mode line, shortcuts, hold-to-arm keys, changes that Alt+Z undoes, controls that follow knobs, and values for `diag()`. The [live input](#live-input) does. The mixer gives them two things in return: `follow`, which makes notes that ring follow a signal, and `fills`, which makes fills work in a pattern that isn't a track. They land in one list, `__extensions`, which the mixer reads when it needs it, so features load in any order and work without it.

A UI component is a factory returning a `Component`: `{ el, render }`. It owns its element, and `render()` runs every frame to bring it up to date. To add one to the dock, add it to `components` in `createDock`, and its element to one of the boxes there.

Shared state that must survive a prebake re-evaluation lives on `globalThis` (`__mixerState`, `__mixerGates`, `__mixerOrbitsOf`, `__mixerUsers`, `__mixerFillSeen`, `__mixerFillState`, `__mixerFillCount`, `__mixerFillKeys`, `__nativeConnect`). Patterns evaluated earlier keep references to it, which is why it is updated in place and never replaced.

### 13. Limits and troubleshooting

- **Dependencies on Strudel internals.** The `p` assignment, `getSuperdoughAudioController`, `strudelMirror.repl.state` and `.scheduler`, `.code-container`, `sessionStorage.activePattern` and `viewingPatternData`, and the `userPatterns` key are not promised by Strudel. After a Strudel update, run `mixer.check()` first. What the mixer uses of them is all in `src/shared/strudel.ts`.
- **A knob isn't heard on a ringing note:** see [live knobs](#live-knobs) for what can be live. The next note always has the new value.
- **Shared orbits.** When you mute a track on an orbit that an audible track also uses, a note that is already ringing plays to its end, and the next ones are silent. After unmuting, you hear the track again from its next note. Give each track its own orbit to mute at once. An orbit set in `all()`, as in `all(x => x.orbit(3))`, is shared by every track.
- **Buses.** What a track sends to a bus with `.bus(1)` doesn't go through its orbit, so muting it leaves that sound in the track that plays the bus with `s("bus")`. Mute that one instead. This way, soloing it doesn't cut off what feeds it.
- **Re-evaluating the prebake** while playing keeps mutes and fills working, because the state is shared. A change to the wrapped pattern code only takes effect once the pattern itself is evaluated again.
- **Audio sounds broken after sleep.** The browser can come back from sleep making only half of the sound it should. The mixer notices within a few seconds and opens the audio output again, while everything keeps playing. The console says when it did. In a browser that can’t switch outputs, or when it doesn’t help, a warning in the console says to reload the page.
- **Audio sounds broken otherwise** (low sample rate, clipping): run `mixer.diag()` before refreshing and look at `speed` (normally 1), `orbits`, `gates`, `underruns` and `sampleRate`, then try `globalThis.__mixerCleanup()` to see whether the mixer is involved.
- **Dock missing or misplaced:** check that `.code-container` exists, and try Alt+H in case it is hidden.
- **A shortcut does nothing:** the browser or OS may have taken it. The Alt chords are read before the editor, but a system-level binding can still win.
- **Stored scenes of a renamed track** are ignored until you store them again. Mutes and scenes belong to the name, see [tracks](#2-tracks).

## Master effects

`master` puts effects on the whole mix, after all your tracks:

```js
master(x => x.compressor("-20:4").lpf(knob('master.lpf', 20000, 100, 20000, 'log')))
```

It goes anywhere in the code, on a line of its own. Evaluating code without it takes the effects away, and code with an error leaves them as they are. When you use it more than once, the effects add up.

| Effect | Controls |
| --- | --- |
| Level into the effects | `gain` |
| Filters | `lpf` and `lpq`, `hpf` and `hpq`, `bpf` and `bpq` |
| Lo-fi | `coarse`, `crush` |
| Saturation | `distort`, `distortvol`, `distorttype` |
| Compressor | `compressor`, `compressorRatio`, `compressorKnee`, `compressorAttack`, `compressorRelease` |
| Level at the end | `postgain` |
| DJ filter | `djf` |
| Grains | [`grains`](#grains) and its settings |
| Haze | [`haze`](#haze) and its settings |
| Shimmer | [`shimmer`](#shimmer) and its settings |
| Worn tape | [`wow`, `flutter`](#effects) and their rates |
| Tape speed | [`tapespeed`, `tapelength`](#tape-speed) |
| Wear | [`wear`, `dropout`, `hiss`](#effects) |
| Repeat | [`stutter`](#effects) |
| Tape stop | [`tapestop`](#effects) |
| Limiter | `limit` |

`limit` only exists in `master`, and does nothing on a track. The eight above it also work on a track with [`effects.js`](#effects), which `master` doesn't need. The others mean the same as on a track, with the same defaults. All of them go in the order of the table, whatever the order in the code. Other controls do nothing here, and the browser's console tells which ones: Strudel makes most effects for each note, not for a mix.

- **It hears the sum.** An effect in `all(...)` is on each note separately, so a compressor there doesn't react to the other tracks. This one does.
- **Your tracks stay as they are.** Mutes, solos, `room` and `delay` come before it. The mixer doesn't show it as a track, and can't mute it.
- **Knobs** move it at once, also while notes ring, and follow scenes, morphs and launch quantization. Name them `master.` and something to group them in the dock.
- **Patterns** change it over time, such as `lpf("<800 2000>")`, `lpf(sine.range(200, 2000).slow(8))` or `x.every(4, x => x.hpf(500))`. Changes are smoothed over about 10 ms, so that they don't click.
- **`stutter`** repeats the first bit of sound it hears, as a fraction of a cycle: `stutter(16)` repeats a 1/16. It keeps what it caught until it is gone or at 0, so it belongs in a fill: `x.fill(x => x.stutter("8 16 32 64"))` gets faster and faster, on the beat. A part can last up to 4 seconds.
- **`tapestop`** slows everything down until it stands still, over a number of cycles, and is silent from then on: `x.fill(x => x.tapestop(1))`. The sound is back at once when the fill ends. It can take up to 16 seconds.
- **Fills** work here too, with the mixer: with `master(x => x.fill(x => x.hpf(800)))`, the lows of the whole mix are gone for as long as you hold Alt+F. A tap lasts one slot of the [fill grid](#6-fills), also when no track has a fill, and `fillAdd`, `fillSet` and `perFill` work as on a track. The mode line shows it, next to the fill grid: `fill` turns amber while it waits for the boundary, and is a bold `FILL` while it plays. Everything in the code before `fill` stays: `x.compressor("-20:4").fill(x => x.djf(.8))` always compresses.
- **Recordings** have the effects too, when you [record with the mixer](#9-recording). Strudel's own export to a file doesn't.
- **The limiter** keeps the mix below a level in dB, from -40 to 0: with `limit(-1)`, no peak goes over -1 dB. Without it, the browser cuts off what is over 0 dB, which sounds harsh. It comes last, so `gain` and `postgain` set how hard you push into it: `postgain(1.5).limit(-1)` makes the mix louder. It delays everything by 2 ms.
- **The compressor makes quiet parts louder.** Browsers add gain to make up for what it takes away. Turn it down with `postgain`. It also delays everything by 6 ms, which you may notice with live input.
- **More than two outputs.** The effects are on the first two.

**What it changes:** the global `master` and the controls `grains`, `haze`, `shimmer` and their settings, `wow`, `wowrate`, `flutter`, `flutterrate`, `tapespeed`, `tapelength`, `wear`, `dropout`, `hiss`, `stutter`, `tapestop` and `limit`, and nothing else until you use it. Then its nodes go between `channelMerger` and `destinationGain` of Strudel's output, and the original connection is put back on teardown. It lives in `src/master/`: `index.ts` follows the code, `route.ts` connects the effects, `effects.ts` has the list of them, and `limiter.ts` is the limiter. The others that aren't Strudel's are in `src/effects/`. The effects stay in `__master` when the prebake is evaluated again.

## Effects

More effects, for any sound. They also work on the whole mix in [`master`](#master-effects):

```js
keys: note("c4 eb4 g4 bb4").s("triangle").wow(.6).flutter(.3).wear(.5).dropout(.2)
master(x => x.wow(.3).hiss(.3))
```

| Control | What it does |
| --- | --- |
| `wow` | Bends the pitch slowly, as a tape machine that doesn't turn evenly. From 0 to 1, where it goes about half a semitone up and down, and at times up to a whole one. |
| `flutter` | Makes the pitch tremble, faster than `wow`. From 0 to 1, where it goes about a third of a semitone up and down, and at times twice that. |
| `wowrate` | How many times a second `wow` turns, from 0.1 to 10. 1 unless you change it. |
| `flutterrate` | The same for `flutter`, from 10 to 100. 12 unless you change it. Up from about 30, it makes the sound rough rather than tremble. |
| `wear` | Makes the sound of the tape old: the highs fade, loud parts saturate, and the tone and level are uneven. From 0 to 1. |
| `dropout` | Loses the sound for a moment, at random: from a long dip every few seconds, close to 0, to short ones several times a second, at 1. |
| `hiss` | Adds the noise of a tape, from 0 to 1. It fades about a second after the sound ends. |
| [`haze`](#haze) | Echoes that blur into a room and wear out. From 0 to 1. |
| [`shimmer`](#shimmer) | A reverb that climbs. From 0 to 1. |
| [`tapespeed`](#tape-speed) | Plays at another speed, or backwards. 1 is the sound as it is. |
| `stutter` | Repeats the first bit of sound it hears, as a fraction of a cycle: `stutter(16)` repeats a 1/16. At 0, the sound is back. |
| `tapestop` | Slows down until it stands still, over a number of cycles, and is silent from then on. At 0, the sound is back. |

- **The tape turns.** `wow` and `flutter` come back with every turn, but no two turns are the same: their speed and depth wander, and some drift comes on top. Tracks with the same settings move together.
- **`wow` delays the sound,** by about 13 ms on average at 1 and 2 ms at 0.3. A slower `wowrate` needs a longer delay to bend as far. It stops at 30 ms on average, so below about 0.4, `wow` bends less.
- **Order.** They go in the order of the [table for `master`](#master-effects), whatever the order in the code.
- **They are on the whole track.** They come after everything else on it, `delay` and `room` included. They change when a note starts, and go on until a note without them: `drums.fill(x => x.stutter("8 16"))` gets faster at the first note of the second half. Knobs move them at once. In `master`, they don't wait for a note.
- **Layers share them.** In `x.off(1/8, x => x.wear(1))`, the notes without `wear` turn it off and the ones with it turn it on again, so it flips all the time. The same goes for a `stack` with an effect on one of its patterns. Put the effect after the `off` or `stack`, so that every note has it, or make the layer a track of its own. Layers whose notes start together, as with `superimpose`, are fine: the effect is on.
- **They have what came before to play,** also the first time. `x.fill(x => x.tapespeed(-1))` plays the last cycle backwards, and so does `x.lastOf(4, x => x.tapespeed(-1))`. They look 8 cycles ahead in the code, and see what a fill has in store, so an effect is there and records before it is used, at a value that does nothing. Only when you turn a knob that chooses between patterns, it starts to record at that moment.
- **Muting a track** ends a `stutter`, and unmuting starts it again with what it hears then. It also ends when you stop playing, and about a second after you delete the track and evaluate.
- **Strudel's own export** to a file doesn't have them. [Recording with the mixer](#9-recording) does.

### Tape speed

`tapespeed` plays a track, or the whole mix, slower, faster or backwards, and its pitch goes along:

```js
drums: s("bd hh sd hh").tapespeed("<1 1 -1 .5>")
```

The third cycle is backwards here, and the fourth at half speed, an octave lower. It goes from -4 to 4.

A live sound can't be played faster than it comes in, or backwards before it was heard. So it plays in pieces that start over on the beat, a cycle long unless you change that with `tapelength`:

| `tapespeed` | What a piece plays |
| --- | --- |
| Between 0 and 1 | The same piece from its start. At 0.5, that is its first half. |
| Above 1 | What was just heard, so that it has caught up at the end. At 2, that is the piece before and this one. |
| Below 0 | The piece before, from its end. At -2, that is the two before. |
| 0 | Nothing, as the tape stands still |

- **`tapelength`** is in cycles: `tapespeed(-1).tapelength(1/4)` turns each beat around. Pieces that need more than about 20 seconds of sound are halved until they fit.
- **On the beat or sliding.** A change at the start of a piece is there at once, so that rhythms stay in time. Anywhere else, as with a knob, it slides to the new speed like a tape does.
- **Muting the track or stopping** ends it at once.

### Haze

`haze` goes from a few echoes to a dense room, and gets darker and dirtier each time around, up to a drone. It takes after three of Make Noise's: Bruxa, Strega and Plexiphon.

```js
dub: note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazedecay(.7) // echoes
blur: note("c4 eb4 g4 bb4").s("triangle").haze(.5).hazedensity(.6).hazefilter(.6)
room: s("bd*2, hh*8").haze(.3).hazedensity(1).hazetime(1/64) // small, as the time is short
drone: note("<c2 g2>").s("sawtooth").clip(.2).haze(.8).hazedensity(.8).hazedecay(.97).hazedegrade(.7)
```

| Control | Default | What it does |
| --- | --- | --- |
| `haze` | | How much of it you hear, from 0 (only the sound) to 1 (only the echoes). At 0.5, both are about as loud. |
| `hazedensity` | 0.3 | How many echoes there are and how much they feed each other. At 0, there is one on each side. Then more come in between, in rhythm. From about 0.4, they blur, and at 1 they are a room. |
| `hazetime` | 3/16 | The time between the echoes, or the size of the room, in cycles |
| `hazewidth` | 0 | Makes the echoes on the left faster than those on the right, which stay on the beat: at 0.5 they take 3/4 of the time, and at 1 half of it |
| `hazedecay` | 0.5 | How much is left after each time around, from 0 to 1. From about 0.95, it goes on forever. |
| `hazefilter` | 0.4 | The filter that the echoes go through each time around, from the first one on: it takes the highs below 0.5, and the lows above it |
| `hazeq` | 0 | The resonance of that filter. It colors the echoes more each time around, then rings, and whistles from about 0.9. Loud notes push it down. |
| `hazedegrade` | 0.2 | How cheap the delay is. At 0, it is clean. Then the echoes get warmer and thicker, as they saturate, and duller. From about 0.4, its clock slows down until you hear it, and it hisses. Longer times make all but the warmth worse. |
| `hazeself` | 0 | How much the echoes influence themselves: as they get louder, the time gets longer and the filter opens, and the other way around. From about 0.2, a drone keeps moving by itself. From about 0.6, the pitch goes all over the place. |

- **Where to start:**
  - Clean echoes: `.haze(.4).hazedensity(0).hazedegrade(0).hazefilter(.5)`
  - A room: `.haze(.3).hazedensity(1).hazetime(1/32).hazedecay(.7).hazedegrade(0)`. For a larger one, turn up the time and the decay.
  - A drone: `.haze(.7).hazedensity(.2).hazedecay(.96).hazedegrade(.8).hazeq(.6).hazeself(.3)`
- **Moving `hazetime`** bends the pitch of what is in it, as on a tape. It takes about a second to get there.
- **It can't get out of hand.** What builds up saturates, so the drone finds a level of its own, and new notes push it aside.
- **The whistle** follows `hazefilter`, and `hazetime` too when there is `hazedegrade`. It needs some sound to start.
- **A drone ends,** and so does a whistle, when a note comes without `haze`, or when you mute the track, stop, or take the track out. It then rings out. In `master`, it also ends when you stop.
- **Notes can send different amounts:** `haze("<0 0 0 .6>")` only puts every fourth into it. The other settings are for the whole track, and the latest note sets them.
- **The longest time** is about 5 seconds. More than that is halved until it fits, so it stays in rhythm.
- **It differs from `delay`,** where nothing happens to the echoes but that they get softer. And from [`shimmer`](#shimmer), a clean reverb that changes the pitch of its tail. Together, the haze comes first: `x.haze(.4).shimmer(.3)`.

### Shimmer

`shimmer` is a reverb of which the tail goes around again an octave higher, and then another, so that it climbs:

```js
pad: note("<c3 eb3>").s("sawtooth").lpf(2000).shimmer(.5)
room: s("bd*2, hh*8").shimmer(.2).shimmerfeedback(0) // a plain reverb
```

| Control | Default | What it does |
| --- | --- | --- |
| `shimmer` | | How much of it you hear, from 0 (only the sound) to 1 (only the reverb). At 0.5, both are about as loud. |
| `shimmersize` | 0.7 | How large it is, and how long it lasts, from 0 to 1 |
| `shimmerfeedback` | 0.5 | How much of the tail climbs again, from 0 to 1. At 0, it is a plain reverb. |
| `shimmerpitch` | 12 | How far it climbs each time, from -24 to 24 semitones: 7 for fifths, -12 to go down |

- **It rings out.** After a fill, a note without it, muting the track or stopping, you hear the rest of the tail. It always ends, though with everything at 1 that can take a minute.
- **Notes can send different amounts:** `shimmer("<0 0 0 .6>")` only puts every fourth into it. The other settings are for the whole track, and the latest note sets them.
- **After [grains](#grains),** it puts them in a room: `x.grains(.5).shimmer(.4)`.
- **It differs from `room`:** its size can change while it rings, so all of its settings follow knobs.

### Grains

`grains` records a sound all the time, and plays many short pieces of it at once: a cloud or a rhythm. It is inspired by [Beads](https://pichenettes.github.io/mutable-instruments-documentation/modules/beads/) by Mutable Instruments, and its envelopes, panning and feedback come from there.

```js
cloud: note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.5).grainpitch(12).grainjitter(1).shimmer(.3)
rhythm: s("bd*2, hh*8").grains(.6).graindensity(16).grainsize(1/32).grainshape(0).graintime("<.25 .5>")
```

| Control | Default | What it does |
| --- | --- | --- |
| `grains` | | How much of it you hear, from 0 (only the sound) to 1 (only the grains). It turns the others on. |
| `graindensity` | 16 | How many there are in a cycle, up to 256. Below 1, a cycle can go by without one. |
| `grainjitter` | 0 | From on the beat, at 0, to random, at 1 |
| `graintime` | 0 | How long ago they play from, in cycles |
| `grainsize` | 0.25 | How long they are, in cycles. Below 0, they play backwards. |
| `grainpitch` | 0 | How much higher they play, from -48 to 48 semitones |
| `grainshape` | 0.5 | From even, through a sharp attack that decays and a bell, at 0.5 and up, to a slow attack that ends at once |
| `grainfeedback` | 0 | How much of them is recorded again, from 0 to 1. With `grainpitch`, they climb each time around. |
| `grainfreeze` | 0 | At 1, it stops recording, and the grains go on with what is there |
| `grainwear` | 0 | How fast they wear out, from 0 to 1: frozen grains each time they play, and with `grainfeedback` each time around |

#### A value for each grain

A pattern sets the grains with each note. With `.perGrain()` at its end, every grain takes a value of its own:

```js
cloud: note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.7).graindensity(32).grainjitter(1)
  .grainpitch("0 7 12".perGrain())           // the next step for each grain
  .grainsize(rand.range(.1, .4).perGrain())  // random
  .graintime(sine.slow(4).perGrain())        // where the sine is when the grain starts
```

- **Four settings can have it:** `graintime`, `grainsize`, `grainpitch` and `grainshape`. The others are for all the grains together.
- **Steps are taken in turn,** whatever their rhythm: `"0 7 12"`, `"0 [7 12]"` and `"<0 7 12>"` do the same. Rests are skipped. The order follows the beat, so it stays in place when you evaluate again.
- **Patterns that move all the time,** such as `rand` and `sine`, are read when the grain starts.
- **Knobs in the pattern** move the next grains at once, also while a note rings: `rand.mul(knob('spread', .2, 0, 1)).perGrain()`.
- **It comes last,** after everything that changes the pattern: `"0 7".add(12).perGrain()`.

#### As a delay, and as a loop

Grains that are as long as the time between them join up. Without pitch, that is a plain delay. With it, each repeat moves by as much:

```js
echo: s("bd*2, hh*8").grains(.5).graindensity(16).grainsize(1/16).grainshape(0)
  .graintime(3/16).grainfeedback(.6).grainpitch(12)
```

Frozen, they loop a piece of the sound, and the time picks which. With one for each grain, they play the pieces in any order:

```js
loop: s("bd*2, hh*8").grains(1).graindensity(8).grainsize(1/8).grainshape(0)
  .graintime(".125 .5 .25 .875".perGrain()).grainfreeze(knob('freeze', 0, 0, 1, 1))
```

#### Good to know

- **It is one effect for the whole track,** on its orbit, like `delay` and `room`. It comes after everything else on the track, with those two included. Without the mixer, tracks share an orbit unless they have an `.orbit(n)`, and then they share their grains too.
- **The latest note sets it,** and one without `grains` turns it off, also when it is from [another layer](#effects) of the track. At 0, the sound is recorded but stays as it is.
- **Knobs** move it at once, also while a note rings. A grain that is playing stays as it is.
- **It remembers the last 10 seconds.** A grain lasts 4 seconds at most, and up to 30 play at once. The higher they play, the longer ago they have to start from, or they would catch up with what is being recorded.
- **For a reverb,** add [`shimmer`](#shimmer), which comes after them.
- **Left and right.** Grains spread out once something about them is random.
- **Muting a track** lets its grains ring out, like a reverb, but silences frozen ones. When you stop playing, freeze and feedback end.
- **With `grainfreeze` at 1 from the start,** they first record as much as they play from, and then freeze. The same goes for when you stop and play again. While you play, it freezes at once.
- **With `grainwear`,** a frozen cloud slowly falls apart, as a tape loop that plays for too long: `x.grains(1).grainfreeze(1).grainwear(.5)`. First its highs go, then bits of the sound itself. At 1, not much is left after a minute, and at 0.3 it takes many. Grains that play from many places wear each of them less. Unfreeze it for a new recording.
- **When you delete a track,** its freeze and feedback end about a second after you evaluate.
- **They cost little:** about 1% of a core for a few of them, and 4% for the most, for each track.

**What it changes:** the controls above, through `registerControl`, and `Pattern.prototype.perGrain`, and nothing else until you use it. Then its nodes go between the `summingNode` and the `output` of an orbit, and the original connection is put back when the track no longer uses them. It lives in `src/effects/`: `running.ts` has the list of the effects that are on a whole track or mix, and `track.ts` puts them on a track. `per-grain.ts` sends the grains the values that are only theirs.

## Synths

Sounds to play notes with, `glide`, which works on all of them, and a [low-pass gate](#low-pass-gate) for any sound.

### DCO

`dco` is a sound with a ramp, a pulse and a sub, made by one oscillator, so they stay locked together. The layout comes from Roland's Juno synths, and the hard sync from Winterbloom's [Castor & Pollux](https://gemini.wntr.dev/):

```js
bass: note("c2 c2 eb2 g1").s("dco").dcosub(.6).lpf(900)
pad: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("dco").dcoramp(.5).dcopulse(.8).pw(0).pwrate(.4).pwsweep(.6).lpf(2000)
lead: note("c3 eb3 g3 bb3").s("dco").warpenv(.8).warpdecay(.3)
```

| Control | What it does |
| --- | --- |
| `dcoramp` | Level of the ramp. 1 unless you set it. |
| `dcopulse` | Level of the pulse. 0 unless you set it. |
| `dcosub` | Level of the sub, a square an octave lower. 0 unless you set it. |
| `pw`, `pwrate`, `pwsweep` | Width of the pulse and an LFO that moves it, as on Strudel's `pulse`: 0 is a square, and it gets thinner towards 1. |
| `warp` | Hard sync, as `warpmode("sync")` does for wavetables. The note stays, and the sound gets brighter: `.5` is an octave up, `.71` is two and 1 is four. `warpenv`, `warprate` and the others that go with it work too. |

- **The waves are locked together,** so they add up the same way in every note. It is also one sound for the computer, where a `stack` would be three.
- **The sub follows the sync,** as on Castor & Pollux. It flips once in every cycle of the ramp, so it leaves the low end when you turn `warp` up. To keep that, play a second `dco` without `warp` under it, which is what Castor does for Pollux.
- **The levels are plain.** Your gain curve doesn't change them. They add up, so turn `gain` down when you use all three.
- **The rest is as on Strudel's synths:** `attack` to `release`, `penv`, `vib`, `fm`, and `lfo({ c: 'warp' })` or `lfo({ c: 's' })`.
- **With the mixer,** all of its controls follow [live knobs](#live-knobs).

### Complex oscillator

`complex` starts as a sine and gets brighter as you turn it up, where `dco` starts bright and is filtered. It takes after Buchla's 259 and Make Noise's DPO: one oscillator that is folded, and a second one that modulates it.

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
| `warp` | The wavefolder: how far the sine is folded over, from 0 to 1. The note stays, and the sound gets brighter. `warpenv`, `warpdecay`, `warprate` and the others that go with it work too. |
| `foldbias` | How uneven the folds are. 0 has the odd harmonics, as a square does, 1 has the even ones, and in between you get both. |
| `foldwidth` | Folds the left less and the right more, from 0 to 1. The note itself stays in the middle. |
| `cross` | How much the second oscillator modulates the first, from 0 to 1 |
| `crossratio` | The pitch of the second, as a multiple of the note. 1 unless you set it. Whole numbers are in harmony, and others sound like metal. |
| `crossback` | How much the first modulates the second back, from 0 to 1. It gets rougher, and wild near the top. It needs some `cross`. |
| `crossfold` | How much the second moves the folds of the first, from 0 to 1: from a growl to a snarl. It works without `warp` too, and follows `crossratio` and `crossback`. |
| `selfmod` | How much the first modulates itself, from 0 to 1: from a sine to a ramp around `.6`, and to noise above `.9` |
| `complexsub` | Level of a sine an octave lower. 0 unless you set it, and as loud as the note at 1. |

- **`warp` is the main knob,** as it is on `dco`, with another way to get there: folds here, hard sync there.
- **Struck sounds** are bright at first, and then go back to a sine. Give the `warp` an envelope, or use the [low-pass gate](#low-pass-gate). For an electric piano, add Strudel's `fm` with an envelope of its own: `note("c4 eb4 g4").s("complex").warp(.1).fm(1).fmh(14).fmdecay(.1).fmsustain(0).decay(1.5).sustain(0)`.
- **`cross` or `fm`?** Strudel's `fm` works on it as well, comes on top, and has envelopes. But browsers don't let two of its oscillators modulate each other, or one modulate itself, which is what `crossback` and `selfmod` are for.
- **The sub skips everything else,** so a bass stays solid while `cross` and `selfmod` take the note apart. It is in the middle, and doesn't follow your gain curve.
- **With `foldwidth` and `crossfold`** together, the sound can lean to one side.
- **High notes get less** of the second oscillator when you turn everything up, as they would sound false otherwise.
- **The rest is as on Strudel's synths:** `attack` to `release`, `penv`, `vib`, `fm`, and `lfo({ c: 'warp' })` or `lfo({ c: 's' })`.
- **With the mixer,** all of its controls follow [live knobs](#live-knobs).

### Strings and bells

Three sounds that are struck or plucked. Each note is a short burst that rings in a tuned resonator, as on Rings by Mutable Instruments:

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
| `brightness` | From wood and nylon to glass and steel. `.5` unless you set it. |
| `damping` | How long it rings, and higher is longer: from about 0.2 to 15 seconds. `.5` unless you set it. High notes of strings ring shorter, and the strings that ring along ring longer. |
| `position` | Where it is struck. In the middle, at `.5`, the even harmonics go and it sounds hollow. Near the ends, it sounds thin. `.3` unless you set it, and `.2` for `string`. |

| `structure` | Low | Middle | High | Unless you set it |
| --- | --- | --- | --- | --- |
| `modal` | Partials close together, as in a bowl or a gong | `.25` to `.3` is in harmony, as a string. From there to `.7`, plates and bells. | `.78` is a metal bar, as in a glockenspiel. Above `.9`, they are far apart. | `.78` |
| `string` | Slack, as a rubber band: it starts too high and sags to its pitch, and it buzzes. `0` starts 4 semitones too high. | `.5` is a plain string | Tight, as a wire: its partials get uneven, and it clangs | `.5` |
| `sympathetic` | The others are one or two octaves lower | `.4` is the note, the fifth and the octave | Up to two octaves higher | `.4` |

- **They ring until they are over,** as samples do, so notes ring over each other. `clip(1)` ends each when the next one starts, and `release` ends it where the note does.
- **How many ring at once.** For each track, 16 of `modal`, 16 of `string` and 4 of `sympathetic`, as some take more of the computer than others. After that, the oldest one makes place.
- **Each note can have its own `structure`,** as in `.structure(sine.slow(3))`. In a string that rings, it changes the buzz and the clang at any time, but the sag is over about half a second after the pluck.
- **A slack string needs time** to get to its pitch, so fast notes sound out of tune. That suits basslines and drums more than chords.
- **Soft and loud notes** differ only in volume. For accents that are brighter too, as on a real instrument, use one pattern for both: `const hit = "1 .5 .7 .4"`, and then `.velocity(hit).brightness(hit.mul(.6))`.
- **Different from Rings.** There, a tight `string` sounds flat, since most of its partials are. Here they are as uneven, but around where they belong. The sag of a slack one is new too. High notes are in tune, and notes with other settings are closer in level.
- **What else works on them:** `attack` to `release`, `penv`, `vib`, and all effects. Not `fm`.
- **With the mixer,** all of its controls follow [live knobs](#live-knobs). A note that rings changes with them, except for the burst that it started with.

### Glide

`glide` makes a note of `dco`, `complex`, `modal`, `string` or `sympathetic` slide from the one before it. The number is how many seconds that takes:

```js
lead: note("c3 eb3 g3 bb3").s("dco").glide(.2)
// only the last note of each four, as on a TB-303
acid: note("c2 c2 c3 g2").s("dco").glide("0 0 0 .1").lpf(400).lpq(12).lpenv(4)
```

- **The way there.** Fast at first, then slower, as in an analog synth. It never takes longer than the note, so that each gets to its pitch. When the next note comes in the middle of a slide, it goes on from there.
- **Chords** slide note by note, in the order in which they are written. When the last chord had fewer notes, the others start from its last one.
- **After a rest,** a note still slides from the last one that played. Give it `glide(0)` if it shouldn't.
- **The envelopes start again,** as with every note in Strudel. For a smoother line, use a long `sustain` and no filter envelope on the notes that slide.
- **Without the mixer,** give each track that uses it an orbit of its own, as in `.orbit(2)`. Tracks on the same orbit slide from each other's notes.

### Low-pass gate

`lpg` turns any sound into a pluck: each note opens at once, and then its level and its brightness close together, as in the woody sounds of Buchla's synths:

```js
pluck: note("c3 eb3 g3 bb3").fast(2).s("sawtooth").lpg(.5)
drops: note("c5 g4 eb5 bb4").s("sine").fm(3).lpg("<.3 .6 .9>")
drums: s("hh*8").lpg(.1).velocity("[1 .5]*4")
```

- **The number is how long it rings,** from 0 to 1: about 0.1 seconds at 0, 0.7 at `.5` and 4.5 at 1. It closes quickly at first, and then slowly.
- **Notes ring past their end,** and over each other. A `release` of your own ends them sooner. It is what `lpg` sets to make them last, so other envelopes still work on top.
- **Loud notes are brighter and ring longer.** That goes by `velocity`, so `gain` is only for the level.
- **It remembers.** When notes come fast, it has no time to close, so they get brighter and ring longer. After a rest, it starts over. Each track has its own memory, or each [orbit](#effects) without the mixer.
- **It comes first,** before the filters and effects of the note.
- **It is for notes,** so not for `master`. A [knob](#live-knobs) on it changes the next note.

**What the synths change:** the sounds `dco`, `complex`, `modal`, `string` and `sympathetic`, and the controls `dcoramp`, `dcopulse`, `dcosub`, `foldbias`, `foldwidth`, `cross`, `crossratio`, `crossback`, `crossfold`, `selfmod`, `complexsub`, `structure`, `brightness`, `damping`, `position`, `glide` and `lpg`. `lpg` goes through `registerChainEffect`, before Strudel's own effects. They live in `src/synths/`.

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

- **Up and down.** It follows the order in which the notes are written, so write them from low to high. A negative number starts with the last one.
- **The rhythm is that of the chords.** The pattern in `strum` only says how each of them is played. So the hand can keep going up and down, while `struct` picks the strokes that hit the strings.
- **It takes a cycle at most.**
- **With [`glide`](#glide),** each note slides from the one before it in the strum, rather than from the last chord.
- **It's for the notes before it.** Notes that you add after it, as with `superimpose`, aren't part of the chord.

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

- **The number is how far the loop has changed.** At 0 it is the first one. At 1, every step has been replaced once, at 2 twice, and in between it is some of them, one after the other.
- **The same number is always the same loop.** So a melody that you found with a knob stays, also in a scene and after a reload, and you can write its number in the code.
- **It works on any pattern that differs from cycle to cycle,** not only on random ones: `s("bd*8").degradeBy(.4).mutate(...)` changes a rhythm. One that is the same every cycle stays as it is.
- **Signals** such as `irand(8)` need `segment` before it, since it replaces steps.
- **Longer loops:** squeeze them into one cycle, and stretch them again. `.fast(4).mutate(...).slow(4)` loops 4 cycles.

### Open

`open` sets how many notes of its scale a melody has. The most important ones come first: 1 is only the root, 2 adds the fifth, 3 the third, 4 the seventh, and then come the second, the fourth and the sixth, which are the 9th, the 11th and the 13th of a chord. Each note goes to the nearest one that is there, so the melody keeps its shape while it opens from a drone, and closes again:

```js
// by hand: from the root to the whole scale
bloom: n(irand(12).segment(8)).scale("C:minor").open(knob('bloom.open', 3, 1, 7)).s("triangle")
// by itself, over 16 cycles
tide: n(lorenz.x.slow(4).range(0, 14).segment(8)).scale("D:dorian").open(sine.slow(16).range(1, 7)).s("triangle")
// a melody that you wrote, a bit more of it in each cycle
steps: n("0 2 4 5 7 5 4 2").scale("C:<minor lydian>").open("<1 3 5 7>").s("sine")
```

- **It comes right after `scale`,** and follows it when the scale changes.
- **Chords open too:** `n("[0,2,4,6,8,10,12]").scale("C:dorian").open(5)` is a ninth chord, and 7 a thirteenth. The scale decides which kind. Write the extensions an octave up, as here: `open` only chooses the notes, and in a low melody the 9th can be right next to the root. In major, the 11th clashes with the third, and `lydian` avoids that.
- **Between two whole numbers,** some steps of the cycle have the next note already. So the notes change one at a time as you turn a knob, and the same number always plays the same.
- **To rest on another chord,** give its root and the mode that has the same notes: `scale("<C:major F:lydian G:mixolydian>")` stays in C major, and opens from the root of each chord.
- **Scales with fewer notes** open in the same order, without those that they don't have. Those with more, such as `blues`, end with the notes in between.
- **A number above that of the notes** leaves the melody as it is.

### Tie

`tie` joins equal notes that follow each other into one long note, as a tie does in sheet music. So a line only plays when it gets to another note, and its movement makes the rhythm too:

```js
// the line decides when the next note comes, and the knob how often
ebb: n(lorenz.x.slow(4).range(0, 14).segment(16)).scale("C:minor").open(knob('ebb.open', 5, 1, 7)).tie().s("sawtooth").lpf(900)
// the notes that two chords share go on, and only the others move
pad: chord("<C Am F Fm>").voicing().tie().s("sawtooth").lpf(800).attack(.1).release(.3)
```

- **`segment` sets the grid** on which a note can start: with 16, any sixteenth.
- **Only the note and the sound have to be equal.** The long note has the settings of its first step, so `gain`, `lpf` and the like belong after `tie`.
- **A rest ends a note.**
- **No note is longer than 4 cycles.** One that doesn't change is played again every 4 cycles, counted from the first.
- **With a knob before it,** a note that plays already lasts as long as it was going to, and the new ones come on top.
- **When you evaluate in the middle of a long note,** it is heard from its next beginning on, as with any long note in Strudel.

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

- **It counts notes, not time.** Rests and uneven rhythms don't matter, and notes that start together, as in a chord, count as one.
- **All of them play in the rhythm of the newest,** and last as long as it does. With [`tie`](#tie) after it, each note rings for as long as it is among the last ones instead.
- **The function changes one of them,** by its number. With `tie`, use it for the sound: a tied note keeps the other settings that it started with, as those of the newest.
- **The same note twice** is louder, as with two oscillators. `tie` makes one of them.
- **It starts empty** at the first cycle, and fills up from there. It looks back 32 cycles at most.
- **With a knob before it,** the earlier notes change too, as if the knob had always been where it is now.
- **With a knob or a pattern for the number,** the most is 8.

### Paths on a grid

This needs no function of its own, as Strudel's `pickOut` is enough. As on Make Noise's René, the notes are on a grid of 4 by 4, and a pattern of numbers says how to walk through it:

```js
const cells = ["d3", "a3", "f3", "c4",
               "e4", "d4", "a4", "g3",
               "d3", "c4", "b3", "g4",
               "f4", "e4", "a3", "d5"]
const snake = "0 1 2 3 7 6 5 4 8 9 10 11 15 14 13 12"
const down = "0 4 8 12 13 9 5 1 2 6 10 14 15 11 7 3"
const spiral = "0 1 2 3 7 11 15 14 13 12 8 4 5 6 10 9"
// a knob chooses the path
walk: knob('walk.path', 0, 0, 2, 1).pick([snake, down, spiral]).slow(2).pickOut(cells).note().s("triangle")
// across and down, each at its own pace: a note plays when either of them moves
cross: "0 1 2 3".add.mix("0 4 8 12 8").pickOut(cells).note().s("triangle")
```

- **The cells are numbered** from left to right and from top to bottom, from 0 on.
- **For a rest,** write a `~` in the path.
- **Without a grid of notes,** a path can walk through a scale: `n(snake.slow(2)).scale("D:dorian").open(5)`.

### Chaos

`lorenz` and `rossler` are signals between an LFO and randomness. They go around about once per cycle, but never the same way twice. Each has three, `x`, `y` and `z`, which belong together: settings that follow them move as one.

```js
swarm: note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).lpq(lorenz.z.slow(2).range(0, 12)).pan(lorenz.y.slow(2))
accents: note("c3 eb3 g3 bb3").fast(4).s("triangle").gain(rossler.z.slow(2).range(.4, 1)).lpf(rossler.x.slow(2).rangex(400, 3000))
master(x => x.lpf(lorenz.x.slow(8).rangex(2000, 16000)))
```

- **`lorenz`** circles on one side for a while, and flips to the other when you don't expect it. `x` and `y` flip nearly together, and `z` goes up and down on either side.
- **`rossler`** goes around evenly. `x` and `y` do so a quarter of a turn apart, and `z` stays close to 0 until it suddenly jumps up, which suits accents.
- **They go from 0 to 1,** as `sine` and `perlin` do, so `slow`, `range`, `segment` and [`perGrain`](#a-value-for-each-grain) work on them.
- **The same cycle always plays the same.** They start over after more than 500 cycles.
- **A note takes its value when it starts,** so long notes don't move. The [random LFOs](#random-lfos) do that. In [`master`](#master-effects), `lorenz` and `rossler` move the effects all the time.

### Random LFOs

`lfo` gets two more shapes, which get to a new random value each time that it goes around, also while a note rings:

- **`"steps"`** jumps there and holds it. That is sample and hold, as in the burbling filter of old synths.
- **`"drift"`** glides there. Slow, it keeps a drone alive, and fast, it makes it tremble unevenly.

```js
burble: note("<c2 ab1>").s("sawtooth").lpf(900).lpq(8).lfo({ c: 'lpf', shape: 'steps', sync: 8, depth: 1.6 })
robot: note("c3").s("complex").lfo({ c: 'warp', shape: 'steps', rate: knob('robot.rate', 6, .5, 30, 'log'), depthabs: .8 })
drone: note("<c2 g1>").s("complex").warp(.3).lfo({ c: 'warp', shape: 'drift', rate: .7, depthabs: .5 }).lfo({ c: 's', shape: 'drift', rate: 3, depth: .01 })
```

- **`sync` or `rate`** is how many values there are: in a cycle, or in a second.
- **The other settings** are those of Strudel's `lfo`, and [knobs](#knobs-in-an-lfo) move them. The values are as far above the value of the control as below it, unless you set `dcoffset`: with 0, they are only above.
- **The values are the same each time you play,** and for all notes that sound together. So two of these with the same `rate` move together. For other values, give one a `phaseoffset`, such as 100.
- **For a value for each note,** you don't need them: `lpf(rand.range(200, 3000).segment(4))` takes 4 in a cycle, and holds them.
- **Other LFOs have them too:** `lpshape`, `hpshape`, `bpshape`, `tremoloshape`, `warpshape` and `wtshape`, as in `.lpf(900).lpsync(8).lpshape("steps")`. Those of `warpshape` and `wtshape` differ each time you play.

**What the patterns change:** the functions `strum`, `mutate`, `open`, `tie` and `trail` of patterns, the globals `lorenz` and `rossler`, and the shapes `"steps"` and `"drift"`, through `lfo`, `lpshape` and the others that take one. They live in `src/patterns/`.

## Live input

`s('liveinput')` plays the microphone or line input. A note opens a gain node at its start time and fades it at its end. A new note takes over from the previous one on the same track (or orbit). Notes that start together, as in a chord, sound together.

- **Start.** `liveInput.toggle()` in the console, or Alt+L with the mixer. It remembers whether you left it on or off, also after a page reload. If you left it on, it starts by itself, unless the browser would have to ask for the microphone again.
- **API.** `liveInput.start(deviceId)`, `.stop()`, `.toggle()`, `.setBoost(dB)`, `.setGate(dB)`, `.status()` and `.devices()` (a list of `{ id, label }`).
- **Device.** `liveInput.start(id)` uses the device with that id from `await liveInput.devices()`, instead of the default one of the browser. It is remembered, also after a page reload, until you choose another one or go back with `liveInput.start('default')`. While it isn't connected, the default one is used, with a warning in the console.
- **Boost.** `liveInput.setBoost(12)` makes the input 12 dB louder, and a negative number makes it quieter, from -40 to 40. 0 leaves it as it is. It is remembered, also after a page reload, and comes before the pitch correction. `.status().boost` tells what it is.
- **Gate.** `liveInput.setGate(-45)` makes everything quieter than -45 dB silent, such as the noise of the room, for all tracks that use the input. It goes from -100 (no gate, the default) to 0. To set it, stop singing and raise it from -80 until the room is silent. It opens within a few milliseconds, and closes a moment after a word, 6 dB below its level. While it is open, everything comes through. It is remembered, also after a page reload, and comes before the boost, so changing one doesn't affect the other.
- **With the mixer,** its controls can follow knobs while a note rings, and each track has its own orbit, so that several can sing at once.
- **Without it,** give each track that uses the input an orbit of its own, as in `.orbit(2)`. Tracks on the same orbit take over from each other.
- **Re-evaluation** keeps the stream open, so the microphone is not asked for again. A real teardown closes it.
- **Indicator.** `● mic` shows on the mode line of the mixer while it is running, with the note you sing and the one it is corrected to, as in `● mic A4 → C5`. When tracks go to different notes, as with a chord or another scale, it only shows yours. Mute the others to see where one goes. Harmonies and transpositions come after the correction, so they don't count. While you don't sing, the last note stays, but faint.
- **Notes.** Echo cancellation, noise suppression and auto gain are off, so use headphones. See [latency](#latency).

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
| `tunescale` | Corrects the voice to the notes of a scale, by the names that `scale` uses. For all twelve notes, use `tuneamount(1)` instead. |
| `tunespeed` | How long it takes to get to the note, in seconds (to 95% of the way). 0, the default, is the hard, robotic effect. From about 0.15, vibrato and slides start to come through. Above 1, little is corrected but long notes. |
| `note`, `freq` | Corrects the voice to this note instead of a scale, in the octave closest to the voice |
| `tuneharmony` | Moves the voice by steps of `tunescale`, up or down, an octave at most. 2 is a third above, major or minor as the scale has it, and 0 the voice itself. |
| `tunetranspose` | Moves the pitch by up to 12 semitones up or down, after the correction. The vowels stay as they are. |
| `formant` | Moves the formants by up to 12 semitones up or down: up sounds like a smaller singer, down like a larger one. The pitch stays as it is. |

And these are for fine-tuning:

| Control | What it does |
| --- | --- |
| `tuneamount` | How much of the correction is applied, from 0 (none) to 1 (all of it), so that a knob can fade it in and out. `tunescale` and `note` already turn it on, so it is only needed to fade, to correct to all twelve notes, or as `tuneamount(0)` to give harmonies a scale without correcting you. In between, every note stays partly out of tune, even when held: for a more natural sound, keep it at 1 and use the controls below. |
| `tunevibrato` | Times the vibrato you sing, from 0 to 3: 1 preserves it, less cuts it, more boosts it. The correction then goes by the middle of the vibrato, also when it reaches other notes. At 0 it is flattened, also with a slow `tunespeed`. Without this control, a vibrato is corrected like everything else, which is what a robotic sound needs: 1 isn't the same as leaving it out. |
| `tunehumanize` | Slows the correction down on held notes, from 0 to 1, so that they start in tune and then keep their vibrato. It matters most with a short `tunespeed`. A vibrato that reaches the next note starts over, so a `tunescale` with fewer notes helps. |
| `tuneflex` | Only corrects close to a note, from 0 (everywhere) to 1 (very close), so that slides and bends come through. The correction is halved at 50 cents from the note with 0.3, at 30 cents with 0.5 and at 15 cents with 1. Notes that are further off than that stay off. |
| `tunebreath` | How loud everything without a pitch is, from 0 to 1: mostly breaths, but also consonants. The default, 1, leaves them as they are. |
| `tunedrift` | How far the notes of a chord drift apart, from 0 (exactly together, the default) to 1, so that they sound more like several singers. |

**More natural.** Four controls let more of your own singing through. Try them in this order, and stop when it sounds right:

1. `tunespeed`, for how you get to a note. It is often enough by itself.
2. `tunevibrato(1)`, if you sing with vibrato.
3. `tunehumanize`, if held notes sound too still.
4. `tuneflex`, if slides and bends sound like stairs.

**Several tracks.** Put what they share in a function:

```js
const sing = (x) => x.tunescale("C:minor").tunebreath(.3)
lead: sing(s("liveinput")).tunespeed(.1)
high: sing(s("liveinput")).tuneharmony(2).gain(.5)
```

- **Each works without the others.** `tunevibrato`, `tunebreath`, `tuneharmony`, `tunetranspose`, `tunedrift` and `formant` don't need the correction. Without a `tunescale`, `tuneharmony` counts semitones. Transposing by anything but an octave can leave the scale of `tunescale`, since it comes after it.
- **Not `transpose`.** That is a function of Strudel, which moves the `note` of a pattern. Here, it moves the melody that the voice follows, so it does nothing to a voice without a `note`.
- **Vibrato takes a moment to recognize:** 0.2 to 0.35 seconds, less for a faster one. Until then, it is corrected like the rest. It has to go up and down 3.5 to 9 times a second.
- **Another voice.** Formants move much less than the pitch. From male to female, try `tunetranspose` from 7 to 12 with `formant` from 1.5 to 3, and the same below 0 for female to male. The same amount for both sounds like a chipmunk. To stay in the scale, use `tuneharmony` instead, from 4 to 7 steps. One knob can move both together: `.tunetranspose(knob('pitch', 0, -12, 12, 1)).formant(knobLink('pitch', -3, 3))`. With `tunebreath(0)`, the first moments of a note, which still have your own pitch, are silent.
- **Higher is softer.** Going up with `tunetranspose` or `tuneharmony` also makes the sound softer above 600 Hz, by half a dB per semitone, as in higher voices. It adds half a period of delay too, 4 ms on average for a low voice.
- **Whole semitones.** Give the knob steps of 1: `tunetranspose(knob('pitch', 0, -12, 12, 1))`.
- **Breaths.** `tunebreath(0)` suits a choir, and around 0.3 a lead voice, so that its words stay clear. A pitch has to last a moment to count as singing, so the first 25 ms or so of a note fade in, and an "s" at the start of a word is as quiet as a breath. It isn't made for other noises, since many have a pitch.
- **Drift.** With `tunedrift(1)`, each note drifts up to 15 cents around its pitch, in its own way, and all but the first note of a chord are 15 to 35 ms late. The first one stays on time, since it is often your own voice: `tuneharmony("[0,2,4]").tunedrift(.5)`. On separate tracks, only the pitch drifts.
- **Too quiet?** Raise the input level of the microphone in the settings of the computer, or use `liveInput.setBoost(dB)`, rather than `gain`. The computer's own setting is better, since a boost also makes the noise louder. The browser doesn't adjust it, because that would flatten how you sing.
- **Chords.** Every note of a chord gets its own copy of the voice, in the octave closest to it. So a chord always closes around the voice, and the same note in two octaves is just louder. The first takes about 1.1% of a processor core and each one after it 0.25%, also in other tracks, since they share finding the pitch. To keep your own voice next to a chord, add a track with a plain `s("liveinput")`.
- **One singer at a time.** It looks for a single pitch between 65 and 1100 Hz. Several voices or instruments at once, and sounds without a pitch such as breaths and most consonants, aren't corrected or transposed. `formant` does change them.
- **It needs harmonics.** A nearly pure tone, such as whistling, gets quieter as you move its pitch or formants, and is silent an octave up.
- **Delay.** It adds less than one period of the voice, about 5 ms on average at 100 Hz and less for higher voices. The first 10 to 20 ms of a sung note aren't corrected yet, because its pitch isn't known. They aren't transposed yet either. Notes that `tunedrift` makes late enough are. Moving the formants up adds up to one more period.
- **Knobs.** `tuneamount`, `tunespeed`, `tunehumanize`, `tuneflex`, `tunevibrato`, `tunebreath`, `tuneharmony`, `tunetranspose`, `tunedrift` and `formant` follow their knobs while a note rings. The others change at the next note, and so do values that a calculation makes different for the notes of a chord, as in `tunetranspose("[0,4]".add(knob(…)))`.
- **For the live input and [takes](#takes).** It listens to the input all the time, not to each note, so it doesn't start over when a new note begins.

### Takes

A take is the live input, recorded in time with the pattern: your voice, or whatever you plug in. There are nine, which play as the sounds `take1` to `take9`, in any pattern.

```js
// four cycles, as you sang them
voice: s("take1").slow(4)
// chopped, and every other part reversed
voice: s("take1").chop(16).slow(4).speed("<1 -1>*8")
// sung as chords, long after you sang it
choir: s("take1").slow(4).note("<[c3,eb3,g3] [c3,f3,ab3]>").tunebreath(0)
```

With the mixer, hold Alt+V and press a digit. Without it, use the console:

| Keys | Console | What it does |
| --- | --- | --- |
| Alt+V, then 1-9 | `liveInput.recordTake(1)` | Records a take, and turns the live input on if needed. The same again cancels it. `recordTake(1, 8)` lasts 8 cycles this once. |
| Alt+V, then - or = | `liveInput.setTakeLen(4)` | How many cycles a take lasts, from 1 to 64. The keys halve and double it. It is 4 at first, and remembered. |
| Alt+V, Delete, then 1-9 | `liveInput.clearTake(1)` | Clears a take. Delete twice, or `liveInput.clearTakes()`, clears all of them. |
| Alt+Z | `liveInput.undoTake()` | Undoes the last change: a take that was recorded, cleared or imported. The key does so when that was the last thing you changed. |
| Alt+V, then E | `liveInput.exportTakes()` | Downloads each take as a file, such as `take1.wav`. The browser may ask whether it can download several. |
| Alt+V, then I | `liveInput.importTakes()` | Adds audio files as takes. Files named `take1` to `take9` replace that take, and others go where there is room. |
| | `liveInput.takes()` | The takes there are, by number |

- **In time.** Recording starts at the next cycle that is a multiple of its length, and the mode line counts down to it. So `s("take1").slow(4)` plays four cycles where you sang them. When nothing plays, it starts at once. The take is moved back by the latency of the input and output, as far as the browser knows it. Bluetooth is often later than it says.
- **Tempo.** A take lasts as long as its cycles did when you sang it. For another tempo, use `.loopAt(4)`, which also changes the pitch, or chop it.
- **Recorded as you sang it,** after the gate and the boost, but without the pitch correction and the effects of any track.
- **Pitch and formants.** All [controls](#pitch-and-formants) work on a take, and follow their knobs. With `note` or `freq`, the voice goes to that note, instead of playing faster or slower as other samples do. For that, use `speed`. Unlike the live input, a take is in tune from the start of each note, also when it is chopped, since it can play a little early to find the pitch.
- **Load.** Each note of a take with these controls finds its own pitch, for about 1% of a processor core. Chords over many short parts add up.
- **Other recordings.** An imported file can be anything that the browser plays. The pitch correction is for one voice, and makes a stereo file mono.
- **Where they are.** Takes stay in this browser, also after a page reload. They don't travel with a link that you share, so export them to keep or move them.

### Input as a control

Your voice, or whatever you plug in, can move other sounds. The live input has to be on, but nothing has to play it.

```js
// how loud you sing opens the filter
pad: note("<[c3,eb3,g3] [c3,f3,ab3]>").s("sawtooth").lpf(inputLevel(200, 4000, 'log'))
// a synth that sings your melody, in the scale
lead: s("supersaw*8").note(inputPitch("C:minor"))
```

| Function | What it gives |
| --- | --- |
| `inputLevel(min, max, curve)` | How loud you sing: `min` up to -50 dB, and `max` from -10 dB. They are 0 and 1 by default. `curve` is `'lin'` or `'log'`, as for a [knob](#functions). A reversed range inverts it. It comes after the gate and the boost, so set those first. |
| `inputPitch(scale)` | The note you sing: the closest one of the scale, or without a scale, exactly the pitch you sing. |

- **Notes that ring follow your voice** with the mixer, for the same controls as [live knobs](#live-knobs), and `note` on the sounds listed there. As with those, the function has to be given to the control directly: `lpf(inputLevel(1, 2).mul(400))` only changes at the next note. Without the mixer, everything does.
- **New notes are a little late.** Strudel plans notes up to about 0.3 seconds ahead, so a new note has the pitch and level from then. For a melody, use long notes, which catch up right away, or many short ones.
- **While you don't sing,** `inputPitch` plays no new notes, and a note that is held stays where it was. A long note that would have started then is skipped, so give the pattern enough of them: `s("sawtooth*4")` rather than `s("sawtooth").slow(8)`.
- **One singer at a time,** as for the [pitch correction](#pitch-and-formants).

### Vocoder

`.vocoder(16)` makes any sound say what you say. The choir of the [pitch correction](#pitch-and-formants) is made of your own voice. Here, the sound is the synth's, and only the vowels and consonants are yours.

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
| `vocoder` | Turns it on, with this number of bands, from 4 to 40. More are clearer, fewer more robotic. Start with 16. |
| `vocoderbus` | Takes the voice from this bus of Strudel, instead of the live input. Any track can play into it, with `.bus(1)`, also a `s("liveinput")` with corrections or effects. |

- **The voice doesn't have to be heard.** The live input only has to be on. Without a voice, the sound is silent.
- **Use sounds with many harmonics,** such as `sawtooth`, `supersaw` and `pulse`. A band that is empty in the sound stays so. A `sine` has nothing to shape. Low notes have more harmonics than high ones, so they are easier to understand. An "s" is made of noise, which it adds to every sound.
- **Long notes** are easier to understand than short ones, since each note only says what you say while it lasts.
- **Too quiet?** It is about as loud as the sound itself for a voice at -20 dB, and quieter as you are. Use `liveInput.setBoost(dB)`.
- **Its place.** It comes right after the sound, before `gain`, the filters and all other effects.
- **It doesn't need a pitch,** so several people can sing at once, and speaking works as well as singing.
- **Load.** With 16 bands, the voice takes about 0.3% of a processor core, and each note 0.4%, or twice that in stereo, as `supersaw` is. It grows with the number of bands.
- **Knobs** change `vocoder` at the next note. Those on the other controls of the sound are [live](#live-knobs) as usual.
- **The first notes** after the page loads can be silent, when the live input was never on.

### Latency

What you hear is late by the sum of these. On a MacBook Air with its own microphone and speakers:

| Part | Delay | |
| --- | --- | --- |
| Input | up to 10 ms | It asks for the shortest that the device can do. `liveInput.status().latency` tells what it got, in seconds. |
| Pitch and formants | 0 to 10 ms | Only with these controls, and less for higher voices. |
| Strudel's effects | 0 ms | Unless you use one that delays, such as `stretch` |
| Output | about 40 ms | `mixer.diag().outputLatency`. The browser and the device decide. |

- Avoid Bluetooth for both the microphone and the headphones: it can add far more than all of the above. Wired headphones or an audio interface may well be faster than the built-in speakers.
- To hear yourself without any delay, use the direct monitoring of an audio interface, and play only the harmonies in Strudel.
- To make the output faster, put these lines at the top of your prebake, and reload the page. The MacBook Air above goes from 40 to 32 ms. It applies to everything Strudel plays, and leaves the computer less time for it, so remove them if the sound crackles.

```js
globalThis.AudioContext = class extends AudioContext {
  constructor(options) {
    super({ latencyHint: 0, ...options })
  }
}
```

### What it changes

| Where | What |
| --- | --- |
| `registerSound('liveinput')`, `take1` to `take9` | Registers the sounds, and a take only once there is one |
| `Pattern.prototype.tuneamount`, `tunescale`, `tunespeed`, `tunehumanize`, `tuneflex`, `tunevibrato`, `tunebreath`, `tuneharmony`, `tunetranspose`, `tunedrift`, `formant`, `vocoder`, `vocoderbus` | Added, and removed on teardown |
| `registerChainEffect('vocoder')` | Registers the vocoder. It does nothing after teardown. |
| Globals | `liveInput`, `inputLevel`, `inputPitch` |
| Writes | `localStorage['live-input']`: whether it is on, its boost, its gate, the device you chose and the length of takes. The takes are in IndexedDB, in `live-input`. |

It lives in `src/live-input/`. `index.ts` has the microphone and the sound, `tuner.ts` the controls, and `corrector.ts`, `gate.ts` and `meter.ts` the processing, which runs in an audio worklet. `follow.ts` has the input as a control. `vocoder-effect.ts` adds the vocoder to notes, and `vocoder.ts` has its processing. `takes.ts` records and plays takes, and `take-store.ts` keeps them. The microphone stays open in `__liveInput` when the prebake is evaluated again.

## Vim clipboard

Makes Strudel's Vim mode use the system clipboard, as `set clipboard=unnamedplus` does. Without `window.Vim`, it does nothing and shows a warning in the console.

- **Out.** Everything you yank, delete or change also goes to the system clipboard, unless you name a register: `"ayy` leaves the clipboard alone. Yanked lines end with a newline.
- **In.** `p` pastes what is in the clipboard, also when you copied it elsewhere, before opening the page, or in the page without Vim. A copied line gets a line of its own. Register `+` is the same, as in `"+p` and Ctrl+R `+`.
- **Permission.** The browser may ask before it lets the page read the clipboard. If you refuse, yanks still go out.
- **Limits.** Browsers without the `clipboardchange` event only notice what you copied when you come back to the window. In visual mode, `P` puts the replaced text in the clipboard, like `p`.

**What it changes:** `setText` of Vim's unnamed register and `pushText` of its registers are replaced, register `+` becomes the unnamed one, and a `focus` listener is added to the window and a `clipboardchange` listener to the clipboard. All of it is undone on teardown.

## Theme

- **Cursor.** Red, as a line or as Vim's block. The block gets an outline when the editor isn't focused.
- **Active line.** Its background is the selection color of the current Strudel theme.

**What it changes:** a `<style id='strudel-theme-overrides'>` element in the head, which also sets the `--cursor` variable. It is removed on teardown.

## Strudel fixes

Fixes for clear bugs in Strudel, until it has them itself. They don't change how a pattern sounds that already plays as it should. The other features don't need this one.

- **Missing notes.** A note of `pulse`, `bytebeat` or `goabd`, an LFO or an envelope could stay silent when the browser was busy as it was made. Strudel makes these first and then tells them when to play, and until then they took it that they had already ended. Now they wait.
- **Silent notes with a filter.** Strudel uses the filter of a note that ended again for a new one, and now and then such a note was silent from start to end. You hear it most in fast notes, such as 16ths with `lpf`. Now each note has a filter of its own.
- **Hydra in a window that changes size.** Strudel gave the canvas its new size but didn't tell hydra, so the picture was cropped or stretched until you reloaded the page. Now it follows the window, a quarter of a second after you stop resizing. A picture that builds on itself, such as with `src(o0)`, may start over.

**What it changes:** `AudioWorkletNode` is wrapped, so that these start out with a `begin` and `end` far in the future. `createBiquadFilter` is wrapped until the first note with a filter, and then `BiquadFilterNode.prototype` gets a property that keeps Strudel from using filters again. All of it is put back on teardown. When the window changes size, it calls hydra's `setResolution`, if there is a hydra canvas.
