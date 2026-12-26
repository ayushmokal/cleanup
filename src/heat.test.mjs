import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cellAt, chatLinkFrom, DAY, driveProblem, spotsFrom as spotsAt, stageOf, toGeoJSON } from './heat.ts';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const spotsFrom = (reports, drives, now = NOW) => spotsAt(reports, drives, now);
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

test('a drive with no after-photo closes 3 days after it starts, to the millisecond', () => {
  const planned = drive('d', '10');
  const start = Date.parse(planned.startsAt);
  assert.equal(stageOf(planned, start - 1), 'planned');
  assert.equal(stageOf(planned, start), 'needs photo');
  assert.equal(stageOf(planned, start + 3 * DAY - 1), 'needs photo');
  assert.equal(stageOf(planned, start + 3 * DAY), 'closed');
  assert.equal(stageOf(drive('d', '10', true), start + 30 * DAY), 'finished');
});

test('a closed drive keeps the heat and makes way for a new one', () => {
  const reports = ['a', 'b', 'c', 'd'].map((p) => report(p, '01'));
  const late = Date.parse('2026-12-14T12:00:00Z');
  const [spot] = spotsFrom(reports, [drive('old', '10')], late);
  assert.equal(spot.level, 'hot');
  assert.equal(spot.drive, undefined);
  assert.equal(spotsFrom(reports, [drive('old', '10'), drive('new', '20')], late)[0].drive.id, 'new');
});

test('new drives need a time in the next 30 days and a meeting point', () => {
  assert.equal(driveProblem(NOW + DAY, 'Gate 2', NOW), null);
  assert.match(driveProblem(NaN, 'Gate 2', NOW), /date and time/);
  assert.match(driveProblem(NOW, 'Gate 2', NOW), /passed/);
  assert.match(driveProblem(NOW + 31 * DAY, 'Gate 2', NOW), /30 days/);
  assert.match(driveProblem(NOW + DAY, '   ', NOW), /meet/);
});

test('only WhatsApp invites get through as chat links', () => {
  const clean = 'https://chat.whatsapp.com/AbCdEfGhIjK123';
  assert.equal(chatLinkFrom('Join my group: https://chat.whatsapp.com/AbCdEfGhIjK123?mode=ems_copy_t'), clean);
  assert.equal(chatLinkFrom('chat.whatsapp.com/invite/AbCdEfGhIjK123'), clean);
  assert.equal(chatLinkFrom('https://evil.example/login'), null);
  assert.equal(chatLinkFrom('javascript:alert(1)//chat.whatsapp.com/AbCdEfGhIjK123'), clean);
});

test('a cancelled drive keeps the heat, frees the hexagon and is remembered', () => {
  const reports = ['a', 'b', 'c', 'd'].map((p) => report(p, '01'));
  const cancelled = { ...drive('off', '20'), cancelledAt: '2026-12-10T00:00:00Z' };
  assert.equal(stageOf(cancelled, NOW), 'cancelled');
  const [spot] = spotsFrom(reports, [cancelled]);
  assert.equal(spot.level, 'hot');
  assert.equal(spot.drive, undefined);
  assert.equal(spot.ended.id, 'off');
  assert.equal(spotsFrom(reports, [cancelled, drive('new', '20')])[0].drive.id, 'new');
});

test('the drive that ended last is the one remembered, until the spot is cleaned', () => {
  const reports = [report('a', '01'), report('b', '19')];
  const late = Date.parse('2026-12-20T12:00:00Z');
  const closed = drive('closed', '10'); // closes on the 13th
  const cancelled = { ...drive('off', '18'), cancelledAt: '2026-12-12T00:00:00Z' };
  assert.equal(spotsFrom(reports, [closed, cancelled], late)[0].ended.id, 'closed');
  assert.equal(spotsFrom(reports, [cancelled, closed], late)[0].ended.id, 'closed');
  assert.equal(spotsFrom(reports, [closed, cancelled, drive('done', '15', true)], late)[0].ended, undefined);
});

test('an ended drive does not put an unreported hexagon on the map', () => {
  assert.deepEqual(spotsFrom([], [drive('old', '01'), { ...drive('off', '20'), cancelledAt: '2026-12-10T00:00:00Z' }]), []);
});
