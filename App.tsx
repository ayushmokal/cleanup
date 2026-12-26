import { Gabarito_500Medium } from '@expo-google-fonts/gabarito/500Medium';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { findMe, takePhoto } from './src/capture';
import { DriveForm, type NewDrive } from './src/DriveForm';
import { spotsFrom, type Level } from './src/heat';
import { ReportForm, type Locating } from './src/ReportForm';
import { checkLink, loadMap, sendReport, signOut, startDrive, useSignedIn, type MapData } from './src/server';
import { floating, pressedStyle } from './src/Sheet';
import { SignIn } from './src/SignIn';
import { LevelTag, SpotSheet } from './src/SpotSheet';
import { color } from './src/theme';
import { TrashMap, type LngLat } from './src/TrashMap';
import { PlainError, useAction } from './src/useAction';

const ignore = () => {};

export default function App() {
  // Text shows in the system font until these arrive, so nothing waits on them.
  useFonts({ Gabarito: Gabarito_500Medium, GabaritoBold: Gabarito_700Bold });
  const wide = useWindowDimensions().width >= 768;

  const [data, setData] = useState<MapData>({ heat: [], drives: [] });
  // Drives change stage as time passes, so a page left open has to notice.
  const [now, setNow] = useState(Date.now);
  const [selected, setSelected] = useState<string | null>(null);
  const [startingDrive, setStartingDrive] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pin, setPin] = useState<{ at: LngLat; byHand: boolean } | null>(null);
  const [locating, setLocating] = useState<Locating>('looking');
  const attempt = useRef(0);
  const { problem, run, fail } = useAction();

  const signedIn = useSignedIn();
  const [signingIn, setSigningIn] = useState(false);
  const askToSignIn = signingIn && !signedIn;
  const asMember = (act: () => void) => (signedIn ? act() : setSigningIn(true));

  /** Never throws. If it did, something already saved would look like it had failed, and be sent twice. */
  const reload = () =>
    run(async () => {
      const latest = await loadMap().catch(() => {
        throw new PlainError('The map didn’t update. Check your connection.');
      });
      setData(latest);
      setNow(Date.now());
    });
  // Again when they sign in or out, because that changes which drives are theirs.
  useEffect(() => {
    reload();
    const timer = setInterval(() => document.hidden || reload(), 60_000);
    return () => clearInterval(timer);
  }, [signedIn]);

  useEffect(() => void run(checkLink), []);

  const spots = useMemo(() => spotsFrom(data.heat, data.drives, now), [data, now]);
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
    // Nothing may be awaited before this, or phone browsers block the camera.
    const taken = await takePhoto().catch(fail);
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

  const submit = async (note: string) => {
    if (!photo || !pin || !pinIsReal) return;
    const mine = attempt.current;
    const cell = await sendReport(pin.at, photo, note);
    await reload();
    if (mine !== attempt.current) return;
    endReport();
    setSelected(cell);
  };

  const submitDrive = async (drive: NewDrive) => {
    if (!selected) return;
    await startDrive(selected, drive);
    await reload();
    setStartingDrive(false);
  };

  const filling = !!photo || startingDrive || askToSignIn;

  return (
    <View style={styles.screen}>
      <TrashMap spots={spots} selected={photo ? null : selected} onSelect={startingDrive || askToSignIn ? ignore : setSelected} placing={!!photo} pin={pin?.at ?? null} onPin={onPin} />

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
        {signedIn && !filling && (
          <Pressable onPress={() => run(signOut)} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.chip, pressed && pressedStyle]}>
            <Text style={styles.chipText}>Sign out</Text>
          </Pressable>
        )}
      </View>

      {!filling && (
        <View style={[styles.bottom, wide && styles.bottomWide]}>
          {problem && (
            <Text role="alert" style={[styles.problem, floating]}>
              {problem}
            </Text>
          )}
          <Pressable onPress={() => asMember(startReport)} accessibilityRole="button" style={({ pressed }) => [styles.report, pressed && pressedStyle]}>
            <Text style={styles.reportText}>Report trash</Text>
          </Pressable>
          <View style={[styles.legend, floating]}>
            {(['reported', 'warm', 'hot', 'clean'] as Level[]).map((level) => (
              <LevelTag key={level} level={level} />
            ))}
          </View>
        </View>
      )}

      {askToSignIn ? (
        <SignIn onClose={() => setSigningIn(false)} />
      ) : photo ? (
        <ReportForm photo={photo} locating={locating} ready={pinIsReal} onCancel={endReport} onSubmit={submit} />
      ) : open && startingDrive ? (
        <DriveForm onCancel={() => setStartingDrive(false)} onSubmit={submitDrive} />
      ) : (
        open && (
          <SpotSheet
            key={open.cell}
            spot={open}
            now={now}
            asMember={asMember}
            onChanged={reload}
            onStart={() => setStartingDrive(true)}
            onClose={() => setSelected(null)}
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
  chip: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 16, backgroundColor: color.ink },
  chipText: { fontFamily: 'Gabarito', fontSize: 15, color: color.white },

  // Sits above the map credits, which wrap to two lines on the narrowest phones.
  bottom: { position: 'absolute', left: 8, right: 8, bottom: 56, alignItems: 'center', gap: 12, pointerEvents: 'box-none' },
  bottomWide: { bottom: 24 },
  problem: { fontFamily: 'Gabarito', fontSize: 16, color: color.ink, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  report: { minHeight: 60, paddingHorizontal: 32, borderRadius: 30, justifyContent: 'center', backgroundColor: color.blue, boxShadow: '0 2px 6px rgba(27,29,77,0.35)' },
  reportText: { fontFamily: 'GabaritoBold', fontSize: 20, color: color.white },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 2, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, pointerEvents: 'none' },
});
