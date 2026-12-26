import { createClient, isAuthApiError, type PostgrestError } from '@supabase/supabase-js';
import { getResolution, isValidCell } from 'h3-js';
import { useEffect, useState } from 'react';

import type { NewDrive } from './DriveForm';
import { cellAt, type Drive, type Heat, type Report } from './heat';
import { PlainError } from './useAction';

// Both are public. What people may see and do is decided by the rules in supabase/migrations.
const supabase = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
const photos = supabase.storage.from('photos');

/** The database raises P0001 with messages meant for people. Anything else is technical. */
function check<T>({ data, error }: { data: T; error: PostgrestError | null }): T {
  if (error) throw error.code === 'P0001' ? new PlainError(error.message) : error;
  return data;
}

// Reading ---------------------------------------------------------------------------------------------

export type MapData = { heat: Heat[]; drives: Drive[] };

type DriveRow = {
  id: string;
  cell: string;
  starts_at: string;
  meeting_point: string;
  going: number;
  mine: boolean;
  joined: boolean;
  chat_link: string | null;
  finished_at: string | null;
  after_photo: string | null;
  cancelled_at: string | null;
};

// The database can't tell if a hexagon exists, and drawing one that doesn't would break the whole map.
const isReal = ({ cell }: { cell: string }) => isValidCell(cell) && getResolution(cell) === 9;

// ponytail: loads every hexagon, and Supabase returns at most 1000 rows. Load by map area before then.
export async function loadMap(): Promise<MapData> {
  const [heat, drives] = await Promise.all([
    supabase.from('map_spots').select('cell, people').order('people', { ascending: false }).then(check),
    supabase.from('map_drives').select().then(check),
  ]);
  return {
    heat: (heat as Heat[]).filter(isReal),
    drives: (drives as DriveRow[]).filter(isReal).map((row) => ({
      id: row.id,
      cell: row.cell,
      startsAt: row.starts_at,
      meetingPoint: row.meeting_point,
      going: row.going,
      mine: row.mine,
      joined: row.joined,
      chatLink: row.chat_link ?? undefined,
      finishedAt: row.finished_at ?? undefined,
      afterPhoto: row.after_photo ?? undefined,
      cancelledAt: row.cancelled_at ?? undefined,
    })),
  };
}

export async function loadReports(cell: string): Promise<Report[]> {
  const rows = check(
    await supabase.from('map_reports').select('id, photo, note, created_at').eq('cell', cell).order('created_at', { ascending: false }).limit(5),
  ) as { id: string; photo: string; note: string | null; created_at: string }[];
  return rows.map(({ id, photo, note, created_at }) => ({ id, photo, note: note ?? undefined, createdAt: created_at }));
}

export const photoUrl = (name: string) => photos.getPublicUrl(name).data.publicUrl;

// Changing things -----------------------------------------------------------------------------------------

/** Returns the photo's random name, which must not say who took it. */
async function upload(uri: string): Promise<string> {
  const name = `${crypto.randomUUID()}.jpg`;
  const photo = await (await fetch(uri)).blob();
  const { error } = await photos.upload(name, photo, { contentType: 'image/jpeg' });
  if (error && /row-level security/.test(error.message)) throw new PlainError('You can add 30 photos a day. Try again tomorrow.');
  if (error) throw error;
  return name;
}

const call = async (name: string, args: Record<string, unknown>) => check(await supabase.rpc(name, args));

export async function sendReport([lng, lat]: [lng: number, lat: number], photo: string, note: string): Promise<string> {
  const cell = cellAt(lat, lng);
  await call('add_report', { cell, lat, lng, photo: await upload(photo), note });
  return cell;
}

export const startDrive = (cell: string, { startsAt, meetingPoint, chatLink }: NewDrive) =>
  call('start_drive', { cell, starts_at: startsAt, meeting_point: meetingPoint, chat_link: chatLink ?? null });
export const joinDrive = (drive: string) => call('join_drive', { drive });
export const leaveDrive = (drive: string) => call('leave_drive', { drive });
export const cancelDrive = (drive: string) => call('cancel_drive', { drive });
export const finishDrive = async (drive: string, photo: string) => call('finish_drive', { drive, photo: await upload(photo) });
export const flagPhoto = (photo: string) => call('flag_photo', { photo });

// Signing in ------------------------------------------------------------------------------------------------

const SIGN_IN_PROBLEMS: Record<string, string> = {
  email_address_invalid: 'That doesn’t look like an email address.',
  validation_failed: 'That doesn’t look like an email address.',
  email_address_not_authorized: 'Only our own team can sign in for now.',
  over_email_send_rate_limit: 'Too many sign-in emails. Wait a few minutes and try again.',
  otp_expired: 'That code is wrong or too old. Check it, or ask for a new one.',
};

function checkSignIn({ error }: { error: unknown }) {
  if (!error) return;
  const message = isAuthApiError(error) && SIGN_IN_PROBLEMS[error.code ?? ''];
  throw message ? new PlainError(message) : error;
}

/** Says so if the app was opened from a sign-in link that no longer works. */
export async function checkLink() {
  const { error } = await supabase.auth.initialize();
  if (error) throw new PlainError('That sign-in link is too old or was already used. Ask for a new one.');
}

/** Emails a link, and a code too once the project has its own email service. New people get an account. */
export const emailSignIn = async (email: string) =>
  checkSignIn(await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + window.location.pathname } }));
export const enterCode = async (email: string, token: string) => checkSignIn(await supabase.auth.verifyOtp({ email, token, type: 'email' }));
export const signOut = async () => checkSignIn(await supabase.auth.signOut({ scope: 'local' }));

export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);
  return signedIn;
}
