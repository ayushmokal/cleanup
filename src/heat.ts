import type { Feature, FeatureCollection } from 'geojson';
import { cellToBoundary, cellToLatLng, latLngToCell } from 'h3-js';

export type Report = {
  id: string;
  lat: number;
  lng: number;
  reporterId: string;
  createdAt: string;
  note?: string;
  photo?: string;
};

export type Drive = {
  id: string;
  cell: string;
  startsAt: string;
  meetingPoint: string;
  /** Includes the person who started it. */
  going: number;
  /** Whether the person looking started it, and whether they are going. */
  mine: boolean;
  joined: boolean;
  /** Only people who joined may see this. */
  chatLink?: string;
  finishedAt?: string;
  afterPhoto?: string;
  cancelledAt?: string;
};

export type Level = 'clean' | 'reported' | 'warm' | 'hot';

export type Spot = {
  cell: string;
  level: Level;
  /** Different people who reported since the last finished drive. */
  people: number;
  reports: Report[];
  /** The open drive, if there is one. */
  drive?: Drive;
  /** The last finished drive. */
  cleaned?: Drive & { finishedAt: string };
  /** The last drive that was cancelled or closed without an after-photo, if the spot hasn't been cleaned since. */
  ended?: Drive;
};

/** H3 resolution 9, about 200 m a side. */
const RESOLUTION = 9;

export const cellAt = (lat: number, lng: number) => latLngToCell(lat, lng, RESOLUTION);

const levelFor = (people: number): Level =>
  people === 0 ? 'clean' : people === 1 ? 'reported' : people < 4 ? 'warm' : 'hot';

const time = (iso: string) => Date.parse(iso);

export const DAY = 86_400_000;
const PHOTO_DAYS = 3;
const MAX_DAYS_AHEAD = 30;

/** The after-photo has to be in by then, or the drive closes and the hexagon keeps its heat. */
export const photoDeadline = (drive: Drive) => time(drive.startsAt) + PHOTO_DAYS * DAY;

const endOf = (drive: Drive) => (drive.cancelledAt ? time(drive.cancelledAt) : photoDeadline(drive));

export function stageOf(drive: Drive, now: number): 'planned' | 'needs photo' | 'finished' | 'closed' | 'cancelled' {
  if (drive.finishedAt) return 'finished';
  if (drive.cancelledAt) return 'cancelled';
  if (now < time(drive.startsAt)) return 'planned';
  return now < photoDeadline(drive) ? 'needs photo' : 'closed';
}

/** What is wrong with a new drive, or null. Far-off dates are refused because an open drive blocks others. */
export function driveProblem(startsAt: number, meetingPoint: string, now: number): string | null {
  if (Number.isNaN(startsAt)) return 'Pick a date and time.';
  if (startsAt <= now) return 'Pick a time that hasn’t passed.';
  if (startsAt > now + MAX_DAYS_AHEAD * DAY) return `Pick a date in the next ${MAX_DAYS_AHEAD} days.`;
  if (!meetingPoint.trim()) return 'Say where people should meet.';
  return null;
}

/** Finds a WhatsApp invite in whatever was pasted and rebuilds it, so no other link can get through. */
export function chatLinkFrom(pasted: string): string | null {
  const code = pasted.match(/chat\.whatsapp\.com\/(?:invite\/)?([\w-]{10,})/)?.[1];
  return code ? `https://chat.whatsapp.com/${code}` : null;
}

/** Groups reports and drives into hexagons, hottest first. */
// ponytail: scans everything in memory, move to a SQL view once one screen holds thousands of reports
export function spotsFrom(reports: Report[], drives: Drive[], now: number): Spot[] {
  const byCell = new Map<string, Spot>();
  const spotAt = (cell: string) => {
    let spot = byCell.get(cell);
    if (!spot) byCell.set(cell, (spot = { cell, level: 'clean', people: 0, reports: [] }));
    return spot;
  };

  // Kept apart so an ended drive can't put a hexagon on the map by itself.
  const ended = new Map<string, Drive>();

  for (const drive of drives) {
    const stage = stageOf(drive, now);
    if (stage === 'closed' || stage === 'cancelled') {
      const last = ended.get(drive.cell);
      if (!last || endOf(drive) > endOf(last)) ended.set(drive.cell, drive);
      continue;
    }
    const spot = spotAt(drive.cell);
    const { finishedAt } = drive;
    if (finishedAt) {
      if (!spot.cleaned || time(finishedAt) > time(spot.cleaned.finishedAt)) spot.cleaned = { ...drive, finishedAt };
    } else if (!spot.drive || time(drive.startsAt) < time(spot.drive.startsAt)) {
      spot.drive = drive;
    }
  }

  for (const report of reports) {
    const spot = spotAt(cellAt(report.lat, report.lng));
    if (!spot.cleaned || time(report.createdAt) > time(spot.cleaned.finishedAt)) spot.reports.push(report);
  }

  for (const spot of byCell.values()) {
    spot.reports.sort((a, b) => time(b.createdAt) - time(a.createdAt));
    spot.people = new Set(spot.reports.map((r) => r.reporterId)).size;
    spot.level = levelFor(spot.people);
    const last = ended.get(spot.cell);
    if (last && (!spot.cleaned || endOf(last) > time(spot.cleaned.finishedAt))) spot.ended = last;
  }

  return [...byCell.values()].sort((a, b) => b.people - a.people || b.reports.length - a.reports.length);
}

export function centerOf(cell: string): [lng: number, lat: number] {
  const [lat, lng] = cellToLatLng(cell);
  return [lng, lat];
}

/** Each spot becomes a hexagon plus a centre point, which carries the number and the zoomed-out dot. */
export function toGeoJSON(spots: Spot[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: spots.flatMap(({ cell, level, people, drive }): Feature[] => {
      const properties = { cell, level, people, hasDrive: !!drive };
      return [
        { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [cellToBoundary(cell, true)] } },
        { type: 'Feature', properties, geometry: { type: 'Point', coordinates: centerOf(cell) } },
      ];
    }),
  };
}
