import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cellAt, spotsFrom, toGeoJSON } from './heat.ts';

const here = { lat: 19.1312, lng: 72.8128 };
const cell = cellAt(here.lat, here.lng);
const report = (reporterId, day) => ({
  ...here,
  id: `${reporterId}-${day}`,
  reporterId,
  createdAt: `2026-12-${day}T08:00:00Z`,
});
const drive = (id, day, finished) => ({
  id,
  cell,
  startsAt: `2026-12-${day}T02:00:00Z`,
  meetingPoint: 'Gate',
  going: 3,
  ...(finished && { finishedAt: `2026-12-${day}T05:00:00Z` }),
});

test('one person reporting many times stays at the lowest level', () => {
  const [spot] = spotsFrom([report('a', '01'), report('a', '02'), report('a', '03'), report('a', '04')], []);
  assert.equal(spot.people, 1);
  assert.equal(spot.level, 'reported');
});

test('heat climbs with different people', () => {
  const levels = [1, 2, 3, 4].map((n) => spotsFrom(['a', 'b', 'c', 'd'].slice(0, n).map((p) => report(p, '01')), [])[0].level);
  assert.deepEqual(levels, ['reported', 'warm', 'warm', 'hot']);
});

test('a finished drive cools the spot and a later report heats it again', () => {
  const old = ['a', 'b', 'c', 'd'].map((p) => report(p, '01'));
  const done = drive('done', '10', true);
  assert.equal(spotsFrom(old, [done])[0].level, 'clean');
  const [again] = spotsFrom([...old, report('a', '11')], [done]);
  assert.equal(again.level, 'reported');
  assert.equal(again.reports.length, 1);
});

test('the latest finished drive counts, whatever order they arrive in', () => {
  const [spot] = spotsFrom([report('a', '05')], [drive('new', '10', true), drive('old', '02', true)]);
  assert.equal(spot.level, 'clean');
});

test('a planned drive does not cool the spot, and the soonest one shows', () => {
  const [spot] = spotsFrom([report('a', '01')], [drive('later', '20'), drive('soon', '12')]);
  assert.equal(spot.level, 'reported');
  assert.equal(spot.drive.id, 'soon');
});

test('hexagons are closed rings in lng, lat order', () => {
  const [polygon, point] = toGeoJSON(spotsFrom([report('a', '01')], [])).features;
  const ring = polygon.geometry.coordinates[0];
  assert.equal(ring.length, 7);
  assert.deepEqual(ring[0], ring[6]);
  assert.ok(Math.abs(point.geometry.coordinates[0] - here.lng) < 0.01);
});
