import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useChats } from '@/lib/data';
import { ago } from '@/lib/dates';
import { useMe } from '@/lib/session';
import type { Chat } from '@/lib/types';
import { Avatar, Button, Empty, Failed, Field, Header, IconButton, Loading, Pop, Sheet, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { PeoplePicker } from '@/ui/PeoplePicker';
import { color, plate } from '@/ui/theme';

export default function Chats() {
  const me = useMe();
  const { data, error, isPending, refetch } = useChats();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const id = await api.createChat(name.trim(), people);
      refresh('chats');
      setOpen(false);
      setName('');
      setPeople([]);
      router.push({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      toast(e as Error);
    }
    setBusy(false);
  };
  const preview = (c: Chat) => {
    if (!c.last) return 'No messages yet';
    const who = c.last.user_id === me.id ? 'You' : (c.members.find((m) => m.id === c.last!.user_id)?.name ?? 'Someone');
    return `${who}: ${c.last.body || 'shared a workout'}`;
  };

  return (
    <>
      <Header title="Chats" left={<IconButton name="back" label="Back" onPress={goBack} />} right={<IconButton name="plus" label="New chat" onPress={() => setOpen(true)} />} />
      {isPending ? <Loading /> : error && !data ? <Failed error={error} retry={refetch} /> : !data?.length ? (
        <Empty title="No chats yet" body="Get your crew in one place to talk and share workouts.">
          <Button title="Start a chat" icon="chat" onPress={() => setOpen(true)} />
        </Empty>
      ) : (
        <ScrollView>
          {data.map((c) => (
            <Pop key={c.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })} style={s.row}>
              <View style={{ width: 52, height: 48 }}>
                {c.members.filter((m) => m.id !== me.id).slice(0, 2).map((m, i) => (
                  <View key={m.id} style={{ position: 'absolute', left: i * 16, top: i * 12 }}><Avatar person={m} size={36} ring={i ? color.black : undefined} /></View>
                ))}
              </View>
              <View style={{ flex: 1 }}>
                <T kind="heading" numberOfLines={1}>{c.name}</T>
                <T dim={!c.unread} numberOfLines={1}>{preview(c)}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                {c.last && <T kind="small" dim>{ago(c.last.created_at)}</T>}
                {c.unread > 0 && <View style={s.count}><T kind="small">{c.unread > 99 ? '99+' : c.unread}</T></View>}
              </View>
            </Pop>
          ))}
        </ScrollView>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="New chat">
        <View style={{ padding: 16, gap: 16 }}>
          <Field label="Chat name" value={name} onChangeText={setName} maxLength={40} placeholder="Morning crew" />
          <PeoplePicker picked={people} onChange={setPeople} />
          <Button title="Start chat" busy={busy} disabled={!name.trim() || !people.length} onPress={start} />
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: plate.red, alignItems: 'center', justifyContent: 'center' },
});
