import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, refresh, useChats, useUpdated } from '@/lib/data';
import { useMe } from '@/lib/session';
import type { Post, ReportTarget } from '@/lib/types';
import { Button, Row, Sheet, T, toast } from './kit';
import { space } from './theme';

const REASONS = ['Someone in it did not agree to be filmed', 'Nudity or sexual content', 'Harassment or hate', 'Dangerous or violent', 'Something else'];

/** Runs an action, says what happened, and closes on success. */
export const attempt = async (work: () => Promise<unknown>, done: string, then?: () => void) => {
  try {
    await work();
    toast(done);
    then?.();
  } catch (e) {
    toast(e as Error);
  }
};

export function PostMenu({ post, open, onClose, onGone }: { post: Post; open: boolean; onClose(): void; onGone(): void }) {
  const mine = useMe().id === post.user_id;
  const [step, setStep] = useState<'menu' | 'chat' | 'delete' | 'report' | 'block'>('menu');
  const canChat = useUpdated() && post.visibility === 'friends';
  const close = () => {
    onClose();
    setStep('menu');
  };
  const gone = () => {
    close();
    onGone();
  };
  const other = post.visibility === 'friends' ? 'private' : 'friends';
  const titles = { menu: undefined, chat: 'Send to a chat', delete: 'Delete this workout?', report: 'Report this workout', block: `Block ${post.name}?` };

  return (
    <Sheet open={open} onClose={close} title={titles[step]}>
      {step === 'menu' && canChat && <Row icon="chat" title="Send to a chat" onPress={() => setStep('chat')} />}
      {step === 'chat' && <PickChat post={post} onDone={close} />}
      {step === 'menu' && mine && (
        <>
          <Row icon={other === 'private' ? 'lock' : 'crew'} title={other === 'private' ? 'Make it private' : 'Show it to friends'} note="It counts toward your week either way"
            onPress={() => attempt(() => api.updatePost(post.id, { visibility: other }), other === 'private' ? 'Only you can see it now.' : 'Your friends can see it now.', () => {
              patchPost(post.id, (p) => ({ ...p, visibility: other }));
              refresh('posts');
              close();
            })} />
          <Row icon="trash" danger title="Delete" onPress={() => setStep('delete')} />
        </>
      )}
      {step === 'menu' && !mine && (
        <>
          <Row icon="flag" title="Report" onPress={() => setStep('report')} />
          <Row icon="block" danger title={`Block ${post.name}`} onPress={() => setStep('block')} />
        </>
      )}
      {step === 'delete' && (
        <View style={{ padding: space.l, gap: space.m }}>
          <T>The video is gone for good and the workout stops counting toward your week.</T>
          <Button kind="danger" title="Delete workout" onPress={() => attempt(() => api.deletePost(post), 'Workout deleted.', gone)} />
        </View>
      )}
      {step === 'report' && <ReportReasons target={{ post_id: post.id }} onDone={gone} />}
      {step === 'block' && (
        <View style={{ padding: space.l, gap: space.m }}>
          <T>You stop being friends and cannot see each other. They are not told.</T>
          <Button kind="danger" title="Block" onPress={() => attempt(() => api.block(post.user_id), `${post.name} is blocked.`, () => {
            refresh('relations', 'notices');
            gone();
          })} />
        </View>
      )}
    </Sheet>
  );
}

function PickChat({ post, onDone }: { post: Post; onDone(): void }) {
  const chats = useChats().data ?? [];
  return (
    <ScrollView>
      {chats.map((c) => (
        <Row key={c.id} icon="chat" title={c.name} note={c.members.map((m) => m.name).join(', ')}
          onPress={() => attempt(() => api.sendMessage(c.id, '', post.id), `Sent to ${c.name}.`, () => {
            refresh('chats', 'messages');
            onDone();
          })} />
      ))}
      <View style={{ padding: space.l, gap: space.m }}>
        <T kind="small">{chats.length ? `Only ${post.name}'s own friends can open it.` : 'You are not in a chat yet.'}</T>
        <Button small kind="quiet" title={chats.length ? 'All chats' : 'Start a chat'} onPress={() => {
          onDone();
          router.push('/chats');
        }} />
      </View>
    </ScrollView>
  );
}

export const ReportReasons = ({ target, onDone }: { target: ReportTarget; onDone(): void }) => (
  <>{REASONS.map((r) => <Row key={r} title={r} onPress={() => attempt(() => api.report(target, r), 'Reported. We will take a look.', onDone)} />)}</>
);
