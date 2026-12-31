import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, refresh } from '@/lib/data';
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
  const [step, setStep] = useState<'menu' | 'delete' | 'report' | 'block'>('menu');
  const close = () => {
    onClose();
    setStep('menu');
  };
  const gone = () => {
    close();
    onGone();
  };
  const other = post.visibility === 'friends' ? 'private' : 'friends';
  const titles = { menu: undefined, delete: 'Delete this post?', report: 'Report this post', block: `Block ${post.name}?` };

  return (
    <Sheet open={open} onClose={close} title={titles[step]}>
      {step === 'menu' && mine && (
        <>
          <Row icon={other === 'private' ? 'lock' : 'crew'} title={other === 'private' ? 'Make it private' : 'Show it to friends'} note="It counts toward your streak either way"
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
          <T>{post.daily ? 'The video and the clips in it are gone for good, and stop counting toward your streak.' : 'The video is gone for good and the post stops counting toward your streak.'}</T>
          <Button kind="danger" title="Delete post" onPress={() => attempt(() => api.deletePost(post), 'Post deleted.', gone)} />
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

export const ReportReasons = ({ target, onDone }: { target: ReportTarget; onDone(): void }) => (
  <>{REASONS.map((r) => <Row key={r} title={r} onPress={() => attempt(() => api.report(target, r), 'Reported. We will take a look.', onDone)} />)}</>
);
