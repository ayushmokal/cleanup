import { Gabarito_500Medium } from '@expo-google-fonts/gabarito/500Medium';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { findMe, takePhoto } from './src/capture';
import { DriveForm, type NewDrive } from './src/DriveForm';
import { cellAt, spotsFrom, stageOf, type Drive, type Level, type Report } from './src/heat';
import { ReportForm, type Locating } from './src/ReportForm';
import { sampleDrives, sampleReports } from './src/sample';
import { floating, pressedStyle } from './src/Sheet';
import { LevelTag, SpotSheet } from './src/SpotSheet';
import { color } from './src/theme';
import { TrashMap, type LngLat } from './src/TrashMap';

const ignore = () => {};

export default function App() {
  // Text shows in the system font until these arrive, so nothing waits on them.
  useFonts({ Gabarito: Gabarito_500Medium, GabaritoBold: Gabarito_700Bold });
  const wide = useWindowDimensions().width >= 768;

  // ponytail: everything lives in memory until the database lands, so a reload clears it
  const [reports, setReports] = useState<Report[]>(sampleReports);
  const [drives, setDrives] = useState<Drive[]>(sampleDrives);
  const [startingDrive, setStartingDrive] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pin, setPin] = useState<{ at: LngLat; byHand: boolean } | null>(null);
  const [locating, setLocating] = useState<Locating>('looking');
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef(0);

  // Drives change stage as time passes, so a page left open has to notice.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const spots = useMemo(() => spotsFrom(reports, drives, now), [reports, drives, now]);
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

  const changeDrive = (id: string, change: (drive: Drive) => Partial<Drive>) =>
    setDrives((all) => all.map((drive) => (drive.id === id ? { ...drive, ...change(drive) } : drive)));

  const startDrive = (drive: NewDrive) => {
    if (!selected) return;
    setDrives((all) => [...all, { ...drive, id: `mine-${Date.now()}`, cell: selected, going: 1, mine: true, joined: true }]);
    setStartingDrive(false);
  };

  const finishDrive = (drive: Drive, afterPhoto: string) => {
    // The 3 days can run out while the camera is open.
    const time = Date.now();
    setNow(time);
    if (stageOf(drive, time) === 'needs photo') changeDrive(drive.id, () => ({ afterPhoto, finishedAt: new Date(time).toISOString() }));
  };

  const cancelDrive = (drive: Drive) => {
    const time = Date.now();
    setNow(time);
    if (stageOf(drive, time) !== 'closed') changeDrive(drive.id, () => ({ cancelledAt: new Date(time).toISOString() }));
  };

  const filling = !!photo || startingDrive;

  return (
    <View style={styles.screen}>
      <TrashMap spots={spots} selected={photo ? null : selected} onSelect={startingDrive ? ignore : setSelected} placing={!!photo} pin={pin?.at ?? null} onPin={onPin} />

      <View style={styles.top}>
        {!filling && (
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
        <Text style={styles.sample}>Sample data. Nothing is saved</Text>
      </View>

      {!filling && (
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
      ) : open && startingDrive ? (
        <DriveForm onCancel={() => setStartingDrive(false)} onSubmit={startDrive} />
      ) : (
        open && (
          <SpotSheet
            spot={open}
            now={now}
            onClose={() => setSelected(null)}
            onStart={() => setStartingDrive(true)}
            onJoin={({ id }) => changeDrive(id, ({ going }) => ({ joined: true, going: going + 1 }))}
            onLeave={({ id }) => changeDrive(id, ({ going }) => ({ joined: false, going: going - 1 }))}
            onFinish={finishDrive}
            onCancel={cancelDrive}
          />
        )
      )}
    </View>
  );
}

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
});
