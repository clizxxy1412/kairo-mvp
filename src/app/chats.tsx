import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useChats, useCrew, useHasDirect } from '@/lib/data';
import { ago } from '@/lib/dates';
import { useMe } from '@/lib/session';
import type { Chat } from '@/lib/types';
import { ChatAvatar } from '@/ui/ChatAvatar';
import { Button, Empty, Failed, Field, Header, IconButton, Loading, Pop, Sheet, T, Tag, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { PeoplePicker } from '@/ui/PeoplePicker';
import { space } from '@/ui/theme';

export default function Chats() {
  const me = useMe();
  const { data, error, isPending, refetch } = useChats();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const crew = useCrew().data ?? [];
  // One person is a direct message, more is a group with a name.
  const direct = useHasDirect();
  const one = direct && people.length === 1;
  const named = !direct || people.length > 1;

  const start = async () => {
    setBusy(true);
    try {
      const id = await (one ? api.openDirect(people[0]) : api.createChat(name.trim(), people));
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
    const text = c.last.body || 'shared a workout';
    if (c.direct && c.last.user_id !== me.id) return text;
    const who = c.last.user_id === me.id ? 'You' : (c.members.find((m) => m.id === c.last!.user_id)?.name ?? 'Someone');
    return `${who}: ${text}`;
  };

  return (
    <>
      <Header title="Messages" left={<IconButton name="back" label="Back" onPress={goBack} />} right={<IconButton name="plus" label="New message" onPress={() => setOpen(true)} />} />
      {isPending ? <Loading /> : error && !data ? <Failed error={error} retry={refetch} /> : !data?.length ? (
        <Empty title="No messages yet" body={direct ? 'Message a friend, or get your crew in one group.' : 'Get your crew in one place to talk and share workouts.'}>
          <Button title={direct ? 'New message' : 'Start a chat'} icon="chat" onPress={() => setOpen(true)} />
        </Empty>
      ) : (
        <ScrollView>
          {data.map((c) => (
            <Pop key={c.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })} style={s.row}>
              <ChatAvatar chat={c} />
              <View style={{ flex: 1 }}>
                <T kind="heading" numberOfLines={1}>{c.name}</T>
                <T kind={c.unread ? 'strong' : 'body'} numberOfLines={1}>{preview(c)}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: space.xs }}>
                {c.last && <T kind="small" dim>{ago(c.last.created_at)}</T>}
                {c.unread > 0 && <Tag title={c.unread > 99 ? '99+' : String(c.unread)} />}
              </View>
            </Pop>
          ))}
        </ScrollView>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={direct ? 'New message' : 'New chat'}>
        <View style={{ padding: space.l, gap: space.l }}>
          {direct && <T kind="small">Pick one friend for a direct message, or more for a group.</T>}
          {named && <Field label={direct ? 'Group name' : 'Chat name'} value={name} onChangeText={setName} maxLength={40} placeholder="Morning crew" />}
          <PeoplePicker picked={people} onChange={setPeople} />
          <Button title={one ? `Message ${crew.find((m) => m.profile.id === people[0])?.profile.name ?? 'friend'}` : named && direct ? 'Start group' : direct ? 'Start' : 'Start chat'} busy={busy} disabled={!people.length || (named && !name.trim())} onPress={start} />
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, paddingVertical: space.m },
});
