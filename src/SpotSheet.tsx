import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { takePhoto } from './capture';
import { DAY, photoDeadline, stageOf, type Drive, type Level, type Report, type Spot } from './heat';
import { cancelDrive, finishDrive, flagPhoto, joinDrive, leaveDrive, loadReports, photoUrl } from './server';
import { Problem, Sheet, text } from './Sheet';
import { color, LEVELS } from './theme';
import { useAction } from './useAction';

type Actions = {
  /** Goes ahead if the person is signed in, and asks them to sign in if not. */
  asMember: (act: () => void) => void;
  /** Loads the map again. Never throws. */
  onChanged: () => Promise<void>;
};

type Props = Actions & { spot: Spot; now: number; onStart: () => void; onClose: () => void };

export function SpotSheet({ spot, now, onStart, onClose, ...actions }: Props) {
  const { cell, level, people, drive, cleaned, ended } = spot;
  const [reports, setReports] = useState<Report[]>([]);
  const { problem, run } = useAction();
  useEffect(() => {
    let open = true;
    run(async () => {
      const loaded = await loadReports(cell);
      if (open) setReports(loaded);
    });
    return () => {
      open = false;
    };
    // The number of people changes when there is something new to show.
  }, [cell, people]);

  const title = level === 'clean' ? 'This spot is clean' : `Reported by ${count(people)}`;
  return (
    <Sheet label="Spot details" title={title} above={<LevelTag level={level} />} closeLabel="Close" onClose={onClose}>
      {drive && <DrivePanel key={drive.id} drive={drive} now={now} {...actions} />}
      {!drive && level !== 'clean' && (
        <>
          <Text style={text.body}>
            {ended
              ? `The drive on ${when(ended.startsAt)} ${ended.cancelledAt ? 'was cancelled' : 'closed without an after-photo'}.`
              : 'No cleanup drive here yet.'}
          </Text>
          <Button label="Start a drive" onPress={() => actions.asMember(onStart)} />
        </>
      )}
      {level === 'clean' && cleaned && (
        <View style={styles.entry}>
          {cleaned.afterPhoto && <Photo name={cleaned.afterPhoto} label="The spot after the cleanup" asMember={actions.asMember} />}
          <Text style={text.body}>
            Cleaned {ago(cleaned.finishedAt)}. {count(cleaned.going)} joined the drive.
          </Text>
        </View>
      )}
      <Problem>{problem}</Problem>
      {reports.map((report) => (
        <View key={report.id} style={styles.entry}>
          <Photo name={report.photo} label="Photo of the reported trash" asMember={actions.asMember} />
          {report.note && <Text style={text.strong}>{report.note}</Text>}
          <Text style={text.body}>Reported {ago(report.createdAt)}</Text>
        </View>
      ))}
    </Sheet>
  );
}

function Photo({ name, label, asMember }: { name: string; label: string; asMember: Actions['asMember'] }) {
  const [flagged, setFlagged] = useState(false);
  const { busy, problem, run } = useAction();
  const flag = () =>
    run(async () => {
      await flagPhoto(name);
      setFlagged(true);
    });
  return (
    <View>
      <Image source={{ uri: photoUrl(name) }} style={styles.photo} accessibilityLabel={label} />
      {flagged ? (
        <Text role="status" style={[text.body, styles.flag]}>
          Thanks. We’ll check this photo.
        </Text>
      ) : (
        <Pressable onPress={() => asMember(flag)} disabled={busy} accessibilityRole="button" hitSlop={8} style={styles.flag}>
          <Text style={styles.flagText}>Flag this photo</Text>
        </Pressable>
      )}
      <Problem>{problem}</Problem>
    </View>
  );
}

/** Scrolls the sheet if something new opened below its edge. Browser only; does nothing in the phone apps. */
const reveal = (view: unknown) => (view as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });

function DrivePanel({ drive, now, asMember, onChanged }: Actions & { drive: Drive; now: number }) {
  const { busy, problem, run, fail } = useAction();
  const [askedAt, setAskedAt] = useState<number | null>(null);
  const { id, mine, joined, chatLink } = drive;
  const others = drive.going - 1;
  const planned = stageOf(drive, now) === 'planned';

  // Loads the map again even after a refusal, because that usually means the drive has changed.
  const change = (act: () => Promise<unknown>) =>
    run(() =>
      act().then(onChanged, (error) => {
        onChanged();
        throw error;
      }),
    );
  const finish = async () => {
    const photo = await takePhoto().catch(fail);
    if (photo) change(() => finishDrive(id, photo));
  };

  return (
    <View style={styles.drive}>
      <View>
        <Text style={text.strong}>Cleanup drive, {when(drive.startsAt)}</Text>
        <Text style={text.body}>
          {drive.meetingPoint}. {drive.going} going.
        </Text>
      </View>

      {!planned && !mine && <Text style={text.body}>Waiting for the after-photo.</Text>}
      {!planned && mine && (
        <>
          <Text style={text.body}>Is it clean? Add an after-photo by {when(photoDeadline(drive))}, or the drive closes and the spot stays on the map.</Text>
          <Button label={busy ? 'Sending…' : 'Add after-photo'} onPress={finish} disabled={busy} />
        </>
      )}
      {planned && mine && <Text style={text.body}>You started this drive. When it’s done, come back and add an after-photo.</Text>}
      {planned && joined && !mine && <Text style={text.body}>You’re going.</Text>}
      {planned && !joined && <Button label="Join this drive" onPress={() => asMember(() => change(() => joinDrive(id)))} disabled={busy} />}

      {joined && chatLink && <Button label="Open WhatsApp group" onPress={() => Linking.openURL(chatLink)} quiet={!planned || askedAt !== null} />}
      {planned && joined && !mine && <Button label="Leave this drive" onPress={() => change(() => leaveDrive(id))} disabled={busy} quiet />}
      {mine && askedAt === null && <Button label="Cancel this drive" onPress={() => setAskedAt(Date.now())} quiet />}
      {mine && askedAt !== null && (
        <View ref={reveal} style={styles.ask}>
          <Text role="alert" style={text.body}>
            Cancel this drive?{' '}
            {others === 0
              ? 'Nobody else has joined.'
              : `${others} other ${others === 1 ? 'person' : 'people'} joined, and the app can’t message them.${chatLink ? ' Tell the WhatsApp group too.' : ''}`}
          </Text>
          {/* This can land right under the finger, so the second half of a double tap doesn't count. */}
          <Button label="Yes, cancel the drive" onPress={() => Date.now() - askedAt > 500 && change(() => cancelDrive(id))} disabled={busy} danger />
          <Button label="Keep the drive" onPress={() => setAskedAt(null)} quiet />
        </View>
      )}
      <Problem>{problem}</Problem>
    </View>
  );
}

export function LevelTag({ level }: { level: Level }) {
  const { label, fill, edge } = LEVELS[level];
  return (
    <View style={styles.tag}>
      <View style={[styles.dot, { backgroundColor: fill, borderColor: edge }]} />
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

const count = (people: number) => `${people} ${people === 1 ? 'person' : 'people'}`;

const when = (time: string | number) =>
  new Date(time).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Counts calendar days, so last night is "yesterday" and not "today". */
const ago = (iso: string) => {
  const dayNumber = (time: number) => Math.floor((time - new Date(time).getTimezoneOffset() * 60_000) / DAY);
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(dayNumber(Date.parse(iso)) - dayNumber(Date.now()), 'day');
};

const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  tagText: { fontFamily: 'Gabarito', fontSize: 15, color: color.ink },

  // Buttons sit on this, so quiet ones need a lighter panel than the usual haze.
  drive: { backgroundColor: color.white, borderWidth: 1.5, borderColor: color.haze, borderRadius: 24, padding: 14, gap: 12 },
  ask: { gap: 12 },
  entry: { gap: 2 },
  photo: { width: '100%', aspectRatio: 16 / 9, borderRadius: 18, backgroundColor: color.haze },
  flag: { alignSelf: 'flex-end', paddingVertical: 6 },
  flagText: { fontFamily: 'Gabarito', fontSize: 15, color: color.inkSoft, textDecorationLine: 'underline' },
});
