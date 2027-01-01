import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useChats, useClip, useCrew, useHasDirect, useUpdated } from '@/lib/data';
import { canExport } from '@/lib/exportClip';
import { useMe } from '@/lib/session';
import type { Post } from '@/lib/types';
import { ChatAvatar } from './ChatAvatar';
import { Avatar, Row, Sheet, T } from './kit';
import { attempt } from './PostMenu';
import { ShareClip } from './ShareClip';
import { color, space } from './theme';

/** Whether there is anything the person could do with this post in the share sheet. */
export const useCanShare = (post: Post) => {
  const chats = useUpdated();
  return (chats && post.visibility !== 'private') || (post.user_id === useMe().id && post.kind === 'timelapse' && canExport());
};

/** Chats and friends first, then saving your own video. */
export function ShareSheet({ post, open, onClose }: { post: Post; open: boolean; onClose(): void }) {
  const me = useMe();
  const mine = me.id === post.user_id;
  const toChats = useUpdated() && post.visibility !== 'private';
  // Groups come first, newest chat at the top of each kind.
  const all = useChats().data ?? [];
  const chats = [...all.filter((c) => !c.direct), ...all.filter((c) => c.direct)];
  const direct = useHasDirect();
  // Friends you have not messaged yet come after the chats you already have.
  const friends = (useCrew().data ?? []).map((m) => m.profile)
    .filter((p) => direct && p.id !== me.id && !chats.some((c) => c.direct && c.members.some((m) => m.id === p.id)));
  const canSave = mine && post.kind === 'timelapse' && canExport();
  const clip = useClip(post, open && canSave);
  const [saving, setSaving] = useState(false);
  const sendTo = (chat: () => Promise<string>, name: string) =>
    attempt(async () => api.sendMessage(await chat(), '', post.id), `Sent to ${name}.`, () => {
      refresh('chats', 'messages');
      close();
    });
  const close = () => {
    setSaving(false);
    onClose();
  };

  if (open && saving && clip.data) return <ShareClip info={post} frames={clip.data} onClose={close} />;
  return (
    <Sheet open={open} onClose={close} title="Share">
      <ScrollView>
        {toChats && (
          <>
            {chats.map((c) => (
              <Row key={c.id} left={<ChatAvatar chat={c} size={40} />} title={c.name} note={c.direct ? undefined : c.members.map((m) => m.name).join(', ')} onPress={() => sendTo(async () => c.id, c.name)} />
            ))}
            {friends.map((p) => (
              <Row key={p.id} left={<Avatar id={p.id} person={p} size={40} />} title={p.name} onPress={() => sendTo(() => api.openDirect(p.id), p.name)} />
            ))}
            <Row icon="plus" title={chats.length ? 'New group chat' : 'Start a group chat'} onPress={() => {
              close();
              router.push('/chats');
            }} />
            {chats.length + friends.length > 0 && post.visibility === 'friends' && <T kind="small" style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>Only {mine ? 'your' : `${post.name}'s`} friends can open it.</T>}
          </>
        )}
        {canSave && (
          <Row icon="download" title="Save or share video" note="With the timer on it, for other apps" onPress={() => setSaving(true)}
            right={saving && <ActivityIndicator color={color.textSecondary} />} />
        )}
      </ScrollView>
    </Sheet>
  );
}
