-- Everything the app stores, and every rule about who may see or change it.
--
-- `private` holds the tables. The app cannot reach them: Supabase's API does not serve that schema, no
-- access is granted on it, and row-level security has no policies, which means nobody gets through.
-- `public` holds the only things the app may use: three views to read and seven functions to write.

create extension if not exists btree_gist with schema extensions;
create schema private;

-- Tables ---------------------------------------------------------------------------------------------

create table private.reports (
  id uuid primary key default gen_random_uuid(),
  -- An H3 cell at resolution 9. Postgres here has no H3, so the app sends it and skips any that aren't real.
  cell text not null check (cell ~ '^89[0-9a-f]{13}$'),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- Never shown to anyone. Reports with a name, place and time would show where that person goes.
  reporter_id uuid not null references auth.users on delete cascade,
  photo text not null unique,
  note text check (char_length(note) between 1 and 200),
  created_at timestamptz not null default now()
);
create index on private.reports (cell, created_at);

create table private.drives (
  id uuid primary key default gen_random_uuid(),
  cell text not null check (cell ~ '^89[0-9a-f]{13}$'),
  -- Emptied if they delete their account, so a cleaned spot stays clean.
  starter_id uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  starts_at timestamptz not null check (starts_at > created_at and starts_at <= created_at + interval '720 hours'),
  -- With no after-photo by then, the drive is closed.
  closes_at timestamptz not null check (closes_at = starts_at + interval '72 hours'),
  meeting_point text not null check (meeting_point ~ '\S' and char_length(meeting_point) <= 120),
  -- Only people who joined may see this.
  chat_link text check (chat_link ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{10,64}$'),
  finished_at timestamptz check (finished_at >= starts_at and finished_at < closes_at),
  after_photo text unique,
  cancelled_at timestamptz check (cancelled_at < closes_at),
  check ((finished_at is null) = (after_photo is null)),
  check (finished_at is null or cancelled_at is null),
  -- One open drive per hexagon. It holds the hexagon from when it is made until it closes, unless it is
  -- finished or cancelled first. Two people starting one at the same moment cannot both succeed.
  constraint one_open_drive exclude using gist (cell with =, tstzrange(created_at, closes_at) with &&)
    where (finished_at is null and cancelled_at is null)
);
create index on private.drives (cell, created_at);

create table private.drive_members (
  drive_id uuid references private.drives on delete cascade,
  person_id uuid references auth.users on delete cascade,
  primary key (drive_id, person_id)
);

-- Reviewed by hand. To take a photo down, delete its file in Storage and then its report.
create table private.flags (
  photo text,
  person_id uuid references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo, person_id)
);

alter table private.reports enable row level security;
alter table private.drives enable row level security;
alter table private.drive_members enable row level security;
alter table private.flags enable row level security;

-- Photos ---------------------------------------------------------------------------------------------

-- Anyone with a photo's address can open it, but nobody can list them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 2097152, array['image/jpeg']);

create function private.photos_today() returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from storage.objects
  where bucket_id = 'photos' and owner_id = (select auth.uid())::text and created_at > now() - interval '1 day';
$$;

-- The name must be random. Supabase's usual advice puts the person's id in it, and these are public.
-- Every report needs a new photo, so 30 photos a day also limits how much one person can report.
create policy "Signed-in people add photos" on storage.objects for insert to authenticated
with check (
  bucket_id = 'photos'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  and (select private.photos_today()) < 30
);

-- Whether the caller uploaded this photo and hasn't used it yet.
create function private.is_my_new_photo(photo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select from storage.objects o
      where o.bucket_id = 'photos' and o.name = is_my_new_photo.photo and o.owner_id = (select auth.uid())::text
    )
    and not exists (select from private.reports r where r.photo = is_my_new_photo.photo)
    and not exists (select from private.drives d where d.after_photo = is_my_new_photo.photo);
$$;

-- What the app reads -----------------------------------------------------------------------------------

-- These run as their owner on purpose: they count and compare people's ids, which the app must not see.
-- Supabase's advisor will warn about that. Before adding a column, check it can't identify anyone.

-- Reports since the last finished drive on that hexagon.
create view public.map_reports with (security_invoker = false) as
select r.id, r.cell, r.lat, r.lng, r.photo, r.note, r.created_at
from private.reports r
where not exists (select from private.drives d where d.cell = r.cell and d.finished_at >= r.created_at);

-- Heat is the number of different people, so one person cannot turn a spot red alone.
create view public.map_spots with (security_invoker = false) as
select r.cell, count(distinct r.reporter_id)::int as people
from private.reports r
join public.map_reports m on m.id = r.id
group by r.cell;

-- For each hexagon: the open drive, the last finished one, and the last that was cancelled or closed.
create view public.map_drives with (security_invoker = false) as
select distinct on (d.cell, d.state)
  d.id, d.cell, d.starts_at, d.meeting_point, d.finished_at, d.after_photo, d.cancelled_at,
  (select count(*) from private.drive_members m where m.drive_id = d.id)::int as going,
  coalesce(d.starter_id = (select auth.uid()), false) as mine,
  d.joined,
  case when d.joined then d.chat_link end as chat_link
from (
  select *,
    case
      when finished_at is not null then 'finished'
      when cancelled_at is not null or closes_at <= now() then 'ended'
      else 'open'
    end as state,
    exists (
      select from private.drive_members m where m.drive_id = drives.id and m.person_id = (select auth.uid())
    ) as joined
  from private.drives
) d
order by d.cell, d.state, d.created_at desc;

-- What the app does --------------------------------------------------------------------------------------

-- The messages are shown to people as they are.

create function public.add_report(cell text, lat double precision, lng double precision, photo text, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_my_new_photo(photo) then
    raise exception 'That photo didn’t upload. Try again.';
  end if;
  insert into private.reports (cell, lat, lng, reporter_id, photo, note)
  values (cell, lat, lng, auth.uid(), photo, nullif(btrim(note, E' \t\r\n'), ''));
end $$;

create function public.start_drive(cell text, starts_at timestamptz, meeting_point text, chat_link text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if starts_at is null then
    raise exception 'Pick a date and time.';
  elsif starts_at <= now() then
    raise exception 'Pick a time that hasn’t passed.';
  elsif starts_at > now() + interval '720 hours' then
    raise exception 'Pick a date in the next 30 days.';
  elsif meeting_point is null or meeting_point !~ '\S' then
    raise exception 'Say where people should meet.';
  elsif not exists (select from public.map_spots s where s.cell = start_drive.cell) then
    raise exception 'Nobody has reported trash here since it was cleaned.';
  end if;

  insert into private.drives (cell, starter_id, starts_at, closes_at, meeting_point, chat_link)
  values (cell, auth.uid(), starts_at, starts_at + interval '72 hours', btrim(meeting_point, E' \t\r\n'), chat_link)
  returning id into new_id;
  insert into private.drive_members values (new_id, auth.uid());
  return new_id;
exception when exclusion_violation then
  raise exception 'Someone has already started a drive here.';
end $$;

create function public.join_drive(drive uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Locked, so it can't be cancelled between the check and the insert.
  perform from private.drives d where d.id = drive and d.starts_at > now() and d.cancelled_at is null for share;
  if not found then
    raise exception 'You can’t join this drive any more.';
  end if;
  insert into private.drive_members values (drive, auth.uid()) on conflict do nothing;
end $$;

create function public.leave_drive(drive uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.drive_members m using private.drives d
  where m.drive_id = drive and m.person_id = auth.uid() and d.id = m.drive_id
    and d.starts_at > now() and d.cancelled_at is null
    -- The starter cancels instead.
    and d.starter_id is distinct from auth.uid();
  if not found then
    raise exception 'You can’t leave this drive.';
  end if;
end $$;

create function public.finish_drive(drive uuid, photo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_my_new_photo(photo) then
    raise exception 'That photo didn’t upload. Try again.';
  end if;
  update private.drives d set finished_at = now(), after_photo = photo
  where d.id = drive and d.starter_id = auth.uid()
    and d.finished_at is null and d.cancelled_at is null
    and d.starts_at <= now() and d.closes_at > now();
  if not found then
    raise exception 'You can’t finish this drive.';
  end if;
end $$;

create function public.cancel_drive(drive uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.drives d set cancelled_at = now()
  where d.id = drive and d.starter_id = auth.uid()
    and d.finished_at is null and d.cancelled_at is null and d.closes_at > now();
  if not found then
    raise exception 'You can’t cancel this drive.';
  end if;
end $$;

create function public.flag_photo(photo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from private.reports r where r.photo = flag_photo.photo)
    and not exists (select from private.drives d where d.after_photo = flag_photo.photo) then
    raise exception 'That photo is gone.';
  end if;
  insert into private.flags (photo, person_id) values (photo, auth.uid()) on conflict do nothing;
end $$;

-- Who may use what ---------------------------------------------------------------------------------------

-- Some Supabase projects open every new view and function to everyone, including writing through views.
-- Close them all first, then open only what is needed.
revoke all on public.map_reports, public.map_spots, public.map_drives from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.add_report, public.start_drive, public.join_drive, public.leave_drive,
  public.finish_drive, public.cancel_drive, public.flag_photo
from public, anon, authenticated;

grant select on public.map_reports, public.map_spots, public.map_drives to anon, authenticated;
grant execute on function
  public.add_report, public.start_drive, public.join_drive, public.leave_drive,
  public.finish_drive, public.cancel_drive, public.flag_photo
to authenticated;

-- The upload policy above runs as the person uploading, so they need to reach this one.
grant usage on schema private to authenticated;
grant execute on function private.photos_today to authenticated;
