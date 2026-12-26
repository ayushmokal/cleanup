# Cleanup

A map of where trash is piling up, and a way to get people together to clear it.

**[Open the live app](https://ayushmokal.github.io/cleanup/)**

> **Early version.** The live app runs on made-up data around Mumbai. You can try everything, but nothing is
> saved: reload the page and it starts over.

<p>
  <img src="docs/screenshots/map.png" width="250" alt="Map with hexagons coloured by how many people reported trash there">
  <img src="docs/screenshots/drive.png" width="250" alt="A spot with a cleanup drive you can join">
  <img src="docs/screenshots/start.png" width="250" alt="Form for starting a cleanup drive">
</p>

## How it works

1. **Report.** Take a photo of the trash and put the pin on it.
2. **Heat.** The area around the pin changes colour as more people report it.
3. **Drive.** Anyone can start a cleanup drive there, or join the one that's planned.
4. **Clean.** Whoever started the drive adds an after-photo, and the area turns green.

| Colour | Meaning |
|---|---|
| Yellow | Reported by 1 person |
| Orange | Heating up: 2 or 3 people |
| Red | Hot: 4 or more people |
| Green | Cleaned |

Heat counts different people, not reports, so one person can't turn an area red alone.

A drive has to start within 30 days, and each area has one open drive at a time. If there's no after-photo
within 3 days of the start, the drive closes and the area keeps its colour.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/ayushmokal/cleanup.git
cd cleanup
npm install
npm run web
```

| Command | What it does |
|---|---|
| `npm run web` | Runs the app and reloads it as you edit |
| `npm test` | Tests the heat and drive rules, and the database rules |
| `npm run typecheck` | Checks the TypeScript |
| `npm run build` | Builds the site into `dist/` |

Every push to `main` runs the checks. If they pass, the live app updates by itself.

## What's inside

| Path | What it holds |
|---|---|
| `App.tsx` | The one screen, and what happens when you tap things |
| `src/heat.ts` | The heat and drive rules |
| `src/TrashMap.tsx` | The map |
| `src/sample.ts` | The made-up data |
| `supabase/migrations/` | The database tables and who may read or change what |
| `docs/` | [The design](docs/2026-12-26-mvp-design.md): what's in the first version, and why |

It's built with [Expo](https://expo.dev) and TypeScript, so the same code can become iPhone and Android apps.
The map uses [MapLibre](https://maplibre.org) and the areas are [H3](https://h3geo.org) hexagons, about 200 m
a side.

## Where it stands

- [x] Map, reports and cleanup drives, on made-up data
- [x] Database tables and access rules, written and tested
- [ ] Sign-in by email, and saving for real
- [ ] Testing on real phones
- [ ] iPhone and Android apps

## Credits

Map tiles by [OpenFreeMap](https://openfreemap.org), from [OpenMapTiles](https://openmaptiles.org) and
[OpenStreetMap](https://www.openstreetmap.org/copyright) data.
