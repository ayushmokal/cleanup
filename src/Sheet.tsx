import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { color } from './theme';

type Props = {
  label: string;
  title: string;
  above?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  /** For forms that don't need the map in view. */
  tall?: boolean;
  children: ReactNode;
};

/** Bottom sheet on a phone, a card in the corner on wider screens. */
export function Sheet({ label, title, above, closeLabel, onClose, tall, children }: Props) {
  const wide = useWindowDimensions().width >= 768;
  return (
    <View style={[styles.sheet, floating, wide && styles.wide, tall && styles.tall]} role="region" aria-label={label}>
      <View style={styles.head}>
        <View style={styles.titleBlock}>
          {above}
          <Text role="heading" aria-level={2} style={styles.title}>
            {title}
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" style={({ pressed }) => [styles.close, pressed && pressedStyle]}>
          <Text style={styles.closeText}>{closeLabel}</Text>
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        {children}
      </ScrollView>
    </View>
  );
}

export function Problem({ children }: { children: string | null }) {
  return children && (
    <Text role="alert" style={[text.body, styles.problem]}>
      {children}
    </Text>
  );
}

export const floating = {
  backgroundColor: color.white,
  boxShadow: '0 0 0 1px rgba(27,29,77,0.08), 0 2px 6px rgba(27,29,77,0.22)',
};

export const pressedStyle = { transform: [{ scale: 0.97 }] };

export const text = StyleSheet.create({
  strong: { fontFamily: 'GabaritoBold', fontSize: 17, lineHeight: 23, color: color.ink },
  body: { fontFamily: 'Gabarito', fontSize: 16, lineHeight: 22, color: color.inkSoft },
});

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 8, right: 8, bottom: 8, maxHeight: '55%', borderRadius: 28 },
  wide: { left: 24, right: 'auto', bottom: 24, width: 400, maxHeight: '70%' },
  tall: { maxHeight: '88%' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 20, paddingBottom: 12 },
  titleBlock: { flex: 1, gap: 6 },
  title: { fontFamily: 'GabaritoBold', fontSize: 24, lineHeight: 28, color: color.ink },
  close: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: color.haze },
  closeText: { fontFamily: 'GabaritoBold', fontSize: 16, color: color.blue },
  body: { paddingHorizontal: 20, paddingBottom: 20, gap: 14 },
  problem: { color: color.danger },
});
