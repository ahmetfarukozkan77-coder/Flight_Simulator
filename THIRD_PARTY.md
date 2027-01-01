# Third-party material

The game's own code is licensed under GPL 2.0 or later. It includes or uses:

| What | Source | License |
| --- | --- | --- |
| Cessna 172P model, cockpit, sounds, flight model | [c172p-team/c172p](https://github.com/c172p-team/c172p) @ `66ae50b` | GPL 2.0 |
| Cessna 182S model, cockpit, sounds, flight model | [HHS81/c182s](https://github.com/HHS81/c182s) @ `1359d63` | GPL 2.0 |
| Boeing 737-800 flight model and sounds | [soitanen/737-800](https://github.com/soitanen/737-800) @ `5faef48` | GPL 2.0 |
| Boeing 737-800 model and cockpit | [YV3399/737-800YV](https://github.com/YV3399/737-800YV) @ `2bc7d18` | GPL 2.0 |
| F-16C flight model and engine | Erik Hofman, [JSBSim](https://github.com/JSBSim-Team/jsbsim) `aircraft/f16` | GPL |
| F-16C model, cockpit, sounds | [NikolaiVChr/f16](https://github.com/NikolaiVChr/f16) @ `efde1c4` | GPL 2.0 or later |
| JSBSim flight dynamics (WebAssembly) | [JSBSim-Team/jsbsim](https://github.com/JSBSim-Team/jsbsim) @ `f6565f4`, bridge in `kaynak/ucus-modeli/jsbsim_koprusu.cpp` | LGPL 2.1 |
| three.js, @takram/three-geospatial | npm | MIT |
| astronomy-engine (planet positions) | npm | MIT |
| Star positions (`atmosphere/stars.bin`) | @takram/three-atmosphere, based on the Yale Bright Star Catalog | MIT |
| 3d-tiles-renderer, geomagnetism | npm | Apache 2.0 |
| postprocessing | npm | Zlib |
| Draco decoder | Google | Apache 2.0 |
| tz-lookup | npm | CC0 1.0 |
| Barlow font | The Barlow Project Authors | OFL 1.1 |
| Airports | OurAirports | Public domain |
| Cities | GeoNames | CC BY 4.0 |
| Theme music | Composed for this game, rendered with FluidR3 GM | MIT (sound font) |

The aircraft were converted from the FlightGear files with the scripts in `kaynak/ucus-modeli`. Changes: files converted to glTF, animations exported to JSON, flight models reduced to what the browser build needs, propeller, drag and stall values tuned. The 737 livery and the F-16 markings are original and do not belong to a real airline or air force. This project is not affiliated with Cessna, Boeing, Lockheed Martin, Google or Microsoft.

Loaded from the internet while playing, not stored in this repository:

- Google Photorealistic 3D Tiles through Cesium ion, with the player's own token
- USGS The National Map imagery and hydrography (public domain)
- AWS Terrain Tiles
- Sentinel-2 cloudless 2020 by EOX IT Services GmbH, CC BY-NC-SA 4.0, **non-commercial use only** (contains modified Copernicus Sentinel data 2020)
- NOAA Aviation Weather Center and National Weather Service reports
- Road and taxiway data for the night lights: OpenFreeMap © OpenMapTiles, data from OpenStreetMap contributors (ODbL 1.0)
