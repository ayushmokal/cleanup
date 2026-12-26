import { useState, type CSSProperties } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './Button';
import { chatLinkFrom, DAY, driveProblem } from './heat';
import { Sheet, text } from './Sheet';
import { color } from './theme';

export type NewDrive = { startsAt: string; meetingPoint: string; chatLink?: string };

type Props = { onCancel: () => void; onSubmit: (drive: NewDrive) => void };

export function nextSunday(): Date {
  const date = new Date();
  date.setDate(date.getDate() + (7 - date.getDay()));
  date.setHours(7, 0, 0, 0);
  return date;
}

/** The local "YYYY-MM-DDTHH:mm" that a date and time field reads and writes. */
const toField = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function DriveForm({ onCancel, onSubmit }: Props) {
  const [when, setWhen] = useState(() => toField(nextSunday()));
  const [meetingPoint, setMeetingPoint] = useState('');
  const [chat, setChat] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = () => {
    const startsAt = new Date(when);
    const chatLink = chatLinkFrom(chat) ?? undefined;
    const wrong =
      driveProblem(startsAt.getTime(), meetingPoint, Date.now()) ??
      (chat.trim() && !chatLink ? 'That isn’t a WhatsApp group link. In the group, tap Invite via link and copy it.' : null);
    setProblem(wrong);
    if (!wrong) onSubmit({ startsAt: startsAt.toISOString(), meetingPoint: meetingPoint.trim(), chatLink });
  };

  return (
    <Sheet label="Start a cleanup drive" title="Start a cleanup drive" closeLabel="Cancel" onClose={onCancel} tall>
      <View style={styles.field}>
        <Text style={text.strong}>When</Text>
        {/* The browser's own date picker. The phone apps will need @react-native-community/datetimepicker. */}
        <input
          type="datetime-local"
          aria-label="When"
          value={when}
          min={toField(new Date())}
          max={toField(new Date(Date.now() + 30 * DAY))}
          onChange={(event) => setWhen(event.target.value)}
          style={dateField}
        />
      </View>
      <View style={styles.field}>
        <Text style={text.strong}>Where to meet</Text>
        <TextInput
          value={meetingPoint}
          onChangeText={setMeetingPoint}
          maxLength={120}
          placeholder="For example, outside the station gate"
          placeholderTextColor={color.inkSoft}
          aria-label="Where to meet"
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <Text style={text.strong}>WhatsApp group link (optional)</Text>
        <TextInput
          value={chat}
          onChangeText={setChat}
          inputMode="url"
          autoCapitalize="none"
          placeholder="chat.whatsapp.com/…"
          placeholderTextColor={color.inkSoft}
          aria-label="WhatsApp group link, optional"
          style={styles.input}
        />
        <Text style={text.body}>Only people who join can see this.</Text>
      </View>
      {problem && (
        <Text role="alert" style={[text.body, styles.problem]}>
          {problem}
        </Text>
      )}
      <Button label="Start the drive" onPress={submit} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: { minHeight: 48, borderRadius: 16, paddingHorizontal: 14, backgroundColor: color.haze, fontFamily: 'Gabarito', fontSize: 16, color: color.ink },
  problem: { color: color.danger },
});

const dateField: CSSProperties = {
  minHeight: 48,
  minWidth: 0,
  boxSizing: 'border-box',
  width: '100%',
  border: 0,
  borderRadius: 16,
  padding: '0 14px',
  background: color.haze,
  font: '500 16px Gabarito, system-ui, sans-serif',
  color: color.ink,
};
