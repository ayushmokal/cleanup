// Made-up data so the map can be built before the database exists. Deleted in step 2.
import { cellAt, DAY, type Drive, type Report } from './heat';
import { nextSunday } from './DriveForm';

const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const PLACES: [lat: number, lng: number, reports: number][] = [
  [19.1312, 72.8128, 22],
  [19.1405, 72.8085, 5],
  [19.1188, 72.8232, 9],
  [19.1035, 72.8262, 17],
  [19.1262, 72.8375, 4],
  [19.1105, 72.8395, 11],
  [19.0925, 72.8325, 3],
  [19.1358, 72.8265, 7],
  [19.0968, 72.8455, 2],
];

const NOTES = [
  'Plastic all along the wall',
  'Bags piled up since last week',
  'Overflowing bin, spilling onto the road',
  'Food waste, dogs tearing the bags',
  'Construction rubble and bottles',
  'Broken glass, careful here',
  'Drain blocked with wrappers',
  'Smells bad, lots of flies',
  'Old mattresses on the footpath',
  'Garden waste mixed with plastic',
  'Worse after the weekend',
];

// Spreads each place's reports outwards so they cover neighbouring hexagons, densest in the middle.
export const sampleReports: Report[] = PLACES.flatMap(([lat, lng, count], place) =>
  Array.from({ length: count }, (_, i) => {
    const reach = 0.0009 * Math.sqrt(i);
    return {
      id: `${place}-${i}`,
      lat: lat + reach * Math.cos(i * 2.4),
      lng: lng + reach * Math.sin(i * 2.4),
      reporterId: `person-${(place * 5 + i) % 23}`,
      createdAt: daysFromNow(-0.3 - i * 0.8),
      note: NOTES[(place * 3 + i) % NOTES.length],
    };
  }),
);

const visitor = { mine: false, joined: false };

export const sampleDrives: Drive[] = [
  { id: 'a', cell: cellAt(19.1312, 72.8128), startsAt: nextSunday().toISOString(), meetingPoint: 'North end of the beach', going: 14, ...visitor },
  { id: 'b', cell: cellAt(19.1105, 72.8395), startsAt: nextSunday().toISOString(), meetingPoint: 'By the footbridge', going: 5, ...visitor },
  // Started by you this morning, so the after-photo step can be tried.
  { id: 'c', cell: cellAt(19.1358, 72.8265), startsAt: daysFromNow(-0.12), meetingPoint: 'Outside the garden gate', going: 6, mine: true, joined: true },
  // Never got its after-photo, so it has closed and its hexagon is still hot.
  { id: 'd', cell: cellAt(19.1188, 72.8232), startsAt: daysFromNow(-5), meetingPoint: 'Creek bridge', going: 3, ...visitor },
  ...[
    [19.1155, 72.8305],
    [19.1442, 72.8178],
    [19.1005, 72.8372],
  ].map(([lat, lng], i) => ({
    id: `done-${i}`,
    cell: cellAt(lat, lng),
    startsAt: daysFromNow(-6 - i * 4),
    meetingPoint: '',
    going: 8 + i,
    ...visitor,
    finishedAt: daysFromNow(-6 - i * 4),
  })),
];
