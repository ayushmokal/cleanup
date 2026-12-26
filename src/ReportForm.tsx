import { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './Button';
import { Problem, Sheet, text } from './Sheet';
import { color } from './theme';
import { useAction } from './useAction';

export type Locating = 'looking' | 'found' | 'rough' | 'not found';

type Props = { photo: string; locating: Locating; ready: boolean; onCancel: () => void; onSubmit: (note: string) => Promise<void> };

const HINT: Record<Locating, string> = {
  looking: 'Finding where you are…',
  found: 'Drag it, or tap the map to move it.',
  rough: 'This is only roughly where you are. Tap the map where the trash is.',
  'not found': 'We couldn’t find you. Tap the map where the trash is.',
};

export function ReportForm({ photo, locating, ready, onCancel, onSubmit }: Props) {
  const [note, setNote] = useState('');
  const { busy, problem, run } = useAction();
  return (
    <Sheet label="Report trash" title="Put the pin on the trash" closeLabel="Cancel" onClose={onCancel}>
      <Text aria-live="polite" style={text.body}>
        {HINT[locating]}
      </Text>
      <View style={styles.row}>
        <Image source={{ uri: photo }} style={styles.photo} accessibilityLabel="Your photo" />
        <TextInput
          value={note}
          onChangeText={setNote}
          maxLength={200}
          multiline
          placeholder="What’s there? (optional)"
          placeholderTextColor={color.inkSoft}
          aria-label="What’s there? Optional"
          style={styles.note}
        />
      </View>
      <Problem>{problem}</Problem>
      <Button label={busy ? 'Sending…' : 'Report this spot'} onPress={() => run(() => onSubmit(note.trim()))} disabled={!ready || busy} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  photo: { width: 88, height: 88, borderRadius: 18, backgroundColor: color.haze },
  note: { flex: 1, height: 88, borderRadius: 18, padding: 14, backgroundColor: color.haze, fontFamily: 'Gabarito', fontSize: 16, lineHeight: 22, color: color.ink },
});
