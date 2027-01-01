import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { refresh, useAccess, useRelations } from '@/lib/data';
import { Avatar, Button, Field, Header, IconButton, T } from '@/ui/kit';
import { goBack, openPerson } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { invite } from '@/ui/invite';
import { card, space } from '@/ui/theme';

export default function Friends() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useQuery({ queryKey: ['search', q], queryFn: () => api.search(q), enabled: q.length > 1 });
  const relations = useRelations().data ?? {};
  const invites = useAccess()?.invites;

  return (
    <>
      <Header title="Add friends" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <Button title="Send an invite link" icon="link" onPress={invite} />
        <T kind="small">Anyone who signs up with your link gets you as their first friend to add.</T>
        {invites?.limited && (
          <View style={[card, { padding: space.l, gap: space.xs }]}>
            <T kind="heading">{invites.left} of {invites.total} invites left</T>
            <T kind="small">Every 7 days of your longest streak earns {invites.more} more, up to three times. Adding people who are already here is always free.</T>
          </View>
        )}
        <Field label={`Find someone already on ${APP_NAME}`} placeholder="Name or username" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
        {found.error && <T>{found.error.message}</T>}
        {found.data?.length === 0 && <T>Nobody by that name. Send them your link instead.</T>}
        {found.data?.map((p) => {
          const r = relations[p.id] ?? 'none';
          return (
            <Pressable key={p.id} accessibilityRole="link" onPress={() => openPerson(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <Avatar id={p.id} person={p} size={48} />
              <View style={{ flex: 1 }}>
                <T kind="strong">{p.name}</T>
                <T kind="small" dim>@{p.username}</T>
              </View>
              {r === 'friends' ? <T kind="small">In your crew</T> : (
                <Button small kind={r === 'requested' ? 'quiet' : 'main'} disabled={r === 'requested'} title={r === 'requested' ? 'Sent' : r === 'incoming' ? 'Accept' : 'Add'}
                  onPress={() => attempt(() => api.addFriend(p.id), r === 'incoming' ? `${p.name} is in your crew.` : 'Request sent.', () => refresh('relations', 'crew', 'notices', 'posts'))} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </>
  );
}
