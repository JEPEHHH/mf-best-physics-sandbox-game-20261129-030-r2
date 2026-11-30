# Grainfall — a falling-grain physics sandbox

[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/JEPEHHH/mf-best-physics-sandbox-game-20261129-030-r2/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/JEPEHHH/mf-best-physics-sandbox-game-20261129-030-r2/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

Grainfall is a browser sandbox where the sand really flows: a grid of grains, each one
following its own material law, played with a mouse and the keyboard. It is a static
page with no build step and no network request.

## Play

Nine materials sit in the palette: sand, water, wood, stone, ice, steel, TNT, lava,
fire. Left click or drag pours the selected one; digits 1-9 pick a material, `[` and
`]` size the brush, **F** ignites, **E** erases, **Backspace** wipes, **Space** pauses,
**R** replays the staged scene. `?scene=blast`, `?scene=tower` and `?scene=lava-delta`
open the other scenes, `?seed=N` reseeds the grains.

Sand falls, holds a slope and sinks through water; water seeks level and floats wood;
lava sets wood alight and boils water into steam; fire rises and relays; TNT fires a
chain of blasts. Solids stay put until a blast or their unsupported weight moves them,
so a stone wall holds while a dune pours over it.

## Run and shoot

```sh
node serve.ts                              # http://localhost:8080
node tools/shots.mjs                       # rewrite screenshots/*.jpg
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts   # hand in game/, screenshots/, dossier.json
```

`main.ts` bands every screenshot to the 1280x480 cover shape and writes the dossier with
the vendored make.fun library; both runs write the same bytes.

## License

MIT © 2026 jepehhh
