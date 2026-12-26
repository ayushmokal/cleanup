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
| Drive | Date, meeting point, how many are coming, WhatsApp group link shown only to people who joined |
| Finish | After-photo is required. Only the drive's starter can do it |
| Account | Sign in by email, with a link or a code. No password |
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
- The app works out the hexagon from the pin and sends both. Supabase has no H3, so it checks only that the
  hexagon looks real. A false one gains nobody anything, because anyone can already drag the pin anywhere
  and still counts as one person. The app must skip hexagons that don't exist (`isValidCell`), or one bad
  report could break the map for everyone.
- A drive can start from the first report. Heat shows priority; it is not a gate.
- A hexagon has one open drive at a time. It must start within the next 30 days, so nobody can hold a
  hexagon with a far-off date.
- The after-photo can be added from the start time until 3 days (72 hours) later. Without one, the drive
  closes, the hexagon keeps its heat, and anyone can start a new drive there.
- The starter can cancel until the drive is finished or closed. That frees the hexagon at once and keeps
  its heat.
- A hexagon with no open drive says how the last one ended, if it was cancelled or closed without a
  photo, until the spot is cleaned.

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
| Hosting | GitHub Pages, updated by every push to `main` | 100 GB of traffic a month, and not for running a business |
| Usage and crashes | PostHog | 1 million events a month |

Photos move to Cloudflare R2 (10 GB free) when Supabase's 1 GB gets close.

## Data

The tables and rules are in `supabase/migrations/`.

| Table | Holds | Who can write | Who can read |
|---|---|---|---|
| `reports` | reporter, pin, hexagon, photo, note, time | signed-in people | everyone, **without the reporter** |
| `drives` | hexagon, starter, start time, meeting point, WhatsApp link, after-photo, finished, cancelled and closing times | the starter | everyone, without the starter's account. **Only people who joined get the WhatsApp link** |
| `drive_members` | drive, person | each person adds or removes themselves | nobody; everyone sees a count |
| `flags` | photo, person | signed-in people | only us |

There is no table for names, because no screen shows one.

Enforced in the database, not only in the app:

- The app cannot reach the tables. It reads three views (`map_spots`, `map_reports`, `map_drives`) that leave
  out people's ids, and changes things only through seven functions that check who is asking.
- The database refuses a second open drive on a hexagon, even if two people start one at the same moment.
- A drive cannot have a finished time without an after-photo, and the server sets that time. It refuses
  photos outside the 3-day window.
- Chat links must be `https://chat.whatsapp.com/` invites.
- Photos need a login, must be JPEGs of up to 2 MB, and are limited to 30 a day per person. A report needs
  a new photo that the same person uploaded, so that limits reports too.
- Photo names are random. Supabase's usual advice puts the person's id in the path, which would show who
  reported what.
- Photos are shrunk in the browser first, which also removes hidden location data.

`npm test` runs the real migration in a Postgres inside Node, with stand-ins for the parts Supabase provides.

To take down a flagged photo, delete its file in Supabase Storage and then its row in `reports`.

## Known constraints

- The camera must open straight from the tap. Waiting for location first makes phone browsers block it.
- Browsers do not give a photo's location, so the pin starts at the person's position and they drag it.
  If we cannot find them, or only to within 200 m, they must place the pin by hand before they can report.
- Location only works over HTTPS (or on localhost).
- Supabase's built-in email only reaches our own team, twice an hour, and only with a link. Letting other
  people in, and sending codes, needs our own email service (such as Resend) and a domain.
- A link signs people in wherever it opens, which on a phone may be a different browser. Codes avoid that.
- Keep "Confirm email" on and anonymous sign-ins off. The Site URL must be the app's own address.

## Build order

1. **Map** with hexagons and labelled sample data
2. Sign-in and reporting
3. Drives: start, join, finish
4. Test on real phones, then put it online
5. iPhone and Android apps

## Where it stands

The app reads and saves through Supabase (`src/server.ts`) and opens on Mumbai. Anyone can look; reporting,
drives and flagging need sign-in. It has only run against a local stand-in, because there is no Supabase
project yet. It needs `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.
It is one screen, so there is no router yet. Expo Router comes in when a drive needs its own link to share.

## Left open

- App name. "Cleanup" is a working title.
- **Before launch:** one inbox can make many accounts (name+1@, name+2@), so one person could heat a spot alone.
- People who joined are not told when a drive is cancelled; they see it only on the map. Notifications are
  not in the MVP, so the starter is asked to post in the WhatsApp group.
- A drive cannot be moved. The starter cancels it and starts another, and people have to join again.
- Nothing limits how many drives one person can have open, so one account could hold many hexagons.
- Whether people who joined should see each other's first names. For now everyone sees only a count.
- Supabase will not delete an account that still owns photos, so account deletion has to remove those first.
- App stores require blocking and reporting of users' content, so step 5 needs more than the flag button.
