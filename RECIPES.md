# Recipes

Things to make with Strudel and these features together. The [manual](MANUAL.md) tells what each feature does.

## Paths on a grid

As on Make Noise's René, the notes are on a grid of 4 by 4, and a pattern of numbers says how to walk through it. Strudel's `pickOut` puts the two together:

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

A `~` in the path is a rest. A path can also walk through a scale: `n(snake.slow(2)).scale("D:dorian").open(5)`, with [`open`](MANUAL.md#open).
