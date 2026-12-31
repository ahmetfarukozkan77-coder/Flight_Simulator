# Three Rivers Flight Sim

A flight simulator that runs in your browser. Real flight physics, live weather and four aircraft, with nothing to install.

**[Play it now](https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/)** · [Manual](MANUAL.md) · [Contribute](CONTRIBUTING.md) · [Türkçe](README.tr.md)

![Boeing 737 cockpit on a night approach, runway and approach lights ahead](docs/night-approach.jpg)

*Night approach in the 737. The ground in this picture is synthetic test terrain.*

## What it does

- **Aircraft:** Cessna 172P, Cessna 182S, Boeing 737-800 and F-16C, with working cockpits
- **Physics:** the [JSBSim](https://github.com/JSBSim-Team/jsbsim) flight dynamics engine, compiled to WebAssembly and stepped 120 times a second
- **World:** 9,503 airports with paved runways, real terrain, and optional Google 3D cities
- **Weather and time:** live airport weather, volumetric clouds, seasons, and night flying with lights along real streets
- **737 autopilot:** LNAV, VNAV and ILS autoland. Long routes such as New York to Istanbul work, with time acceleration in cruise
- **Also:** missions, lessons, damage, Xbox controller support, and tilt controls on phones

## Play

Open the [game](https://ahmetfarukozkan77-coder.github.io/Flight_Simulator/) in Chrome or Edge on a computer. The first start takes a while because the game has to download.

Press **Start flying** and pick an airport. **P** releases the parking brake, **Shift** adds power, and in the Cessna 172 you raise the nose with **S** at 55 kt. All controls are in the [manual](MANUAL.md).

If it runs slowly, plug in the laptop and choose **Settings > Graphics quality > Low**.

**On a phone:** open the page, add it to your Home Screen, start it from there and turn the phone sideways. You fly by tilting. Phones can run out of memory, so a computer is the better choice for now.

### Google 3D cities (optional)

The game works without a key, but buildings look flat. For 3D cities:

1. Create a free account at https://ion.cesium.com.
2. Copy the token from the **Access Tokens** page.
3. Paste it into **Settings > Map > Google 3D (Cesium ion)**.

The token stays in your browser. Never post it in an issue, a pull request or a file: this repository is public.

### Run it on your own computer

1. Install Node.js (LTS) from https://nodejs.org.
2. Choose **Code > Download ZIP** and extract the ZIP.
3. Double-click **Start Flight Sim**. On Mac or Linux, run `node server.mjs`.

## Privacy

There are no accounts, ads or trackers. The game downloads only map, elevation, coastline, road and weather data. Settings stay in your browser. The local server listens on `127.0.0.1` only.

## Contributing

Help is welcome, and you do not have to be a programmer: a new mission is a few lines of JSON. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [good first issues](https://github.com/ahmetfarukozkan77-coder/Flight_Simulator/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

## Folders

| Folder | Contents |
| --- | --- |
| `oyun` | The built game, as served on the website ("oyun" is Turkish for game) |
| `kaynak` | Source code, flight models and conversion scripts ("kaynak" means source) |
| `docs` | Pictures for this page |

## License

GPL 2.0 or later, see [LICENSE](LICENSE). Models, sounds, libraries and data by others are listed in [THIRD_PARTY.md](THIRD_PARTY.md). The backup satellite imagery used outside the US is licensed for non-commercial use only.

For entertainment only. This is not a substitute for real flight training, and the project is not affiliated with Cessna, Boeing, Lockheed Martin, Google or Microsoft.
