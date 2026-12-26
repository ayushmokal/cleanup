import { Gabarito_500Medium } from '@expo-google-fonts/gabarito/500Medium';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { findMe, takePhoto } from './src/capture';
import { cellAt, spotsFrom, type Level, type Report, type Spot } from './src/heat';
import { ReportForm, type Locating } from './src/ReportForm';
import { sampleDrives, sampleReports } from './src/sample';
import { floating, pressedStyle, Sheet, text } from './src/Sheet';
import { color, LEVELS } from './src/theme';
import { TrashMap, type LngLat } from './src/TrashMap';

export default function App() {
  // Text shows in the system font until these arrive, so nothing waits on them.
  useFonts({ Gabarito: Gabarito_500Medium, GabaritoBold: Gabarito_700Bold });
  const wide = useWindowDimensions().width >= 768;

  // ponytail: reports live in memory until the database lands, so a reload clears them
  const [reports, setReports] = useState<Report[]>(sampleReports);
  const [selected, setSelected] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pin, setPin] = useState<{ at: LngLat; byHand: boolean } | null>(null);
  const [locating, setLocating] = useState<Locating>('looking');
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef(0);

  const spots = useMemo(() => spotsFrom(reports, sampleDrives), [reports]);
  const dirty = spots.filter((spot) => spot.level !== 'clean');
  const open = spots.find((spot) => spot.cell === selected);

  const showNext = () => {
    const next = dirty[(dirty.findIndex((spot) => spot.cell === selected) + 1) % dirty.length];
    if (next) setSelected(next.cell);
  };

  const onPin = useCallback((at: LngLat, byHand: boolean) => setPin({ at, byHand }), []);
  // Until then the pin is only a starting point, and reporting it would heat up the wrong place.
  const pinIsReal = locating === 'found' || !!pin?.byHand;

  const startReport = async () => {
    setProblem(null);
    let taken: string | null;
    try {
      taken = await takePhoto();
    } catch {
      setProblem('That photo didn’t open. Try another one.');
      return;
    }
    if (!taken) return;
    const mine = ++attempt.current;
    setSelected(null);
    setLocating('looking');
    setPhoto(taken);

    const here = await findMe();
    if (mine !== attempt.current) return;
    setLocating(!here ? 'not found' : here.rough ? 'rough' : 'found');
    // Don't pull the pin away if they already placed it.
    if (here) setPin((current) => (current?.byHand ? current : { at: here.at, byHand: false }));
  };

  const endReport = () => {
    attempt.current++;
    setPhoto(null);
    setPin(null);
  };

  const submit = (note: string) => {
    if (!photo || !pin || !pinIsReal) return;
    const [lng, lat] = pin.at;
    const report: Report = { id: `mine-${Date.now()}`, lat, lng, reporterId: 'me', createdAt: new Date().toISOString(), photo, note: note || undefined };
    setReports((all) => [report, ...all]);
    endReport();
    setSelected(cellAt(lat, lng));
  };

  return (
    <View style={styles.screen}>
      <TrashMap spots={spots} selected={photo ? null : selected} onSelect={setSelected} placing={!!photo} pin={pin?.at ?? null} onPin={onPin} />

      <View style={styles.top}>
        {!photo && (
          <Pressable
            onPress={showNext}
            accessibilityRole="button"
            accessibilityHint="Shows the next spot, hottest first"
            style={({ pressed }) => [styles.pill, floating, pressed && pressedStyle]}
          >
            <Text style={styles.pillText}>
              {dirty.length} {dirty.length === 1 ? 'spot needs' : 'spots need'} cleaning
            </Text>
          </Pressable>
        )}
        <Text style={styles.sample}>Sample data. Reports aren’t saved</Text>
      </View>

      {!photo && (
        <View style={[styles.bottom, wide && styles.bottomWide]}>
          {problem && (
            <Text role="alert" style={[styles.problem, floating]}>
              {problem}
            </Text>
          )}
          <Pressable onPress={startReport} accessibilityRole="button" style={({ pressed }) => [styles.report, pressed && pressedStyle]}>
            <Text style={styles.reportText}>Report trash</Text>
          </Pressable>
          <View style={[styles.legend, floating]}>
            {(['reported', 'warm', 'hot', 'clean'] as Level[]).map((level) => (
              <LevelTag key={level} level={level} />
            ))}
          </View>
        </View>
      )}

      {photo ? (
        <ReportForm photo={photo} locating={locating} ready={pinIsReal} onCancel={endReport} onSubmit={submit} />
      ) : (
        open && <SpotSheet spot={open} onClose={() => setSelected(null)} />
      )}
    </View>
  );
}

function LevelTag({ level }: { level: Level }) {
  const { label, fill, edge } = LEVELS[level];
  return (
    <View style={styles.tag}>
      <View style={[styles.dot, { backgroundColor: fill, borderColor: edge }]} />
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

function SpotSheet({ spot, onClose }: { spot: Spot; onClose: () => void }) {
  const { level, people, reports, drive, cleanedAt } = spot;
  const title = level === 'clean' ? 'This spot is clean' : `Reported by ${people} ${people === 1 ? 'person' : 'people'}`;
  return (
    <Sheet label="Spot details" title={title} above={<LevelTag level={level} />} closeLabel="Close" onClose={onClose}>
      {drive ? (
        <View style={styles.drive}>
          <Text style={text.strong}>Cleanup drive, {when(drive.startsAt)}</Text>
          <Text style={text.body}>
            {drive.meetingPoint}. {drive.going} going.
          </Text>
        </View>
      ) : (
        level !== 'clean' && <Text style={text.body}>No cleanup drive here yet.</Text>
      )}
      {level === 'clean' && cleanedAt && <Text style={text.body}>Cleaned {ago(cleanedAt)}.</Text>}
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

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const ago = (iso: string) =>
  new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round((Date.parse(iso) - Date.now()) / 86_400_000), 'day');

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#D9DEF4' },

  top: { position: 'absolute', top: 16, left: 16, right: 16, alignItems: 'center', gap: 8, pointerEvents: 'box-none' },
  pill: { minHeight: 52, paddingHorizontal: 24, borderRadius: 26, justifyContent: 'center' },
  pillText: { fontFamily: 'GabaritoBold', fontSize: 18, color: color.blue },
  sample: { fontFamily: 'Gabarito', fontSize: 15, color: color.white, backgroundColor: color.ink, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, overflow: 'hidden', pointerEvents: 'none' },

  // Sits above the map credits, which wrap to two lines on the narrowest phones.
  bottom: { position: 'absolute', left: 8, right: 8, bottom: 56, alignItems: 'center', gap: 12, pointerEvents: 'box-none' },
  bottomWide: { bottom: 24 },
  problem: { fontFamily: 'Gabarito', fontSize: 16, color: color.ink, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  report: { minHeight: 60, paddingHorizontal: 32, borderRadius: 30, justifyContent: 'center', backgroundColor: color.blue, boxShadow: '0 2px 6px rgba(27,29,77,0.35)' },
  reportText: { fontFamily: 'GabaritoBold', fontSize: 20, color: color.white },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 2, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, pointerEvents: 'none' },

  tag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  tagText: { fontFamily: 'Gabarito', fontSize: 15, color: color.ink },

  drive: { backgroundColor: color.haze, borderRadius: 18, padding: 16, gap: 2 },
  entry: { gap: 2 },
  photo: { width: '100%', aspectRatio: 16 / 9, borderRadius: 18, marginBottom: 6, backgroundColor: color.haze },
});
