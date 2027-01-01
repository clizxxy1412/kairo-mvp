import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { billing } from '@/lib/billing';
import { APP_NAME } from '@/lib/brand';
import { refresh, useCreator, usePremium } from '@/lib/data';
import { dateOf } from '@/lib/dates';
import { long, termsOf, type Plan } from '@/lib/plans';
import { useMe } from '@/lib/session';
import type { Premium, Where } from '@/lib/types';
import type { IconName } from '@/ui/icons';
import { Button, Empty, Header, Icon, IconButton, Loading, Row, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { card, color, radius, space } from '@/ui/theme';

const PERKS: { icon: IconName; title: string; body: string; from: Where[] }[] = [
  { icon: 'download', title: 'Sharper videos, no name on them', body: 'Film in more detail, save in 1080p, and leave our name off what you share.', from: ['export'] },
  { icon: 'music', title: 'The full music library', body: 'Every track, for your daily videos and the ones you save.', from: ['track'] },
  { icon: 'repair', title: 'Three streak repairs a month', body: 'Everyone gets one. Premium makes it three.', from: ['repair'] },
  { icon: 'film', title: 'Your whole clip library', body: 'Go back to every clip you filmed, not only the last 30 days.', from: ['library'] },
  { icon: 'look', title: 'A profile with your look', body: 'Pick the color at the top of your profile.', from: ['look'] },
  { icon: 'discover', title: 'A creator account', body: 'If you teach or coach, ask the team for one and post to Discover.', from: ['creator'] },
  { icon: 'crown', title: 'The gold Premium badge', body: 'Next to your name, if you want it there.', from: ['badge'] },
];

/** What Premium is, what it costs and how to stop it. For members, where to manage it. */
export default function PremiumPage() {
  const from = useLocalSearchParams<{ from?: Where }>().from;
  const premium = usePremium();
  const { bottom } = useSafeAreaInsets();
  // What they were reaching for comes first.
  const creators = useCreator()?.on;
  const perks = PERKS.filter((p) => creators || p.icon !== 'discover').sort((a, b) => Number(b.from.includes(from!)) - Number(a.from.includes(from!)));

  return (
    <>
      <Header title={premium?.active ? 'Your Premium' : 'Premium'} right={<IconButton name="close" label="Close" onPress={goBack} />} />
      {!premium ? <Loading /> : !premium.on && !premium.active ? <Empty title="Not here yet" body="Premium is not open yet. Everything you use now stays free." /> : (
        <ScrollView contentContainerStyle={{ padding: space.l, paddingTop: 0, paddingBottom: bottom + space.xl, gap: space.xl }}>
          {premium.active ? <Member premium={premium} /> : from === 'first_video' && <T kind="heading">Your first daily video is up. Nice work.</T>}
          <View style={{ gap: space.l }}>
            {perks.map((p) => (
              <View key={p.title} style={{ flexDirection: 'row', gap: space.m }}>
                <View style={s.perk}><Icon name={p.icon} size={20} /></View>
                <View style={{ flex: 1 }}><T kind="strong">{p.title}</T><T kind="small">{p.body}</T></View>
              </View>
            ))}
          </View>
          {!premium.active && (
            <>
              <T kind="small">Filming, your daily video, your friends' feed, comments, likes and your streak are free, and stay free.</T>
              <Buy problem={premium.status === 'hold'} />
            </>
          )}
          <View style={s.links}>
            <Button small kind="quiet" title="Terms" onPress={() => router.push('/legal/terms')} />
            <Button small kind="quiet" title="Privacy policy" onPress={() => router.push('/legal/privacy')} />
          </View>
        </ScrollView>
      )}
    </>
  );
}

function Member({ premium: p }: { premium: Premium }) {
  const until = p.expires_at ? dateOf(p.expires_at) : '';
  const line = p.store === 'gift' ? `A gift from the ${APP_NAME} team, until ${until}. It ends by itself.`
    : p.status === 'cancelled' ? `Cancelled. You keep Premium until ${until}, and will not pay again.`
    : p.status === 'grace' ? `Your last payment did not go through. Update how you pay by ${until} to keep Premium.`
    : p.trial ? `Your free trial ends on ${until}. After that it renews by itself unless you cancel.`
    : `${p.product === 'premium_yearly' ? 'Yearly' : 'Monthly'}. Renews on ${until} unless you cancel.`;
  const here = billing.sells && (billing.store === 'App Store') === (p.store === 'apple');
  const store = p.store === 'apple' ? 'App Store' : 'Google Play';
  return (
    <View style={[card, { padding: space.l, gap: space.m }]}>
      <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}><Icon name="crown" /><T kind="heading">You have Premium</T></View>
      <T>{line}</T>
      {p.store === 'gift' ? null : here
        ? <Button kind="quiet" title="Change or cancel" onPress={() => billing.manage(p.product).catch(toast)} />
        : <T kind="small">To change or cancel it, open your subscriptions in the {store} on your phone.</T>}
    </View>
  );
}

function Buy({ problem }: { problem: boolean }) {
  const me = useMe();
  const plans = useQuery({ queryKey: ['plans'], queryFn: billing.plans, enabled: billing.sells, staleTime: 600_000, retry: 1 });
  const [picked, setPicked] = useState<Plan['id']>();
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const plan = plans.data?.find((p) => p.id === picked) ?? plans.data?.[0];
  const run = async (what: 'buy' | 'restore', work: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await work();
    } catch (e) {
      toast(e as Error);
    }
    setBusy(null);
  };
  const buy = (p: Plan) => run('buy', () => {
    api.note('buy_tap');
    return billing.buy(p, me.id);
  });
  const restore = () => run('restore', async () => {
    const found = await billing.restore();
    refresh('premium', 'marks');
    toast(found ? 'Your subscription is back on this account.' : `There is no Premium subscription on this ${billing.store} account.`);
  });

  if (!billing.sells) return (
    <View style={[card, { padding: space.l, gap: space.s }]}>
      <T kind="strong">Get it in the phone app</T>
      <T>Premium is sold in the {APP_NAME} app for iPhone and Android, where the price is shown before you pay. Once you have it, it works here too.</T>
    </View>
  );
  return (
    <View style={{ gap: space.m }}>
      {problem && <Row icon="repair" title="Your payment did not go through" note={`Update how you pay in your ${billing.store} account and Premium comes back by itself`} />}
      {plans.isPending ? <Loading /> : !plan ? (
        <View style={[card, { padding: space.l, gap: space.m }]}>
          <T>The {billing.store} did not send us any prices. Check that you are signed in to it, then try again.</T>
          <Button kind="quiet" title="Try again" busy={plans.isFetching} onPress={() => plans.refetch()} />
        </View>
      ) : (
        <>
          <View accessibilityRole="radiogroup" style={{ gap: space.s }}>
            {plans.data!.map((p) => (
              <Pressable key={p.id} accessibilityRole="radio" accessibilityState={{ checked: p === plan }} onPress={() => setPicked(p.id)} style={[s.plan, p === plan && s.picked]}>
                <View style={{ flex: 1 }}>
                  <T kind="strong">{p.name}</T>
                  {p.trial && <T kind="small">{long(p.trial)} free first</T>}
                </View>
                <T kind="strong">{p.price} a {p.each}</T>
                <View style={{ width: 20 }}>{p === plan && <Icon name="check" size={20} />}</View>
              </Pressable>
            ))}
          </View>
          <T kind="small">{termsOf(plan, billing.store)}</T>
          <Button title={plan.trial ? 'Start free trial' : 'Get Premium'} busy={busy === 'buy'} disabled={!!busy} onPress={() => buy(plan)} />
        </>
      )}
      <Button kind="quiet" title="Restore purchases" busy={busy === 'restore'} disabled={!!busy} onPress={restore} />
    </View>
  );
}

const s = StyleSheet.create({
  perk: { width: 40, height: 40, borderRadius: radius.round, backgroundColor: color.accentSoft, alignItems: 'center', justifyContent: 'center' },
  plan: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, paddingHorizontal: space.l, paddingVertical: space.s, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface },
  picked: { backgroundColor: color.accentSoft, borderColor: color.textPrimary },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.s },
});
