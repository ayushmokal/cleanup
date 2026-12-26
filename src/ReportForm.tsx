import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { pressedStyle, Sheet, text } from './Sheet';
import { color } from './theme';

export type Locating = 'looking' | 'found' | 'rough' | 'not found';

type Props = { photo: string; locating: Locating; ready: boolean; onCancel: () => void; onSubmit: (note: string) => void };

const HINT: Record<Locating, string> = {
  looking: 'Finding where you are…',
  found: 'Drag it, or tap the map to move it.',
  rough: 'This is only roughly where you are. Tap the map where the trash is.',
  'not found': 'We couldn’t find you. Tap the map where the trash is.',
};

export function ReportForm({ photo, locating, ready, onCancel, onSubmit }: Props) {
  const [note, setNote] = useState('');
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
      <Pressable
        onPress={() => onSubmit(note.trim())}
        disabled={!ready}
        accessibilityRole="button"
        style={({ pressed }) => [styles.submit, !ready && styles.disabled, pressed && pressedStyle]}
      >
        <Text style={styles.submitText}>Report this spot</Text>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  photo: { width: 88, height: 88, borderRadius: 18, backgroundColor: color.haze },
  note: { flex: 1, height: 88, borderRadius: 18, padding: 14, backgroundColor: color.haze, fontFamily: 'Gabarito', fontSize: 16, lineHeight: 22, color: color.ink },
  submit: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: color.blue },
  submitText: { fontFamily: 'GabaritoBold', fontSize: 18, color: color.white },
  disabled: { opacity: 0.6 },
});
