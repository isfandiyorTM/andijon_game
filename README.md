# Andijon Drive

Drive a white Daewoo Nexia (60 K 921 UA) through Andijan, built from real map data (10.7 × 9.9 km), in the browser. Traffic, people, police, missions, races, taxi work, shops, day and night, weather.

## Play
```
npm install
npm run dev
```
On a phone on the same Wi-Fi: `npm run dev:phone`, then open the "Network" address on the phone. The game saves by itself in the browser.

## Controls
| Key | What it does |
|---|---|
| W A S D or arrows | drive, walk |
| Space | handbrake, jump |
| F | get in or out of any car |
| E | use: petrol, shops, missions, races |
| Shift | run |
| C / B | camera / look back |
| H, L, Z, X, V | horn, lights, indicators, warning lights (siren in a police car) |
| Q / J / P / M | radio / taxi work / phone / map |
| T / G / R | time of day / other Nexia / back to the road, also on foot |
| K / N / Esc | photo mode / sound / pause |

A gamepad and touch buttons work too. Cheats, typed while playing: BOYLIK, TOZA, POLIS, USTA, SOGLOM, RAKETA, YOMGIR, QUYOSH, TINCH.

## Where things are
- `src/game.ts` runs everything once a frame; one file per system: `traffic`, `people`, `police`, `missions`, `shops`, `stunts`, `train`, `sky`, `radio`, `sound`
- `src/city*.ts` load the map in 400 m pieces around the player
- `src/specs.ts` lists all cars: size, weight, power, price, licence

## Rebuild the data
- `npm run data:osm` downloads the map, `npm run data:city` makes `public/city/`
- `npm run data:car` makes the two player Nexias, `npm run data:cars` the 17 other cars from `assets/car`
- `npm run data:people` makes the people (needs Blender)

## Tests
- `npm run test:physics`
- `npm run build`, then `npm run test:game` (add `-- mobile` for phone mode, `-- story` to play all nine missions)

## Credits and licences
- Map © OpenStreetMap contributors, Open Database License. This credit must stay visible. Building heights, trees, lamps and signs are estimated.
- People: Microsoft Rocketbox, MIT licence.
- Cars: from Sketchfab, authors and links are in `src/specs.ts` and in the game (Esc, Credits). Most are CC BY 4.0.
- **Not free for every use:** Malibu 2 and Tracker are CC BY-NC-SA (non-commercial only). Malibu 1 and Spark have the Sketchfab Standard licence.
- The author and licence of the GLE v3 Nexia are not known yet. Find out before publishing the game.
