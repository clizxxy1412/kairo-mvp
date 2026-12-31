import { router, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh, useChats, useNotices } from '@/lib/data';
import { draft } from '@/lib/draft';
import { pendingInvite } from '@/lib/session';
import type { IconName } from '@/ui/icons';
import { Icon, Pop, T, Tag, toast } from '@/ui/kit';
import { color, font, radius, space } from '@/ui/theme';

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
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.background } }} tabBar={({ state }) => <Bar current={state.routes[state.index].name} />}>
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
        <Icon name={t.icon} size={26} tint={color.textPrimary} />
        <T kind="tiny" style={on ? undefined : { fontFamily: font.medium }}>{t.label}</T>
        {on && <View style={s.current} />}
        {waiting[t.name] > 0 && <View style={s.badge}><Tag title={waiting[t.name] > 9 ? '9+' : String(waiting[t.name])} /></View>}
      </Pop>
    );
  };
  return (
    <View accessibilityRole="tablist" style={[s.bar, { paddingBottom: bottom }]}>
      {TABS.slice(0, 2).map(tab)}
      <Pop accessibilityRole="button" accessibilityLabel="Film a workout" onPress={() => router.push('/record')} style={s.tab}>
        <View style={s.record}><View style={s.recordHub} /></View>
      </Pop>
      {TABS.slice(2).map(tab)}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.border },
  tab: { flex: 1, minHeight: 56, paddingVertical: space.xs, alignItems: 'center', justifyContent: 'center', gap: space.hair },
  current: { position: 'absolute', top: -1, width: 32, height: 3, borderRadius: radius.round, backgroundColor: color.accent },
  badge: { position: 'absolute', top: space.xs, left: '58%' },
  record: { width: 48, height: 48, borderRadius: radius.round, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  recordHub: { width: 16, height: 16, borderRadius: radius.round, backgroundColor: color.surface },
});
