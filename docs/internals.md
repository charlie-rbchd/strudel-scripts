# Internals

What each feature adds to Strudel and the browser, and how the code is put together. To use the features, you only need the [manual](../MANUAL.md). [CONTRIBUTING.md](../CONTRIBUTING.md) tells how to build and test them.

Every feature is set up with `installFeature`, and undoes what it changed on teardown: when the prebake is evaluated again, or when you call its cleanup, such as `__mixerCleanup()`. One that fails to start is undone as well, and the others start without it.

## Performance mixer

### What it changes

| Where | What |
| --- | --- |
| `Pattern.prototype.p` | Replaced by an accessor that wraps whatever the REPL assigns at the start of each evaluation |
| `Pattern.prototype.fill`, `fillAdd`, `fillSet`, `perFill`, `perScene` | Added, and removed on teardown |
| `AudioNode.prototype.connect` | Wrapped so that connections into an orbit’s input nodes go through a gain node the mixer controls. Restored on teardown. |
| `getSuperdoughAudioController().buses` | A bus for each knob and control, named `knob:…`, which carries the knob’s value. Notes with a calculated value get one each, until they end. |
| `strudelMirror.repl.scheduler.setPattern` | Wrapped, so that mutes and live knobs come after everything else, `all()` included. Restored on teardown. |
| Events | Those with a live knob get an entry in `bmod`, Strudel’s bus modulation, next to the ones in your code |
| `AudioWorkletNode.prototype.rate`, `sync`, `Q` | Added where missing: the names by which Strudel looks for the speed of filter LFOs and the resonance of the ladder filter. Without them it can’t modulate those. Removed on teardown. |
| Globals | `mixer`, `knob`, `knobLink` |
| DOM | `#mixer-dock` inside `.code-container` (which gets `position: relative` if it has none, and a `padding-bottom` of its height) |
| Window | `keydown` and `keyup` listeners in the capture phase (so they run before the editor), and `blur` and `pagehide` listeners |
| Timers | Every 15 ms: the gates, the knobs, quantized changes that land, morphs, chains, buttons that go back by themselves, and while you record, the outputs to record. Every 500 ms: what there is to keep. Every second: the speed of the audio. Also a wait of 100 ms after each evaluation starts. |
| Reads | `sessionStorage.activePattern` and `viewingPatternData`, `localStorage['strudel-settingsuserPatterns']`, `getSuperdoughAudioController()`, `strudelMirror.repl.state` and `.scheduler` |
| Writes | `localStorage['mixer-scenes']`, `localStorage['mixer-kept']` (what you hear and its chain, for each pattern), `localStorage['mixer-prefs']` (mode, launch quantization, morph length, fill grid, what the dock shows) and `localStorage['mixer-knob-keys']` (the numbers of knobs, for each pattern). A recording is in IndexedDB until it is saved, in `mixer-recording`. |

For audio, each orbit’s dry input and its reverb and delay inputs get a gain node. Muting closes those gains with a 5 ms time constant (30 ms while a solo is active, and 5 ms just ahead of the boundary for quantized changes), which silences sustained notes immediately while the reverb and delay tails already in the orbit decay naturally. The gates are added when the first note reaches a new orbit. If that track is muted, its first note also gets `gain: 0`.

### Architecture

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
| `createMorph` | Glides to a scene, by the clock, or puts up the fader. `fader.ts` tells where that is. |
| `createChain` | Scenes that follow each other. Each is a morph that ends where the scene starts, and one without a length is a jump. |
| `createMutes` | Mute and solo logic, momentary holds, the mute API |
| `createSession` | Modes, and when queued changes are launched |
| `createScenes` | Banks, slots, persistence, clear, undo, export and import |
| `createKeep` | What you hear and its chain, for each pattern, across page reloads. `pattern-store.ts` stores it and the scenes. |
| `createButtons` | Knobs with only two values: what a press does, momentary holds |
| `createKnobs` | `knob`, `knobLink`, dial math, groups, selection |
| `createKnobKeys` | The numbers that you give to knobs, for each pattern |
| `createAll` | One turn for the same knob of every track, and what goes back when its key is let go |
| `createLiveKnobs` | Lets ringing notes follow their knobs. `live-targets.ts` lists the controls that can, and how each is scaled. |
| `createAskAgain` | Finds the notes whose values are calculated from knobs, and what they would be now |
| `createFills` | Fill methods, the slot grid, one-shots |
| `createPerScene` | Where the scenes land, and `perScene()`, which plays from there. For one that lands at once, it sends what the scheduler is past to Strudel's `getScheduleFunc()`, as `trigBy` does. |
| `createAudio` | Orbits and the gates |
| `createTracks` | Turns each block into a gated track |
| `createActions` | What a key does under the current mode and launch quantization. A new kind of control, such as MIDI, would call these too. |
| `createRecorder` | Records the output, and with Shift also that of each orbit, on a tape for each track. `src/shared/capture.ts` has the audio worklet that listens, `files.ts` makes the WAV file, and `recording-store.ts` keeps it on disk until then. |
| `createKeyboard` | The keymap tables, handlers and hints. It turns keys into actions. |
| `createUi` | Helpers, colors and styling shared by the UI components |
| `createThemeSync` | Makes the dock’s colors from the editor theme, as CSS variables. `contrast.ts` moves those that would be hard to read towards black or white. |
| `trackStatus` | What the dock shows of a track: its state, the one that is queued, and whether it differs from the scene |
| `createSceneSlots` | Scene slots |
| `createChainSteps` | The chain |
| `createFaderSlot` | The fader, in place of the chain while there is one |
| `createModeLine` | The mode line, with the clicks on it. Hints and messages are of the type `Hint` in `src/shared/hint.ts`, with the most important key first, as those that don't fit are left out. |
| `createHelpPanel` | The help panel |
| `createDials` | Knob and follower dials, including dragging |
| `createKnobGroup` | One group of dials, with the track as its header |
| `createKnobPanel` | Which groups and dials exist, and their order |
| `createDock` | Mounts the UI components and redraws them every frame |
| `createOutputWatch` | Notices when the audio runs at the wrong speed, and opens its output again |
| `createDiagnostics` | `diag`, `check`, `hardReset` |

Features subscribe to evaluation events and reach each other through `mixer` at runtime. To add a shortcut, add one entry to `KEYS` (or `ARMS` for a hold-to-arm key). The handlers, the mode-line hints and the help panel all read those tables.

Features add to each other through `extend()` of `src/shared/extensions.ts`, where the type `Extension` has all that they can add. Most of it goes to the mixer: a text on the mode line that a click can stop, shortcuts, hold-to-arm keys, changes that Alt+Z undoes, controls that follow knobs, and values for `diag()`. The [live input](#live-input) adds all of these. Some of it comes from the mixer, such as `follow`, which makes notes that ring follow a signal, and `fills`, which makes fills work in a pattern that isn't a track. It all lands in one list, `__extensions`, which is only read when it is needed, so features load in any order and work without each other.

A UI component is a factory returning a `Component`: `{ el, render }`. It owns its element, and `render()` runs every frame to bring it up to date. To add one to the dock, add it to `components` in `createDock`, and its element to one of the boxes there.

Shared state that must survive a prebake re-evaluation lives on `globalThis` (`__mixerState`, `__mixerGates`, `__mixerOrbitsOf`, `__mixerUsers`, `__mixerFillSeen`, `__mixerFillState`, `__mixerFillCount`, `__mixerFillKeys`, `__mixerKnobSources`, `__nativeConnect`). Patterns evaluated earlier keep references to it, which is why it is updated in place and never replaced.

### What it needs from Strudel

The `p` assignment, `getSuperdoughAudioController`, `strudelMirror.repl.state` and `.scheduler`, `.code-container`, `sessionStorage.activePattern` and `viewingPatternData`, and the `userPatterns` key are not promised by Strudel. After an update of Strudel, run `mixer.check()` first. What the mixer uses of them is all in `src/shared/strudel.ts`.

### Workarounds for live knobs

[Live knobs](../MANUAL.md#live-knobs) move a note that rings through `bmod`. These parts of Strudel are in the way, as of the version pinned in `scripts/strudel.mjs`:

- **Parts without a name.** `bmod` finds the nodes of a note by name, and the level envelope and FM have none. So the mixer finds them by how they are connected, and names them (`live-targets.ts`, `partName`). An update of Strudel can break that, and the integration tests would show it.
- **Parameters under another name.** Strudel lists the speed of filter LFOs and the resonance of the ladder filter under names that its worklets don't have, and fails on them. `nameWorkletParams` adds those names.
- **LFOs that cut off.** An LFO keeps to the depth it started with. `watchLfo` and `freeLfo` lift that limit once a knob changes the depth.
- **Clicks.** A modulator is connected a few milliseconds after the note starts, which clicks when it already has a value by then. The mixer fades in its own (`live-knobs.ts`). A `bmod` in a pattern can still click.
- **Shapes of LFOs.** Any value between two shapes stops an LFO with an error for the rest of the note. There is no way around it, so `lpshape` and the like aren't live.
- **Frequencies out of range.** `clampWithWaveShaper` should keep modulated frequencies in range, but returns the signal from before the nodes that do. So nothing is limited.

## Master effects

Adds the global `master` and the controls `glow`, `peaks`, `brine` and `sway` and their settings, `fxorder`, `level`, `looper`, `looprecord`, `looprounds`, `looptime`, `looplevel`, `loopclear`, `loopreel`, `grains`, `haze`, `shimmer` and their settings, `wow`, `wowrate`, `flutter`, `flutterrate`, `tapespeed`, `tapelength`, `wear`, `dropout`, `hiss`, `stutter`, `tapestop` and `limit`, and nothing else until you use it. Then its nodes go between `channelMerger` and `destinationGain` of Strudel's output, and the original connection is put back on teardown. It lives in `src/master/`: `index.ts` follows the code, `route.ts` connects the effects, `effects.ts` has the list of them, and `limiter.ts` is the limiter. The others that aren't Strudel's are in `src/effects/`. The effects stay in `__master` when the prebake is evaluated again.

## Effects

Adds its controls, through `registerControl`, and `Pattern.prototype.perGrain`, and nothing else until you use it. Then its nodes go between the `summingNode` and the `output` of an orbit, and the original connection is put back when the track no longer uses them. It lives in `src/effects/`: `running.ts` has the list of the effects that are on a whole track or mix, `cables.ts` has the cables of `fxbus`, which takes the sound in front of `level`. `order.ts` changes their order, with `wire.ts` for what goes back up the row meanwhile. A feedback between tracks goes through such a wire too, and `track.ts` puts them on a track. `modulate.ts` has the `lfo`, `env` and `bmod` on their settings: it takes those from a note before Strudel looks for them, and `master` uses it too. `glow.ts` strikes the resonators of the synths, which are in `src/synths/resonator.ts`. `peaks.ts` is the filter with two peaks on each side, `brine.ts` solves the circuit of the Neptune, twice per sample and four times with salt, and `sway.ts` is the chorus. `low-pass-gate.ts` is the only one that is on each note: it goes through `registerChainEffect`, before Strudel's own effects. `per-grain.ts` sends the grains the values that are only theirs. `loop.ts` makes the tape of the grains a loop, for `looper`, so the two are one effect. `loops.ts` has its keys and the global `loops`. A loop with a name is saved and loaded by `reel.ts`, in the audio worklet, and `reels.ts`, which keeps it in IndexedDB, in `looper`. `reel-sounds.ts` registers each of them as a sound, and each of its splices as another one with a number, unless there is a sound with that name. `reel-waves.ts` makes a wavetable of each, for Strudel's own synth. That one never forgets any, so a reel that changes keeps its address, and its newest waves are put where the synth looks for them on the audio thread.

A filter of Strudel that moves too fast can break, and gives numbers without end, or none at all. In plain Strudel that is over with the note, but for its [delay](#strudel-fixes). What plays its own sound again would keep them for good, and silence the whole mix. So every worklet of ours takes them out of its input, with `clean` in `src/shared/worklet.ts`. On the whole mix, a `level` of 1 does that in front of Strudel's filters.

The browser keeps a worklet that the page listens to, also once it has ended, until its port is closed. That is 16 MB for the tape of the grains. So a worklet closes its port on the message that ends it, when it has answered those before. Where nothing is left to hear, the page does it.

While the page connects something, as it does for each note, the browser can give a worklet the same `currentFrame` for two blocks in a row. By that, a feedback would miss a block, and the pitch correction a bit of the voice, which both click. So every worklet of ours gets its time from a `createClock` of its own, in the same file, which goes on counting.

## Synths

Adds the sounds `dco`, `complex`, `modal`, `string` and `sympathetic`, and the controls `dcoramp`, `dcopulse`, `dcosub`, `foldbias`, `foldwidth`, `cross`, `crossratio`, `crossback`, `crossfold`, `selfmod`, `complexsub`, `structure`, `brightness`, `damping`, `position` and `glide`. They live in `src/synths/`.

## Patterns

Adds the functions `strum`, `mutate`, `branch`, `lengths`, `open`, `tie`, `trail` and `trigBy` of patterns, the globals `lorenz`, `rossler`, `levelOf` and `pitchOf`, and the shapes `"steps"` and `"drift"`, through `lfo`, `lpshape` and the others that take one. They live in `src/patterns/`. `ears.ts` connects an audio worklet to the `output` of each orbit of a track that `levelOf` or `trigBy` follows, and disconnects it once the code no longer does. As Strudel plans its notes ahead, `trig-by.ts` keeps when its steps were played: what the scheduler already asked for since then is asked again, and those notes go to Strudel's `getScheduleFunc()` at once. The scheduler plays the rest.

`src/jam/` has `jam()`. `player.ts` starts each note as a long one and ends it when `release()` is called. Its pattern has no notes for the scheduler, but one all the time for `look-ahead.ts`, so that the orbit and its effects are there before you play. `note-recorder.ts` records, and `notation.ts` turns that into code. They don't know what the notes are played on: `computer-keyboard.ts` has the keys, and calls `press(key, note, velocity)` and `release(key)` of both. A MIDI keyboard would be another file next to it.

## Live input

| Where | What |
| --- | --- |
| `registerSound('liveinput')`, `take1` to `take9` | Registers the sounds, and a take only once there is one |
| `Pattern.prototype.tuneamount`, `tunescale`, `tunespeed`, `tunehumanize`, `tuneflex`, `tunevibrato`, `tunebreath`, `tuneharmony`, `tunetranspose`, `tunedrift`, `formant`, `vocoder`, `vocoderbus` | Added, and removed on teardown |
| `registerChainEffect('vocoder')` | Registers the vocoder. It does nothing after teardown. |
| Globals | `liveInput` |
| Writes | `localStorage['live-input']`: whether it is on, its boost, its gate, the device you chose and the length of takes. The takes are in IndexedDB, in `live-input`. |

It lives in `src/live-input/`. `index.ts` has the microphone and the sound, `tuner.ts` the controls, and `corrector.ts`, `gate.ts` and `meter.ts` the processing, which runs in an audio worklet. `follow.ts` has what `levelOf` and `pitchOf` follow. `vocoder-effect.ts` adds the vocoder to notes, and `vocoder.ts` has its processing. `takes.ts` records and plays takes, of the live input or of Strudel's `channelMerger`, which it only listens to, and `take-store.ts` keeps them. The microphone stays open in `__liveInput` when the prebake is evaluated again.

## Reference panel

Every feature gives the texts of its functions, in its own `reference.ts`, to `addToReference` of `src/shared/reference.ts`. Strudel has no way to add to the list of its panel, but that is an object which its components pass on as `docs`. React keeps those props on the elements of the page (`__reactFiber...`), so it is found there and gets entries of the same form, with the code already in color. When Strudel changes this, ours are missing from the panel, and nothing else. An integration test compares the panel with all that the prebake adds, so it fails for a function without a text.

## Vim clipboard

`setText` of Vim's unnamed register and `pushText` of its registers are replaced, register `+` becomes the unnamed one, and a `focus` listener is added to the window and a `clipboardchange` listener to the clipboard. All of it is undone on teardown.

## Theme

Adds a `<style id='strudel-theme-overrides'>` element in the head, which also sets the `--cursor` variable. It is removed on teardown.

## Strudel fixes

All of these are in `src/strudel-fixes.ts`, and put back on teardown.

- **Notes that end before they begin.** The worklets of `pulse`, `bytebeat`, `goabd`, LFOs and envelopes have an `end` of 0 until Strudel sets it, right after making them. If the browser is busy in between, they stop for good. So `AudioWorkletNode` is wrapped, to give them a `begin` and `end` far in the future. An integration test fails once Strudel has fixed this, and then the fix can go.
- **Filters that are used again.** Strudel keeps the `BiquadFilterNode` of a note for a later one (`nodePools.mjs`), and now and then that is silent for the whole note. The browser probably turns off a disconnected filter a little later, when it is connected again. So `createBiquadFilter` is wrapped until the first note with a filter, and then `BiquadFilterNode.prototype` gets a property that keeps Strudel from using them again.
- **A delay that never gets over what broke.** In the loop of a `FeedbackDelayNode`, the numbers of a [filter that broke](#effects) never get softer, and everything on its orbit is silent from then on. So `createFeedbackDelay` is wrapped, to put a `level` of 1 in that loop, which takes them out. It goes with the delay: nothing would ask for its sound anymore, so it would never get to its end. A delay that is made before that worklet is loaded, as at the start of an export, stays as it is. An integration test fails once Strudel has fixed this, and another one checks that a delay sounds the same with the fix.
- **Hydra at the old size.** `getDrawContext` resizes the canvas with the window, but doesn't tell hydra. So this calls hydra's `setResolution`, if there is a hydra canvas.
