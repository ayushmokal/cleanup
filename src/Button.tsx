import { Pressable, StyleSheet, Text } from 'react-native';

import { color } from './theme';

type Props = { label: string; onPress: () => void; quiet?: boolean; danger?: boolean; disabled?: boolean };

/** Solid blue for the one main action in a sheet, quiet for anything beside it, danger to confirm something that can't be undone. */
export function Button({ label, onPress, quiet, danger, disabled }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, quiet && styles.quiet, danger && styles.danger, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Text style={[styles.label, quiet && styles.quietLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 52, paddingHorizontal: 20, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: color.blue },
  quiet: { backgroundColor: color.haze },
  danger: { backgroundColor: color.danger },
  disabled: { opacity: 0.6 },
  pressed: { transform: [{ scale: 0.97 }] },
  label: { fontFamily: 'GabaritoBold', fontSize: 18, color: color.white },
  quietLabel: { color: color.blue },
});
