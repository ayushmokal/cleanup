import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cellAt, chatLinkFrom, DAY, driveProblem, spotsFrom as spotsAt, stageOf, toGeoJSON } from './heat.ts';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const spotsFrom = (people, drives, now = NOW) => spotsAt(people ? [{ cell, people }] : [], drives, now);
const here = { lat: 19.1312, lng: 72.8128 };
const cell = cellAt(here.lat, here.lng);
const drive = (id, day, finished) => ({
  id,
  cell,
  startsAt: `2026-12-${day}T02:00:00Z`,
  meetingPoint: 'Gate',
  going: 3,
  ...(finished && { finishedAt: `2026-12-${day}T05:00:00Z` }),
});

test('heat climbs with the number of people', () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => spotsFrom(n, [])[0].level), ['reported', 'warm', 'warm', 'hot']);
});

test('a finished drive leaves a clean spot until someone reports it again', () => {
  const done = drive('done', '10', true);
  assert.equal(spotsFrom(0, [done])[0].level, 'clean');
  assert.equal(spotsFrom(1, [done])[0].level, 'reported');
});

test('a planned drive does not cool the spot', () => {
  const [spot] = spotsFrom(1, [drive('soon', '12')]);
  assert.equal(spot.level, 'reported');
  assert.equal(spot.drive.id, 'soon');
});

test('hexagons are closed rings in lng, lat order', () => {
  const [polygon, point] = toGeoJSON(spotsFrom(1, [])).features;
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
  const late = Date.parse('2026-12-14T12:00:00Z');
  const [spot] = spotsFrom(4, [drive('old', '10')], late);
  assert.equal(spot.level, 'hot');
  assert.equal(spot.drive, undefined);
  assert.equal(spotsFrom(4, [drive('old', '10'), drive('new', '20')], late)[0].drive.id, 'new');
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
  const cancelled = { ...drive('off', '20'), cancelledAt: '2026-12-10T00:00:00Z' };
  assert.equal(stageOf(cancelled, NOW), 'cancelled');
  const [spot] = spotsFrom(4, [cancelled]);
  assert.equal(spot.level, 'hot');
  assert.equal(spot.drive, undefined);
  assert.equal(spot.ended.id, 'off');
  assert.equal(spotsFrom(4, [cancelled, drive('new', '20')])[0].drive.id, 'new');
});

test('the drive that ended last is the one remembered, until the spot is cleaned', () => {
  const late = Date.parse('2026-12-20T12:00:00Z');
  const closed = drive('closed', '10'); // closes on the 13th
  const cancelled = { ...drive('off', '18'), cancelledAt: '2026-12-12T00:00:00Z' };
  assert.equal(spotsFrom(4, [closed, cancelled], late)[0].ended.id, 'closed');
  assert.equal(spotsFrom(4, [cancelled, closed], late)[0].ended.id, 'closed');
  assert.equal(spotsFrom(4, [closed, cancelled, drive('done', '15', true)], late)[0].ended, undefined);
});

test('an ended drive does not put an unreported hexagon on the map', () => {
  assert.deepEqual(spotsFrom(0, [drive('old', '01'), { ...drive('off', '20'), cancelledAt: '2026-12-10T00:00:00Z' }]), []);
});
