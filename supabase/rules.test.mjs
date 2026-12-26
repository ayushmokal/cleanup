// Runs the real migration in a Postgres inside Node. The parts Supabase provides are stand-ins below.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { after, beforeEach, test } from 'node:test';

import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

import { cellAt, chatLinkFrom, stageOf } from '../src/heat.ts';

const SUPABASE = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  -- Supabase runs migrations as a role that skips row-level security but is not a superuser.
  create role migrator nologin noinherit bypassrls;
  grant anon, authenticated to migrator;
  grant create on database postgres to migrator;
  create schema extensions;
  create extension btree_gist with schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text,
    created_at timestamptz default now(), unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  alter table storage.objects owner to migrator;
  grant usage on schema auth, storage, extensions to anon, authenticated, migrator;
  grant all on all tables in schema auth, storage to migrator;
  grant all on storage.objects to anon, authenticated;
  grant usage, create on schema public to migrator;
  grant usage on schema public to anon, authenticated;
  -- The older, wide-open default, so the migration has to close things itself.
  alter default privileges for role migrator in schema public grant all on tables to anon, authenticated;
  alter default privileges for role migrator in schema public grant all on functions to anon, authenticated;
`;

const folder = new URL('./migrations/', import.meta.url);
const migrations = readdirSync(folder).sort().map((name) => readFileSync(new URL(name, folder), 'utf8'));

const empty = await PGlite.create({ extensions: { btree_gist } });
await empty.exec(SUPABASE);
await empty.exec('set role migrator');
for (const migration of migrations) await empty.exec(migration);
await empty.exec('reset role');

const here = { lat: 19.1312, lng: 72.8128 };
const cell = cellAt(here.lat, here.lng);
const [ana, ben, cat, dev] = Array.from({ length: 4 }, () => randomUUID());
let db;

beforeEach(async () => {
  await db?.close();
  db = await empty.clone();
  for (const id of [ana, ben, cat, dev]) await db.query('insert into auth.users values ($1)', [id]);
});

after(() => Promise.all([db.close(), empty.close()]));

/** Runs one statement the way the app would: as this person, or as a visitor when there is none. */
const as = (person, sql, params = []) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [person ? JSON.stringify({ sub: person }) : '']);
    await tx.exec(`set local role ${person ? 'authenticated' : 'anon'}`);
    return (await tx.query(sql, params)).rows;
  });
/** Runs as the database owner, to set things up or look behind the views. */
const owner = async (sql, params) => (await db.query(sql, params)).rows;

const upload = async (person, name = `${randomUUID()}.jpg`) => {
  await as(person, "insert into storage.objects (bucket_id, name, owner_id) values ('photos', $1, $2)", [name, person]);
  return name;
};
const report = async (person, at = here, note = null) =>
  as(person, 'select add_report($1, $2, $3, $4, $5)', [cellAt(at.lat, at.lng), at.lat, at.lng, await upload(person), note]);
const start = async (person, { hours = 24, place = 'Gate 2', chat = null, where = cell } = {}) =>
  (await as(person, "select start_drive($1, now() + $2 * interval '1 hour', $3, $4) as id", [where, hours, place, chat]))[0].id;
/** Moves a drive back in time, as if this many hours had passed. */
const wait = (id, hours) =>
  owner(
    `update private.drives set created_at = created_at - $2 * interval '1 hour', starts_at = starts_at - $2 * interval '1 hour',
     closes_at = closes_at - $2 * interval '1 hour', cancelled_at = cancelled_at - $2 * interval '1 hour' where id = $1`,
    [id, hours],
  );
const drives = (person) => as(person, 'select * from map_drives');
const people = async () => (await as(null, 'select people from map_spots where cell = $1', [cell]))[0]?.people ?? 0;

test('the app can reach exactly these things and nothing else', async () => {
  const reach = await owner(`
    select r.role, c.oid::regclass::text as thing, p.privilege as can
    from (values ('anon'), ('authenticated')) r(role)
    cross join pg_class c
    cross join (values ('select'), ('insert'), ('update'), ('delete'), ('truncate')) p(privilege)
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'v')
      and has_table_privilege(r.role, c.oid, p.privilege)
    union all
    select r.role, f.oid::regproc::text, 'call'
    from (values ('anon'), ('authenticated')) r(role) cross join pg_proc f
    where f.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege(r.role, f.oid, 'execute')
    order by 1, 2, 3`);
  const views = ['map_drives select', 'map_reports select', 'map_spots select'];
  const list = (role) => reach.filter((row) => row.role === role).map((row) => `${row.thing} ${row.can}`);
  assert.deepEqual(list('anon'), views);
  assert.deepEqual(
    list('authenticated').sort(),
    [...views, ...['add_report', 'cancel_drive', 'finish_drive', 'flag_photo', 'join_drive', 'leave_drive', 'private.photos_today', 'start_drive'].map((f) => `${f} call`)].sort(),
  );
});

test('every private table has row-level security', async () => {
  const open = await owner("select relname from pg_class where relnamespace = 'private'::regnamespace and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(open, []);
});

test('visitors can look but not touch, and tables are out of reach for everyone', async () => {
  await report(ana);
  assert.equal(await people(), 1);
  for (const person of [null, ben]) {
    await assert.rejects(as(person, 'select * from private.reports'), /permission denied/);
    await assert.rejects(as(person, 'delete from map_reports'), /permission denied/);
    await assert.rejects(as(person, "update map_reports set note = 'x'"), /permission denied/);
  }
  await assert.rejects(as(null, 'select join_drive($1)', [randomUUID()]), /permission denied/);
  await assert.rejects(upload(null), /row-level security/);
});

test('nothing the app can read contains anyone’s id', async () => {
  await report(ana);
  const id = await start(ana);
  await as(ben, 'select join_drive($1)', [id]);
  for (const person of [null, ana, ben]) {
    for (const view of ['map_reports', 'map_spots', 'map_drives']) {
      const seen = JSON.stringify(await as(person, `select * from ${view}`));
      assert.notEqual(seen, '[]');
      for (const secret of [ana, ben]) assert.ok(!seen.includes(secret), `${view} shows an id`);
    }
  }
});

test('photos need a random name, a login and the right bucket, and stop at 30 a day', async () => {
  await assert.rejects(upload(ana, `${ana}/photo.jpg`), /row-level security/);
  await assert.rejects(upload(ana, 'photo.jpg'), /row-level security/);
  await assert.rejects(as(ana, "insert into storage.objects (bucket_id, name, owner_id) values ('other', $1, $2)", [`${randomUUID()}.jpg`, ana]), /row-level security/);
  for (let i = 0; i < 30; i++) await upload(ana);
  await assert.rejects(upload(ana), /row-level security/);
  await upload(ben);
  assert.deepEqual(await as(ana, 'select * from storage.objects'), [], 'nobody can list photos');
});

test('a report needs the person’s own new photo and a real-looking place', async () => {
  const add = (person, photo, { at = cell, lat = here.lat, note = null } = {}) =>
    as(person, 'select add_report($1, $2, $3, $4, $5)', [at, lat, here.lng, photo, note]);
  const photo = await upload(ana);
  await assert.rejects(add(ben, photo), /didn’t upload/);
  await assert.rejects(add(ana, 'missing.jpg'), /didn’t upload/);
  await assert.rejects(add(ana, photo, { at: 'nonsense' }), /check constraint/);
  await assert.rejects(add(ana, photo, { lat: 91 }), /check constraint/);
  await assert.rejects(add(ana, photo, { lat: NaN }), /check constraint/);
  await assert.rejects(add(ana, photo, { note: 'x'.repeat(201) }), /check constraint/);
  await add(ana, photo, { note: '  By the wall\n' });
  await assert.rejects(add(ana, photo), /didn’t upload/);
  const [seen] = await as(null, 'select note, photo from map_reports');
  assert.deepEqual(seen, { note: 'By the wall', photo });
});

test('one person cannot heat a spot alone', async () => {
  for (let i = 0; i < 4; i++) await report(ana);
  assert.equal(await people(), 1);
  await report(ben);
  assert.equal(await people(), 2);
});

test('starting a drive follows the app’s rules', async () => {
  await assert.rejects(start(ana), /Nobody has reported/);
  await report(ana);
  await assert.rejects(start(ana, { hours: 0 }), /hasn’t passed/);
  await assert.rejects(start(ana, { hours: 721 }), /30 days/);
  await assert.rejects(start(ana, { place: ' \n ' }), /should meet/);
  await assert.rejects(start(ana, { chat: 'https://evil.example/x' }), /check constraint/);
  await assert.rejects(start(ana, { chat: 'https://chat.whatsapp.com/AbCdEfGhIjK123/../../x' }), /check constraint/);
  await start(ana, { chat: chatLinkFrom('Join: https://chat.whatsapp.com/AbCdEfGhIjK123?mode=x') });
  await assert.rejects(start(ben), /already started/);
});

test('the table itself refuses a second open drive', async () => {
  await report(ana);
  await start(ana);
  await assert.rejects(
    owner("insert into private.drives (cell, starts_at, closes_at, meeting_point) values ($1, now() + interval '1 hour', now() + interval '73 hours', 'x')", [cell]),
    /one_open_drive/,
  );
});

test('only people who joined see the chat link, and only until they leave', async () => {
  await report(ana);
  const chat = 'https://chat.whatsapp.com/AbCdEfGhIjK123';
  const id = await start(ana, { chat });
  const seen = async (person) => {
    const [{ going, mine, joined, chat_link }] = await drives(person);
    return { going, mine, joined, chat_link };
  };
  assert.deepEqual(await seen(ana), { going: 1, mine: true, joined: true, chat_link: chat });
  assert.deepEqual(await seen(ben), { going: 1, mine: false, joined: false, chat_link: null });
  assert.deepEqual(await seen(null), { going: 1, mine: false, joined: false, chat_link: null });
  await as(ben, 'select join_drive($1)', [id]);
  await as(ben, 'select join_drive($1)', [id]);
  assert.deepEqual(await seen(ben), { going: 2, mine: false, joined: true, chat_link: chat });
  await as(ben, 'select leave_drive($1)', [id]);
  assert.deepEqual(await seen(ben), { going: 1, mine: false, joined: false, chat_link: null });
  await assert.rejects(as(ana, 'select leave_drive($1)', [id]), /can’t leave/);
});

test('only the starter finishes, with their own photo, between the start and 3 days later', async () => {
  await report(ana);
  await report(ben);
  const id = await start(ana);
  const finish = async (person, photo) => as(person, 'select finish_drive($1, $2)', [id, photo ?? (await upload(person))]);
  await assert.rejects(finish(ana), /can’t finish/, 'too early');
  await wait(id, 24);
  await assert.rejects(finish(ben), /can’t finish/, 'not the starter');
  await assert.rejects(finish(ana, await upload(ben)), /didn’t upload/, 'someone else’s photo');
  await assert.rejects(as(ben, 'select join_drive($1)', [id]), /can’t join/, 'already started');
  await wait(id, 72);
  await assert.rejects(finish(ana), /can’t finish/, 'too late');
  await wait(id, -1);
  assert.equal(await people(), 2);
  await finish(ana);
  assert.equal(await people(), 0);
  await assert.rejects(finish(ana), /can’t finish/, 'twice');
  await assert.rejects(as(ana, 'select cancel_drive($1)', [id]), /can’t cancel/, 'after finishing');
  await report(cat);
  assert.equal(await people(), 1, 'a new report heats it up again');
});

test('a cancelled or closed drive keeps the heat and frees the hexagon', async () => {
  await report(ana);
  const first = await start(ana);
  await assert.rejects(as(ben, 'select cancel_drive($1)', [first]), /can’t cancel/);
  await as(ana, 'select cancel_drive($1)', [first]);
  await assert.rejects(as(ben, 'select join_drive($1)', [first]), /can’t join/);
  await wait(first, 200);
  const second = await start(ben);
  await wait(second, 24 + 72);
  await assert.rejects(as(ben, 'select cancel_drive($1)', [second]), /can’t cancel/, 'already closed');
  const third = await start(cat);
  assert.equal(await people(), 1);
  // The open one, and only the latest of the two that ended. The app's own rules must agree on both.
  const seen = (await drives(null)).map((d) => [d.id, stageOf({ startsAt: d.starts_at.toISOString() }, Date.now())]);
  assert.deepEqual(new Map(seen), new Map([[second, 'closed'], [third, 'planned']]));
});

test('flags count once per person and only for photos on the map', async () => {
  await report(ana);
  const [{ photo }] = await as(null, 'select photo from map_reports');
  await as(ben, 'select flag_photo($1)', [photo]);
  await as(ben, 'select flag_photo($1)', [photo]);
  await as(cat, 'select flag_photo($1)', [photo]);
  assert.equal((await owner('select * from private.flags')).length, 2);
  await assert.rejects(as(ben, "select flag_photo('nope.jpg')"), /is gone/);
});

test('deleting an account removes its reports but keeps cleaned spots clean', async () => {
  await report(ana);
  await report(ben);
  const id = await start(ana);
  await wait(id, 25);
  await as(ana, 'select finish_drive($1, $2)', [id, await upload(ana)]);
  await owner('delete from auth.users where id = $1', [ana]);
  assert.equal(await people(), 0);
  assert.equal((await drives(null))[0].finished_at instanceof Date, true);
  assert.equal((await owner('select * from private.reports')).length, 1);
});

test('heat counts the different people since the last finished drive, whatever the order', async () => {
  const at = (hours) => new Date(Date.UTC(2026, 10, 1) + hours * 3_600_000).toISOString();
  const everyone = [ana, ben, cat, dev];
  const spots = [0, 1, 2, 3, 4, 5].map((i) => ({ lat: here.lat + i * 0.01, lng: here.lng }));
  // A fixed shuffle, so a failure can be repeated.
  let seed = 7;
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const reports = Array.from({ length: 120 }, (_, i) => ({ id: String(i), ...spots[pick(6)], reporterId: everyone[pick(4)], createdAt: at(pick(400)) }));
  const done = spots.slice(0, 4).flatMap((s) => {
    const hours = pick(300);
    return [hours, hours + 90].map((h) => ({ cell: cellAt(s.lat, s.lng), startsAt: at(h), finishedAt: at(h + 2) }));
  });
  for (const r of reports) {
    await owner('insert into private.reports (cell, lat, lng, reporter_id, photo, created_at) values ($1, $2, $3, $4, $5, $6)', [cellAt(r.lat, r.lng), r.lat, r.lng, r.reporterId, r.id, r.createdAt]);
  }
  for (const [i, d] of done.entries()) {
    await owner(
      `insert into private.drives (cell, created_at, starts_at, closes_at, meeting_point, finished_at, after_photo)
       values ($1, $2::timestamptz - interval '1 hour', $2, $2::timestamptz + interval '72 hours', 'x', $3, $4)`,
      [d.cell, d.startsAt, d.finishedAt, `after-${i}`],
    );
  }
  // The same rule, written a second way.
  const lastCleaned = (c) => done.filter((d) => d.cell === c).map((d) => d.finishedAt).sort().at(-1) ?? '';
  const counted = reports.filter((r) => r.createdAt > lastCleaned(cellAt(r.lat, r.lng)));
  const expected = {};
  for (const r of counted) (expected[cellAt(r.lat, r.lng)] ??= new Set()).add(r.reporterId);
  assert.ok(counted.length > 20 && counted.length < reports.length);
  const seen = await as(null, 'select * from map_spots');
  assert.deepEqual(Object.fromEntries(seen.map((s) => [s.cell, s.people])), Object.fromEntries(Object.entries(expected).map(([c, set]) => [c, set.size])));
  assert.equal((await as(null, 'select id from map_reports')).length, counted.length);
});
