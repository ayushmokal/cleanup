import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './Button';
import { emailSignIn, enterCode } from './server';
import { Problem, Sheet, text } from './Sheet';
import { color } from './theme';
import { useAction } from './useAction';

/** Closes itself when the app notices the person is signed in, whether by link or by code. */
export function SignIn({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const { busy, problem, run } = useAction();

  const send = () =>
    run(async () => {
      await emailSignIn(email.trim());
      setSentTo(email.trim());
    });

  if (!sentTo) {
    return (
      <Sheet label="Sign in" title="Sign in to take part" closeLabel="Cancel" onClose={onClose} tall>
        <Text style={text.body}>We’ll email you a way in. There’s no password, and other people never see your email address.</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          onSubmitEditing={send}
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoFocus
          placeholder="Your email address"
          placeholderTextColor={color.inkSoft}
          aria-label="Your email address"
          style={styles.input}
        />
        <Problem>{problem}</Problem>
        <Button label={busy ? 'Sending…' : 'Email me'} onPress={send} disabled={busy || !email.includes('@')} />
      </Sheet>
    );
  }

  const enter = () => run(() => enterCode(sentTo, code.trim()));
  return (
    <Sheet label="Sign in" title="Check your email" closeLabel="Cancel" onClose={onClose} tall>
      <Text style={text.body}>We sent it to {sentTo}. Open the link in this browser. If it has a code instead, type it here.</Text>
      <View style={styles.row}>
        <TextInput
          value={code}
          onChangeText={setCode}
          onSubmitEditing={enter}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          placeholder="Code"
          placeholderTextColor={color.inkSoft}
          aria-label="Code from the email"
          style={[styles.input, styles.code]}
        />
        <Button label="Sign in" onPress={enter} disabled={busy || code.trim().length < 6} />
      </View>
      <Problem>{problem}</Problem>
      <Button label="Use a different email address" onPress={() => setSentTo(null)} quiet />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 52, borderRadius: 16, paddingHorizontal: 14, backgroundColor: color.haze, fontFamily: 'Gabarito', fontSize: 16, color: color.ink },
  row: { flexDirection: 'row', gap: 12 },
  code: { flex: 1, minWidth: 0, fontSize: 20, letterSpacing: 2 },
});
