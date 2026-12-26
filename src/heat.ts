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
  going: number;
  finishedAt?: string;
};

export type Level = 'clean' | 'reported' | 'warm' | 'hot';

export type Spot = {
  cell: string;
  level: Level;
  /** Different people who reported since the last finished drive. */
  people: number;
  reports: Report[];
  drive?: Drive;
  cleanedAt?: string;
};

/** H3 resolution 9, about 200 m a side. */
const RESOLUTION = 9;

export const cellAt = (lat: number, lng: number) => latLngToCell(lat, lng, RESOLUTION);

const levelFor = (people: number): Level =>
  people === 0 ? 'clean' : people === 1 ? 'reported' : people < 4 ? 'warm' : 'hot';

const time = (iso: string) => Date.parse(iso);

/** Groups reports and drives into hexagons, hottest first. */
// ponytail: scans everything in memory, move to a SQL view once one screen holds thousands of reports
export function spotsFrom(reports: Report[], drives: Drive[]): Spot[] {
  const byCell = new Map<string, Spot>();
  const spotAt = (cell: string) => {
    let spot = byCell.get(cell);
    if (!spot) byCell.set(cell, (spot = { cell, level: 'clean', people: 0, reports: [] }));
    return spot;
  };

  for (const drive of drives) {
    const spot = spotAt(drive.cell);
    if (drive.finishedAt) {
      if (!spot.cleanedAt || time(drive.finishedAt) > time(spot.cleanedAt)) spot.cleanedAt = drive.finishedAt;
    } else if (!spot.drive || time(drive.startsAt) < time(spot.drive.startsAt)) {
      spot.drive = drive;
    }
  }

  for (const report of reports) {
    const spot = spotAt(cellAt(report.lat, report.lng));
    if (!spot.cleanedAt || time(report.createdAt) > time(spot.cleanedAt)) spot.reports.push(report);
  }

  for (const spot of byCell.values()) {
    spot.reports.sort((a, b) => time(b.createdAt) - time(a.createdAt));
    spot.people = new Set(spot.reports.map((r) => r.reporterId)).size;
    spot.level = levelFor(spot.people);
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
