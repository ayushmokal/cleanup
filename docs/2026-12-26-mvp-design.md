# Cleanup MVP design

2026-12-26. Status: agreed in outline (web first with Expo; the drive's starter marks a spot clean).

## Why

People see trash dumps every day and have no easy way to get a group together to clear one. The
Indian government's Swachhata app already lets people report trash to the city. This app gets
neighbours to clean it together. **The MVP has to prove that drives happen**, not only that people report.

## The loop

1. Anyone opens the map and sees where trash has been reported. No login.
2. Someone photographs a dump and confirms the pin. That needs a login.
3. The hexagon around the pin heats up as more people report it.
4. Anyone signed in starts a drive on that hexagon, or joins the one already there.
5. The person who started the drive adds an after-photo. The hexagon turns green.
6. New reports heat it up again.

## In the MVP

| Piece | Behaviour |
|---|---|
| Map | Pale blue, Bump-like. Hexagons go yellow, orange, red; green once cleaned |
| Report | Photo, draggable pin, optional note |
| Hexagon sheet | Photos, notes, how many people reported it, any drive |
| Drive | Date, meeting point, who is coming, WhatsApp group link shown only to people who joined |
| Finish | After-photo is required. Only the drive's starter can do it |
| Account | Google sign-in |
| Safety | "Flag this photo" on every photo; flagged ones are reviewed by hand |

**Not in the MVP:** friends, chat, leaderboards, notifications, background tracking, filing
complaints with the city.

**It has failed if** people report but nobody can tell how to join a drive, if one person can turn a
spot red alone, or if a spot stays red after it was cleaned.

## Rules

- A hexagon is an H3 cell at resolution 9, about 200 m a side.
- Heat is the number of **different people** who reported since the last finished drive.
  1 is Reported, 2 to 3 is Heating up, 4 or more is Hot.
- The database counts the people and sends the map only the number. Who made a report never leaves
  the server, because reports with a name, place and time would show where that person goes.
- The server works out the hexagon from the pin when a report is sent, so the app cannot send a false one.
- A drive can start from the first report. Heat shows priority; it is not a gate.

## Approaches considered

| Option | Trade-off |
|---|---|
| **Expo, web first (chosen)** | Most code carries to the phone app; the map view is written once per platform |
| Plain website, app later | A little simpler now, but the screens are rebuilt later |
| Expo with the web map embedded in the app | One map, but possibly slow on phones. Not tested |

The map is per platform because `@maplibre/maplibre-react-native` has no web build.

## Built with

| Need | Choice | Free limit that matters |
|---|---|---|
| App | Expo SDK 58, TypeScript | |
| Map | MapLibre GL with OpenFreeMap tiles | No view limit, but no uptime promise |
| Hexagons | `h3-js` | |
| Login, data, photos | Supabase | 1 GB of photos; pauses after a week idle; no automatic backups |
| Hosting | Cloudflare Pages | 500 builds a month |
| Usage and crashes | PostHog | 1 million events a month |

Photos move to Cloudflare R2 (10 GB free) when Supabase's 1 GB gets close.

## Data

| Table | Holds | Who can write | Who can read |
|---|---|---|---|
| `profiles` | display name | the person themselves | signed-in people |
| `reports` | reporter, pin, hexagon, photo, note, time | signed-in people, through the server | everyone, **without the reporter** |
| `drives` | hexagon, starter, start time, meeting point, after-photo, finished time | the starter | everyone, without the starter's account |
| `drive_members` | drive, person | each person adds or removes themselves | people who joined; everyone else sees a count |
| `drive_links` | drive, WhatsApp link | the starter | **people who joined** |
| `flags` | report, person | signed-in people | only us |

Enforced in the database, not only in the app:

- Every table has row-level security. The public map reads views that leave out people's ids.
- Reports go through one Supabase function that sets the hexagon with the same `h3-js` library.
- A drive cannot have a finished time without an after-photo, and the server sets that time.
- Uploads need a login and are limited by file type and size.
- Photos are shrunk in the browser first, which also removes hidden location data.

## Known constraints

- The camera must open straight from the tap. Waiting for location first makes phone browsers block it.
- Browsers do not give a photo's location, so the pin starts at the person's position and they drag it.
  If we cannot find them, or only to within 200 m, they must place the pin by hand before they can report.
- Location only works over HTTPS (or on localhost).
- Supabase's built-in email only reaches our own team, hence Google sign-in.

## Build order

1. **Map** with hexagons and labelled sample data
2. Sign-in and reporting
3. Drives: start, join, finish
4. Test on real phones, then put it online
5. iPhone and Android apps

## Where it stands

The map runs on made-up data from `src/sample.ts` and opens on Mumbai. The report screen works (photo,
pin, note), but reports live in the browser tab and a reload clears them. Sign-in, saving and the flag
button come with the database. `src/heat.ts` counts people in the
browser for now; in step 2 it takes the counts from the database instead. It is one screen, so there is no
router yet. Expo Router comes in when a drive needs its own link to share.

## Left open

- App name. "Cleanup" is a working title.
- What to do about a drive whose date passes with no after-photo. Today it would keep its broom and
  hide any later drive on that hexagon, so step 3 has to settle this.
- App stores require blocking and reporting of users' content, so step 5 needs more than the flag button.
