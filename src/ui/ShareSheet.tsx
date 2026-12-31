import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useChats, useClip, useUpdated } from '@/lib/data';
import { canExport } from '@/lib/exportClip';
import { useMe } from '@/lib/session';
import type { Post } from '@/lib/types';
import { ChatAvatar } from './ChatAvatar';
import { Row, Sheet, T } from './kit';
import { attempt } from './PostMenu';
import { ShareClip } from './ShareClip';
import { color, space } from './theme';

/** Whether there is anything the person could do with this post in the share sheet. */
export const useCanShare = (post: Post) => {
  const chats = useUpdated();
  return (chats && post.visibility === 'friends') || (post.user_id === useMe().id && post.kind === 'timelapse' && canExport());
};

/** Group chats first, then saving your own video. */
export function ShareSheet({ post, open, onClose }: { post: Post; open: boolean; onClose(): void }) {
  const mine = useMe().id === post.user_id;
  const toChats = useUpdated() && post.visibility === 'friends';
  const chats = useChats().data ?? [];
  const canSave = mine && post.kind === 'timelapse' && canExport();
  const clip = useClip(post, open && canSave);
  const [saving, setSaving] = useState(false);
  const close = () => {
    setSaving(false);
    onClose();
  };

  if (open && saving && clip.data) return <ShareClip post={post} frames={clip.data} onClose={close} />;
  return (
    <Sheet open={open} onClose={close} title="Share">
      <ScrollView>
        {toChats && (
          <>
            {chats.map((c) => (
              <Row key={c.id} left={<ChatAvatar chat={c} size={40} />} title={c.name} note={c.members.map((m) => m.name).join(', ')}
                onPress={() => attempt(() => api.sendMessage(c.id, '', post.id), `Sent to ${c.name}.`, () => {
                  refresh('chats', 'messages');
                  close();
                })} />
            ))}
            <Row icon="plus" title={chats.length ? 'New group chat' : 'Start a group chat'} onPress={() => {
              close();
              router.push('/chats');
            }} />
            {chats.length > 0 && <T kind="small" style={{ paddingHorizontal: space.l, paddingVertical: space.s }}>Only {mine ? 'your' : `${post.name}'s`} friends can open it.</T>}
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
