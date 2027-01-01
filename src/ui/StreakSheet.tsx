import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { queries, refresh, usePremium, useStreak } from '@/lib/data';
import { DAY_NAMES, weekday } from '@/lib/dates';
import { Button, Icon, Sheet, T } from './kit';
import { attempt } from './PostMenu';
import { openPremium } from './premium';
import { color, radius, space } from './theme';

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function StreakSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const streak = useStreak();
  const premium = usePremium();
  const [busy, setBusy] = useState(false);
  if (!streak) return null;
  const { current, longest, repair, repairs_left } = streak;
  const fix = async () => {
    setBusy(true);
    await attempt(async () => {
      queries.setQueryData(['streak'], await api.repairStreak());
      refresh('crew');
    }, 'Streak repaired.');
    setBusy(false);
  };
  const more = premium?.on && !premium.active;
  const left = premium?.active ? `You have ${repairs_left} ${repairs_left === 1 ? 'repair' : 'repairs'} left this month, for days you miss.` : 'You have one free repair this month, for a day you miss.';
  const none = premium?.active ? 'You have used this month\'s repairs. You get new ones next month.' : 'You have used this month\'s free repair. You get a new one next month.';
  return (
    <Sheet open={open} onClose={onClose} title="Your streak">
      <View style={{ padding: space.l, gap: space.l }}>
        <View style={{ flexDirection: 'row', gap: space.xl }}>
          <View><T kind="display">{current}</T><T kind="small">{current === 1 ? 'day now' : 'days now'}</T></View>
          <View><T kind="display">{longest}</T><T kind="small">longest</T></View>
        </View>
        <T>{!current && longest ? `You have done ${days(longest)} in a row before. One clip today starts the next one.` : 'Any clip keeps it going: training, recovery or food.'}</T>
        {repair && (
          <View style={s.repair}>
            <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
              <Icon name="repair" size={20} />
              <T kind="strong" style={{ flex: 1 }}>{DAY_NAMES[weekday(repair.day)]} has no clip</T>
            </View>
            {repairs_left > 0 ? (
              <>
                <T>Use {premium?.active ? 'a' : 'this month\'s free'} repair to fill it and be at {days(repair.days)}.</T>
                <Button title="Repair streak" busy={busy} onPress={fix} />
              </>
            ) : (
              <>
                <T>{none}</T>
                {more && <Button kind="quiet" icon="crown" title="More repairs with Premium" onPress={() => {
                  onClose();
                  openPremium('repair');
                }} />}
              </>
            )}
          </View>
        )}
        {!repair && <T kind="small">{repairs_left ? left : none}</T>}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({ repair: { gap: space.m, padding: space.l, borderRadius: radius.button, backgroundColor: color.accentSoft } });
