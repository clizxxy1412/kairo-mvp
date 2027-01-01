import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, refresh, useCreator, usePremium } from '@/lib/data';
import { useMe } from '@/lib/session';
import type { Deal, Post, ReportTarget } from '@/lib/types';
import { AUDIENCE, DealFields, PUBLIC_NOTE } from './Creator';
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
  const [step, setStep] = useState<'menu' | 'delete' | 'report' | 'block' | 'public' | 'deal'>('menu');
  const [deal, setDeal] = useState<Deal>({ paid: !!post.paid, partner: post.partner ?? '' });
  const creator = useCreator();
  const premium = usePremium();
  const creates = mine && !!creator?.on && creator.status === 'approved';
  const close = () => {
    onClose();
    setStep('menu');
  };
  const gone = () => {
    close();
    onGone();
  };
  const change = (to: Partial<Pick<Post, 'visibility'> & Deal>, said: string) =>
    attempt(() => api.updatePost(post.id, to), said, () => {
      patchPost(post.id, (p) => ({ ...p, ...to }));
      refresh('posts');
      close();
    });
  const others = (['friends', 'private'] as const).filter((v) => v !== post.visibility);
  const clean = { paid: deal.paid, partner: deal.paid ? deal.partner.trim() : '' };
  const titles = { menu: undefined, delete: 'Delete this post?', report: 'Report this post', block: `Block ${post.name}?`, public: 'Show it to everyone?', deal: 'Paid partnership' };

  return (
    <Sheet open={open} onClose={close} title={titles[step]}>
      {step === 'menu' && mine && (
        <>
          {others.map((v) => (
            <Row key={v} icon={AUDIENCE[v].icon} title={v === 'private' ? 'Make it private' : post.visibility === 'public' ? 'Show it to friends only' : 'Show it to friends'} note="It counts toward your streak either way"
              onPress={() => change({ visibility: v }, v === 'private' ? 'Only you can see it now.' : 'Your friends can see it now.')} />
          ))}
          {creates && premium?.active && post.visibility !== 'public' && <Row icon="discover" title="Show it to everyone" note="In Discover, with your name on it" onPress={() => setStep('public')} />}
          {(creates || post.paid) && <Row icon="ad" title="Paid partnership" note={post.paid ? 'On. Everyone who sees the post sees this' : 'Turn this on if anyone paid you for it'} onPress={() => setStep('deal')} />}
          <Row icon="trash" danger title="Delete" onPress={() => setStep('delete')} />
        </>
      )}
      {step === 'menu' && !mine && (
        <>
          {post.visibility === 'public' && <Row icon="hide" title={`Hide ${post.name} from Discover`} note="Undo it in Settings" onPress={() => attempt(() => api.hideCreator(post.user_id, true), `You will not see ${post.name} in Discover.`, () => {
            refresh('posts', 'hiddenCreators');
            close();
          })} />}
          <Row icon="flag" title="Report" onPress={() => setStep('report')} />
          <Row icon="block" danger title={`Block ${post.name}`} onPress={() => setStep('block')} />
        </>
      )}
      {(step === 'public' || step === 'deal') && (
        <View style={{ padding: space.l, gap: space.m }}>
          {step === 'public' && <T>{PUBLIC_NOTE}</T>}
          <DealFields deal={deal} onChange={setDeal} />
          <Button title={step === 'public' ? 'Show it to everyone' : 'Save'} onPress={() => change(step === 'public' ? { ...clean, visibility: 'public' } : clean, step === 'public' ? 'Everyone can see it now.' : 'Saved.')} />
        </View>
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
