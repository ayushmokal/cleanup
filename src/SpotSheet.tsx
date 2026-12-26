import { useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { takePhoto } from './capture';
import { DAY, photoDeadline, stageOf, type Drive, type Level, type Spot } from './heat';
import { Sheet, text } from './Sheet';
import { color, LEVELS } from './theme';

type Actions = {
  onStart: () => void;
  onJoin: (drive: Drive) => void;
  onLeave: (drive: Drive) => void;
  onFinish: (drive: Drive, afterPhoto: string) => void;
  onCancel: (drive: Drive) => void;
};

type Props = Actions & { spot: Spot; now: number; onClose: () => void };

export function SpotSheet({ spot, now, onClose, ...actions }: Props) {
  const { level, people, reports, drive, cleaned, ended } = spot;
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
          <Button label="Start a drive" onPress={actions.onStart} />
        </>
      )}
      {level === 'clean' && cleaned && (
        <View style={styles.entry}>
          {cleaned.afterPhoto && <Image source={{ uri: cleaned.afterPhoto }} style={styles.photo} accessibilityLabel="The spot after the cleanup" />}
          <Text style={text.body}>
            Cleaned {ago(cleaned.finishedAt)}. {count(cleaned.going)} joined the drive.
          </Text>
        </View>
      )}
      {reports.slice(0, 5).map((report) => (
        <View key={report.id} style={styles.entry}>
          {report.photo && <Image source={{ uri: report.photo }} style={styles.photo} accessibilityLabel="Photo of the reported trash" />}
          {report.note && <Text style={text.strong}>{report.note}</Text>}
          <Text style={text.body}>Reported {ago(report.createdAt)}</Text>
        </View>
      ))}
    </Sheet>
  );
}

/** Scrolls the sheet if something new opened below its edge. Browser only; does nothing in the phone apps. */
const reveal = (view: unknown) => (view as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });

function DrivePanel({ drive, now, onJoin, onLeave, onFinish, onCancel }: Actions & { drive: Drive; now: number }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [askedAt, setAskedAt] = useState<number | null>(null);
  const { mine, joined, chatLink } = drive;
  const others = drive.going - 1;
  const planned = stageOf(drive, now) === 'planned';

  const finish = async () => {
    setProblem(null);
    try {
      const photo = await takePhoto();
      if (photo) onFinish(drive, photo);
    } catch {
      setProblem('That photo didn’t open. Try another one.');
    }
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
          <Button label="Add after-photo" onPress={finish} />
        </>
      )}
      {planned && mine && <Text style={text.body}>You started this drive. When it’s done, come back and add an after-photo.</Text>}
      {planned && joined && !mine && <Text style={text.body}>You’re going.</Text>}
      {planned && !joined && <Button label="Join this drive" onPress={() => onJoin(drive)} />}

      {joined && chatLink && <Button label="Open WhatsApp group" onPress={() => Linking.openURL(chatLink)} quiet={!planned || askedAt !== null} />}
      {planned && joined && !mine && <Button label="Leave this drive" onPress={() => onLeave(drive)} quiet />}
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
          <Button label="Yes, cancel the drive" onPress={() => Date.now() - askedAt > 500 && onCancel(drive)} danger />
          <Button label="Keep the drive" onPress={() => setAskedAt(null)} quiet />
        </View>
      )}
      {problem && (
        <Text role="alert" style={[text.body, styles.problem]}>
          {problem}
        </Text>
      )}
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
  photo: { width: '100%', aspectRatio: 16 / 9, borderRadius: 18, marginBottom: 6, backgroundColor: color.haze },
  problem: { color: color.danger },
});
