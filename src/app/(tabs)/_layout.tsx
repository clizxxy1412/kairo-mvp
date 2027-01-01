import { router, Tabs } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { billing } from '@/lib/billing';
import { refresh, useChats, useNotices } from '@/lib/data';
import { draft } from '@/lib/draft';
import { send } from '@/lib/outbox';
import { closeDays } from '@/lib/postDay';
import type { IconName } from '@/ui/icons';
import { InviterSheet } from '@/ui/InviterSheet';
import { Icon, MAX_WIDTH, Pop, T, Tag, toast } from '@/ui/kit';
import { useReduceMotion } from '@/ui/motion';
import { color, font, motion, radius, space } from '@/ui/theme';

const LINE = 32;

const TABS: { name: string; path: '/' | '/crew' | '/inbox' | '/me'; label: string; icon: IconName }[] = [
  { name: 'index', path: '/', label: 'Home', icon: 'home' },
  { name: 'crew', path: '/crew', label: 'Crew', icon: 'crew' },
  { name: 'inbox', path: '/inbox', label: 'Inbox', icon: 'inbox' },
  { name: 'me', path: '/me', label: 'Me', icon: 'me' },
];

export default function TabsLayout() {
  useEffect(() => {
    (async () => {
      if (await draft.load()) router.push('/record');
    })();
  }, []);

  // The website loads each screen when it is first opened. Fetch filming ahead of time, so it still opens with no connection.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const timer = setTimeout(() => Promise.all([import('../record'), import('../day/[date]')]).catch(() => {}), 1500);
    return () => clearTimeout(timer);
  }, []);

  // Whenever the app opens or comes back online: upload what is waiting, then post finished days for people who asked for that.
  useEffect(() => {
    const go = () => {
      api.note('open');
      return closeDays().then((n) => n && toast(n === 1 ? 'Your finished day was posted.' : `${n} finished days were posted.`));
    };
    go();
    const timer = setInterval(send, 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') go();
    });
    if (Platform.OS === 'web') addEventListener('online', go);
    return () => {
      clearInterval(timer);
      sub.remove();
      if (Platform.OS === 'web') removeEventListener('online', go);
    };
  }, []);

  // Purchases can finish at any time, such as after a parent approves or when the app was closed halfway.
  useEffect(() => billing.start((said, active) => {
    if (said) toast(said);
    if (active) refresh('premium', 'marks', 'streak', 'ads', 'settings');
  }), []);

  // Friends see you as online while the app is open and on screen. The server drops it after about two minutes.
  useEffect(() => {
    const here = () => AppState.currentState === 'active' && api.hereNow().catch(() => {});
    here();
    const timer = setInterval(here, 60_000);
    const sub = AppState.addEventListener('change', here);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  // Tabs slide in from the side they are on, together with the gold line.
  const reduce = useReduceMotion();
  const wide = Math.min(useWindowDimensions().width, MAX_WIDTH);
  return (
    <>
    <Tabs screenOptions={{
      headerShown: false, lazy: false, sceneStyle: { backgroundColor: color.background },
      ...(!reduce && {
        transitionSpec: { animation: 'timing', config: { duration: motion.slow, easing: Easing.out(Easing.cubic) } },
        sceneStyleInterpolator: ({ current }) => ({ sceneStyle: { transform: [{ translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-wide, 0, wide] }) }] } }),
      }),
    }} tabBar={({ state }) => <Bar current={state.routes[state.index].name} />}>
      {TABS.map((t) => <Tabs.Screen key={t.name} name={t.name} options={{ title: t.label }} />)}
    </Tabs>
    <InviterSheet />
    </>
  );
}

function Bar({ current }: { current: string }) {
  const { bottom } = useSafeAreaInsets();
  const unread = useNotices().data?.filter((n) => !n.read).length ?? 0;
  const unreadChat = useChats().data?.reduce((n, c) => n + c.unread, 0) ?? 0;
  const waiting: Record<string, number> = { inbox: unread, crew: unreadChat };
  return (
    <View accessibilityRole="tablist" style={[s.bar, { paddingBottom: bottom }]}>
      <Indicator at={TABS.findIndex((t) => t.name === current)} />
      {TABS.map((t) => {
        const on = current === t.name;
        return (
          <Pop key={t.name} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={waiting[t.name] ? `${t.label}, ${waiting[t.name]} new` : t.label} onPress={() => router.navigate(t.path)} style={s.tab}>
            <Icon name={t.icon} size={26} tint={color.textPrimary} />
            <T kind="tiny" style={on ? undefined : { fontFamily: font.medium }}>{t.label}</T>
            {waiting[t.name] > 0 && <View style={s.badge}><Tag title={waiting[t.name] > 9 ? '9+' : String(waiting[t.name])} /></View>}
          </Pop>
        );
      })}
    </View>
  );
}

/** The gold line that slides to the open tab. Its bold label says the same without colour. */
function Indicator({ at }: { at: number }) {
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(at)).current;
  useEffect(() => {
    if (reduce) x.setValue(at);
    else Animated.timing(x, { toValue: at, duration: motion.base, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [at, reduce]);
  const each = width / TABS.length;
  return (
    <View style={s.rail} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View testID="indicator" style={[s.current, { left: (each - LINE) / 2, transform: [{ translateX: Animated.multiply(x, each) }] }]} />}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.border },
  tab: { flex: 1, minHeight: 56, paddingVertical: space.xs, alignItems: 'center', justifyContent: 'center', gap: space.hair },
  rail: { position: 'absolute', top: -1, left: 0, right: 0, height: 3, pointerEvents: 'none' },
  current: { width: LINE, height: 3, borderRadius: radius.round, backgroundColor: color.accent },
  badge: { position: 'absolute', top: space.xs, left: '58%' },
});
