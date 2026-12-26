import { router, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh, useChats, useNotices } from '@/lib/data';
import { draft } from '@/lib/draft';
import { pendingInvite } from '@/lib/session';
import type { IconName } from '@/ui/icons';
import { Icon, Pop, T, toast } from '@/ui/kit';
import { color, plate } from '@/ui/theme';

const TABS: { name: string; path: '/' | '/crew' | '/inbox' | '/me'; label: string; icon: IconName }[] = [
  { name: 'index', path: '/', label: 'Home', icon: 'home' },
  { name: 'crew', path: '/crew', label: 'Crew', icon: 'crew' },
  { name: 'inbox', path: '/inbox', label: 'Inbox', icon: 'inbox' },
  { name: 'me', path: '/me', label: 'Me', icon: 'me' },
];

export default function TabsLayout() {
  useEffect(() => {
    (async () => {
      const code = await pendingInvite.take();
      if (code) {
        try {
          await api.acceptInvite(code);
          refresh('crew', 'relations', 'posts');
          toast('You are in the crew.');
          router.navigate('/crew');
        } catch (e) {
          toast(e as Error);
        }
      }
      if (await draft.load()) router.push('/record');
    })();
  }, []);

  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.black } }} tabBar={({ state }) => <Bar current={state.routes[state.index].name} />}>
      {TABS.map((t) => <Tabs.Screen key={t.name} name={t.name} options={{ title: t.label }} />)}
    </Tabs>
  );
}

function Bar({ current }: { current: string }) {
  const { bottom } = useSafeAreaInsets();
  const unread = useNotices().data?.filter((n) => !n.read).length ?? 0;
  const unreadChat = useChats().data?.reduce((n, c) => n + c.unread, 0) ?? 0;
  const waiting: Record<string, number> = { inbox: unread, crew: unreadChat };
  const tab = (t: (typeof TABS)[number]) => {
    const on = current === t.name;
    return (
      <Pop key={t.name} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={waiting[t.name] ? `${t.label}, ${waiting[t.name]} new` : t.label} onPress={() => router.navigate(t.path)} style={s.tab}>
        <Icon name={t.icon} size={26} tint={on ? color.chalk : color.steel} />
        <T kind="small" style={{ fontSize: 12, lineHeight: 14 }} tint={on ? color.chalk : color.steel}>{t.label}</T>
        {waiting[t.name] > 0 && <View style={s.badge} />}
      </Pop>
    );
  };
  return (
    <View accessibilityRole="tablist" style={[s.bar, { paddingBottom: bottom }]}>
      {TABS.slice(0, 2).map(tab)}
      <Pop accessibilityRole="button" accessibilityLabel="Film a workout" onPress={() => router.push('/record')} style={s.tab}>
        <View style={s.record}><View style={s.recordRing}><View style={s.recordHub} /></View></View>
      </Pop>
      {TABS.slice(2).map(tab)}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.black, borderTopWidth: 1, borderTopColor: color.line },
  tab: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  badge: { position: 'absolute', top: 8, left: '58%', width: 9, height: 9, borderRadius: 5, backgroundColor: plate.red },
  record: { width: 48, height: 48, borderRadius: 24, backgroundColor: plate.red, alignItems: 'center', justifyContent: 'center' },
  recordRing: { width: 33, height: 33, borderRadius: 17, borderWidth: 1.5, borderColor: '#00000055', alignItems: 'center', justifyContent: 'center' },
  recordHub: { width: 13, height: 13, borderRadius: 7, backgroundColor: color.black },
});
