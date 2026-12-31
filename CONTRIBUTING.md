# Contributing

Thank you for helping. Bug reports, missions, translations, code and documentation are all welcome. You can write in English or Turkish.

## Report a bug

Open an [issue](https://github.com/ahmetfarukozkan77-coder/Flight_Simulator/issues/new/choose) and say what you did, what happened, and which aircraft, airport, browser and graphics card you used. A screenshot helps. Hide your Cesium or Google key first if the Settings page is visible.

## Set up the project

You need Git and Node.js 22.12 or newer.

```sh
git clone https://github.com/ahmetfarukozkan77-coder/Flight_Simulator.git
cd Flight_Simulator/kaynak
npm ci
```

Then use two terminals:

```sh
# Terminal 1, in the main folder: map, elevation and weather data
node server.mjs

# Terminal 2, in kaynak: the game, reloads when you save a file
npm run dev
```

Open the address that the second terminal prints, usually http://localhost:5173. The first terminal also opens a browser tab with the already built game. You can close that tab.

Everything works without a key. To test with Google 3D cities, use your own free Cesium ion token and enter it in the game's Settings, never in a file.

## Find your way around

The source is in `kaynak/src`. Code comments are in Turkish for now; new comments in English are fine.

| File | What it does |
| --- | --- |
| `main.js` | Starts the game, runs the main loop, cameras and flight setup |
| `world.js` | Rendering: map, sky, clouds, night, water |
| `fdm.js` | Bridge to JSBSim, the flight physics |
| `planes.js`, `aircraft.js` | Aircraft data, 3D models and animations |
| `autopilot.js`, `route.js`, `ils.js` | 737 autopilot, flight routes, instrument landing |
| `airport.js`, `citylights.js` | Runways and lights |
| `map.js`, `ui.js`, `input.js` | Flight planner, menus, keyboard and controller |
| `mission.js` | Missions, read from `oyun/data/missions.json` |

Models, sounds and data are in `oyun`. Vite uses that folder directly, so a change there shows up after a reload.

## Send a change

1. Fork the repository and make a branch.
2. Keep the pull request to one topic. For anything large, open an issue first so we can agree on the approach.
3. Run `npm run build` in `kaynak`. It must finish without errors.
4. Fly it: take off, land, and try whatever you touched. There are no automated tests yet.
5. Open the pull request and say what you changed and how you tested it. Add a screenshot for visual changes.

Do not commit the built files in `oyun/assets` or `oyun/index.html`. The maintainer rebuilds them after merging.

## Rules for files you add

- Your contribution is published under GPL 2.0 or later.
- Add models, sounds, textures or data only if their license allows it, and list the source and license in `THIRD_PARTY.md`.
- Do not use material from Microsoft Flight Simulator, X-Plane or other commercial games, and no real airline logos.
- Do not save Google map tiles in the repository or on disk. Google's terms do not allow it, and the attribution must stay on screen.
- Never commit keys, tokens or personal information.
