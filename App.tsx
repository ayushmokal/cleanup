import { Gabarito_500Medium } from '@expo-google-fonts/gabarito/500Medium';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { spotsFrom, type Level, type Spot } from './src/heat';
import { sampleDrives, sampleReports } from './src/sample';
import { color, LEVELS } from './src/theme';
import { TrashMap } from './src/TrashMap';

export default function App() {
  // Text shows in the system font until these arrive, so nothing waits on them.
  useFonts({ Gabarito: Gabarito_500Medium, GabaritoBold: Gabarito_700Bold });
  const wide = useWindowDimensions().width >= 768;
  const [selected, setSelected] = useState<string | null>(null);

  const spots = useMemo(() => spotsFrom(sampleReports, sampleDrives), []);
  const dirty = spots.filter((spot) => spot.level !== 'clean');
  const open = spots.find((spot) => spot.cell === selected);

  const showNext = () => {
    const next = dirty[(dirty.findIndex((spot) => spot.cell === selected) + 1) % dirty.length];
    if (next) setSelected(next.cell);
  };

  return (
    <View style={styles.screen}>
      <TrashMap spots={spots} selected={selected} onSelect={setSelected} />

      <View style={styles.top}>
        <Pressable
          onPress={showNext}
          accessibilityRole="button"
          accessibilityHint="Shows the next spot, hottest first"
          style={({ pressed }) => [styles.pill, styles.floating, pressed && styles.pressed]}
        >
          <Text style={styles.pillText}>
            {dirty.length} {dirty.length === 1 ? 'spot needs' : 'spots need'} cleaning
          </Text>
        </Pressable>
        <Text style={styles.sample}>Sample data, not real reports</Text>
      </View>

      <View style={[styles.legend, styles.floating, wide && styles.legendWide]}>
        {(['reported', 'warm', 'hot', 'clean'] as Level[]).map((level) => (
          <LevelTag key={level} level={level} />
        ))}
      </View>

      {open && <SpotSheet spot={open} wide={wide} onClose={() => setSelected(null)} />}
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

function SpotSheet({ spot, wide, onClose }: { spot: Spot; wide: boolean; onClose: () => void }) {
  const { level, people, reports, drive, cleanedAt } = spot;
  return (
    <View style={[styles.sheet, styles.floating, wide && styles.sheetWide]} role="region" aria-label="Spot details">
      <View style={styles.sheetHead}>
        <View style={styles.sheetTitle}>
          <LevelTag level={level} />
          <Text role="heading" aria-level={2} style={styles.title}>
            {level === 'clean' ? 'This spot is clean' : `Reported by ${people} ${people === 1 ? 'person' : 'people'}`}
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.sheetBody}>
        {drive ? (
          <View style={styles.drive}>
            <Text style={styles.strong}>Cleanup drive, {when(drive.startsAt)}</Text>
            <Text style={styles.body}>
              {drive.meetingPoint}. {drive.going} going.
            </Text>
          </View>
        ) : (
          level !== 'clean' && <Text style={styles.body}>No cleanup drive here yet.</Text>
        )}
        {level === 'clean' && cleanedAt && <Text style={styles.body}>Cleaned {ago(cleanedAt)}.</Text>}
        {reports.slice(0, 5).map((report) => (
          <View key={report.id} style={styles.report}>
            <Text style={styles.strong}>{report.note ?? 'No note'}</Text>
            <Text style={styles.body}>{ago(report.createdAt)}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const ago = (iso: string) =>
  new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round((Date.parse(iso) - Date.now()) / 86_400_000), 'day');

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#D9DEF4' },
  floating: { backgroundColor: color.white, boxShadow: '0 0 0 1px rgba(27,29,77,0.08), 0 2px 6px rgba(27,29,77,0.22)' },
  pressed: { transform: [{ scale: 0.97 }] },

  top: { position: 'absolute', top: 16, left: 16, right: 16, alignItems: 'center', gap: 8, pointerEvents: 'box-none' },
  pill: { minHeight: 52, paddingHorizontal: 24, borderRadius: 26, justifyContent: 'center' },
  pillText: { fontFamily: 'GabaritoBold', fontSize: 18, color: color.blue },
  sample: { fontFamily: 'Gabarito', fontSize: 15, color: color.white, backgroundColor: color.ink, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, overflow: 'hidden', pointerEvents: 'none' },

  // Sits above the map credits, which wrap to two lines on the narrowest phones.
  legend: { position: 'absolute', bottom: 56, alignSelf: 'center', maxWidth: '94%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 2, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, pointerEvents: 'none' },
  legendWide: { bottom: 24 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  tagText: { fontFamily: 'Gabarito', fontSize: 15, color: color.ink },

  sheet: { position: 'absolute', left: 8, right: 8, bottom: 8, maxHeight: '46%', borderRadius: 28 },
  sheetWide: { left: 24, right: 'auto', bottom: 24, width: 400, maxHeight: '70%' },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 20, paddingBottom: 12 },
  sheetTitle: { flex: 1, gap: 6 },
  title: { fontFamily: 'GabaritoBold', fontSize: 24, lineHeight: 28, color: color.ink },
  close: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: color.haze },
  closeText: { fontFamily: 'GabaritoBold', fontSize: 16, color: color.blue },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 20, gap: 14 },
  drive: { backgroundColor: color.haze, borderRadius: 18, padding: 16, gap: 2 },
  report: { gap: 2 },
  strong: { fontFamily: 'GabaritoBold', fontSize: 17, lineHeight: 23, color: color.ink },
  body: { fontFamily: 'Gabarito', fontSize: 16, lineHeight: 22, color: color.inkSoft },
});
