# Physics Sandbox Game

A 2D physics sandbox game built for the make.fun "best physics sandbox game" bounty.

## Features

- **Rigid body physics** with boxes, circles, and polygons
- **Mouse interaction**: drag, spawn, delete, connect with distance joints
- **Toolbar** with select, box, circle, polygon, joint, delete tools
- **Keyboard shortcuts**: 1-6 for tools, Space to pause, R to reset
- **Real-time simulation** at 60 Hz fixed timestep
- **No dependencies** — pure JavaScript, runs offline in any desktop browser

## Play

```bash
node serve.ts
# open http://localhost:8080
```

## Controls

| Key / Action | Effect |
|--------------|--------|
| 1 | Select tool |
| 2 | Box tool |
| 3 | Circle tool |
| 4 | Polygon tool |
| 5 | Joint tool |
| 6 | Delete tool |
| Space | Pause/resume simulation |
| R | Reset scene |
| Mouse drag (select) | Move bodies |
| Mouse drag (box/circle/polygon) | Spawn shape |
| Click (joint) | Create distance joint between two bodies |
| Click (delete) | Remove body |
| Scroll | Zoom camera |

## Structure

```
repo/
├── main.ts                    # Entrypoint: copies game/ + screenshots/ to /output, writes dossier.json
├── serve.ts                   # Local static server for development
├── vendor/makefun-game.ts     # make.fun dossier library (unchanged from kit)
├── game/
│   ├── index.html             # Entry page
│   └── src/
│       ├── config.js          # Constants, colours, tuning
│       ├── math.js            # Vector, matrix, geometry helpers
│       ├── physics.js         # Rigid body, shapes, constraints, solver
│       ├── world.js           # Simulation state, spawning, stepping
│       ├── input.js           # Keyboard, mouse, tool handling
│       ├── render.js          # Canvas drawing, camera, UI panels
│       └── main.js            # Boot, loop, screenshot staging
└── screenshots/               # 4 PNG renders (cover first)
```

## License

MIT © 2026 jepehhh