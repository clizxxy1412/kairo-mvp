import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api } from '@/lib/api';
import { useOnline } from '@/lib/data';
import { icons, type IconName } from './icons';
import { useReduceMotion } from './motion';
import { color, font, motion, radius, space, type } from './theme';

/** On a computer the app sits in a phone-width column. */
export const MAX_WIDTH = 480;

/** The ink that text and icons use here: dark on the app's own surfaces, white over video. */
const DARK = { main: color.textPrimary, dim: color.textSecondary };
const LIGHT = { main: color.onMedia, dim: color.onMediaDim };
const Ink = createContext(DARK);
export const OnMedia = ({ children }: { children: ReactNode }) => <Ink.Provider value={LIGHT}>{children}</Ink.Provider>;

/** `dim` is for things people can do without, such as how long ago something was. */
export function T({ kind = 'body', dim, tint, style, ...rest }: TextProps & { kind?: keyof typeof type; dim?: boolean; tint?: string }) {
  const ink = useContext(Ink);
  return <Text {...rest} style={[type[kind], { color: tint ?? (dim ? ink.dim : ink.main) }, style]} />;
}

export function Icon({ name, size = 24, tint, filled }: { name: IconName; size?: number; tint?: string; filled?: boolean }) {
  const ink = useContext(Ink);
  const stroke = tint ?? ink.main;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={icons[name]} fill={filled ? stroke : 'none'} stroke={stroke} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A Pressable that dips when touched and springs back past full size when let go. With Reduce Motion on it only fades. */
export function Pop({ style, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const press = useRef(new Animated.Value(0)).current;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        Animated.timing(press, { toValue: 1, duration: motion.quick / 2, useNativeDriver: false }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (reduce) Animated.timing(press, { toValue: 0, duration: motion.quick, useNativeDriver: false }).start();
        // The push upward makes even the quickest tap visible.
        else Animated.spring(press, { toValue: 0, velocity: -5, stiffness: 420, damping: 18, mass: 1, useNativeDriver: false }).start();
        onPressOut?.(e);
      }}
      style={[style, reduce
        ? { opacity: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }
        : { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }) }] }]}
    />
  );
}

export function IconButton({ name, label, onPress, size = 26, tint, style }: {
  name: IconName; label: string; onPress(): void; size?: number; tint?: string; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pop accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={[s.iconButton, style]}>
      <Icon name={name} size={size} tint={tint} />
    </Pop>
  );
}

export function Button({ title, onPress, kind = 'main', busy, disabled, icon, small, style }: {
  title: string; onPress(): void; kind?: 'main' | 'quiet' | 'danger'; busy?: boolean; disabled?: boolean;
  icon?: IconName; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const ink = kind === 'danger' ? color.danger : color.textPrimary;
  return (
    <Pop
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      hitSlop={small ? space.xs : undefined}
      style={[
        s.button, small && s.buttonSmall, kind === 'main' && s.buttonMain,
        disabled && { opacity: 0.4 }, style,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : (
        <>
          {icon && <Icon name={icon} size={small ? 18 : 20} tint={ink} />}
          <T kind={small ? 'small' : 'strong'} numberOfLines={1} tint={ink} style={{ fontFamily: font.semibold }}>{title}</T>
        </>
      )}
    </Pop>
  );
}

export function Field({ label, hint, problem, style, ...rest }: TextInputProps & { label: string; hint?: ReactNode; problem?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: space.s }}>
      <T kind="small">{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.textSecondary}
        {...rest}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={[s.input, focus && { borderColor: color.textPrimary }, !!problem && { borderColor: color.danger }, style]}
      />
      {problem ? <T kind="small" tint={color.danger} accessibilityLiveRegion="polite">{problem}</T> : typeof hint === 'string' ? <T kind="small">{hint}</T> : hint}
    </View>
  );
}

/** Someone's photo, or their initials. With an id it gets a dot while that friend is online. */
export function Avatar({ id, person, size = 44, ring }: { id?: string; person: { name: string; username: string; avatar_path: string | null }; size?: number; ring?: string }) {
  const url = api.avatarUrl(person.avatar_path);
  const box = { width: size, height: size, borderRadius: size / 2 };
  const online = useOnline(id);
  const dot = Math.max(10, Math.round(size * 0.24));
  const face = (
    <View style={[box, s.avatar, { borderWidth: ring ? 2 : 0, borderColor: ring }]}>
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
        <Text allowFontScaling={false} style={{ fontFamily: font.semibold, fontSize: size * 0.36, color: color.textPrimary }}>
          {person.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
        </Text>
      )}
    </View>
  );
  return !online ? face : (
    <View style={box}>
      {face}
      <View accessible accessibilityLabel="Online" style={[s.online, { width: dot, height: dot }]} />
    </View>
  );
}

export function Header({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: top + space.s }]}>
      {left}
      <T kind="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
      {right}
    </View>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose(): void; title?: string; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  return (
    <Modal visible={open} transparent animationType={reduce ? 'fade' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
        <Ink.Provider value={DARK}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: bottom + space.l }]}>
          {!!title && (
            <View style={s.sheetTitle}>
              <T kind="heading" style={{ flex: 1 }}>{title}</T>
              <IconButton name="close" label="Close" onPress={onClose} size={22} />
            </View>
          )}
          {children}
        </View>
        </Ink.Provider>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Row({ icon, left, title, note, onPress, danger, right }: {
  icon?: IconName; left?: ReactNode; title: string; note?: string; onPress?(): void; danger?: boolean; right?: ReactNode;
}) {
  const tint = danger ? color.danger : color.textPrimary;
  const inside = (
    <>
      {left ?? (icon && <Icon name={icon} tint={tint} />)}
      <View style={{ flex: 1 }}>
        <T kind="strong" tint={tint}>{title}</T>
        {!!note && <T kind="small" numberOfLines={2}>{note}</T>}
      </View>
      {right}
    </>
  );
  // A row that does nothing itself must not be a disabled button: screen readers would call the switch in it disabled too.
  if (!onPress) return <View style={s.row}>{inside}</View>;
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>{inside}</Pressable>;
}

export function Empty({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <View style={s.empty}>
      <T kind="title" style={{ textAlign: 'center' }}>{title}</T>
      <T style={{ textAlign: 'center', maxWidth: 300 }}>{body}</T>
      {children}
    </View>
  );
}

export const Loading = () => <View style={s.empty}><ActivityIndicator color={color.textSecondary} /></View>;

export function Failed({ error, retry }: { error: Error; retry(): void }) {
  return (
    <Empty title="That did not load" body={error.message}>
      <Button title="Try again" kind="quiet" onPress={retry} />
    </Empty>
  );
}

/** What a post was about, as a small see-through label that reads over any picture. */
export const FocusPill = ({ focus, small, children }: { focus: string; small?: boolean; children?: ReactNode }) => !(focus || children) ? null : (
  <OnMedia>
    <View style={[s.pill, small && s.pillSmall]}>
      {!!focus && <T kind={small ? 'tiny' : 'strong'} numberOfLines={1} style={{ flexShrink: 1 }}>{focus}</T>}
      {children}
    </View>
  </OnMedia>
);

/** A short label that stands for a state, such as New. */
export const Tag = ({ title }: { title: string }) => (
  <View style={s.tag}><T kind="tiny" tint={color.textPrimary}>{title}</T></View>
);

/** Darkens the edge of a video so white text on it can be read. */
export const Shade = ({ style, up }: { style?: StyleProp<ViewStyle>; up?: boolean }) => (
  <LinearGradient pointerEvents="none" colors={up ? [color.mediaShade, color.clear] : [color.clear, color.mediaShade]} style={style} />
);

let show: (message: string) => void = () => {};
export const toast = (message: string | Error) => show(message instanceof Error ? message.message : message);

export function Toaster() {
  const { top } = useSafeAreaInsets();
  const [message, setMessage] = useState('');
  useEffect(() => {
    show = setMessage;
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" style={[s.toast, { top: top + space.m }]}>
      <T kind="small" tint={color.onMedia}>{message}</T>
    </View>
  );
}

const s = StyleSheet.create({
  pressed: { opacity: 0.6 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: 52, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface,
    paddingHorizontal: space.l, paddingVertical: space.s, flexDirection: 'row', gap: space.s, alignItems: 'center', justifyContent: 'center',
  },
  buttonMain: { backgroundColor: color.accent, borderColor: color.accent },
  buttonSmall: { minHeight: 40, paddingHorizontal: space.m },
  input: {
    minHeight: 52, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface, color: color.textPrimary,
    ...type.body, paddingHorizontal: space.l, paddingVertical: space.m, outlineWidth: 0,
  },
  avatar: { overflow: 'hidden', backgroundColor: color.accentSoft, alignItems: 'center', justifyContent: 'center' },
  online: { position: 'absolute', right: 0, bottom: 0, borderRadius: radius.round, borderWidth: 2, borderColor: color.surface, backgroundColor: color.success },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.l, paddingBottom: space.s, gap: space.xs, minHeight: 56 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: color.scrim },
  sheet: {
    backgroundColor: color.surface, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, paddingTop: space.m,
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', maxHeight: '86%',
  },
  sheetTitle: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, minHeight: 56, paddingVertical: space.s },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.l, minHeight: 240 },
  pill: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: space.s, borderRadius: radius.round,
    paddingHorizontal: space.m, paddingVertical: space.xs, backgroundColor: color.onMediaFill, borderWidth: 1, borderColor: color.onMediaLine,
  },
  pillSmall: { gap: space.xs, paddingHorizontal: space.s, paddingVertical: space.hair },
  tag: { minWidth: 20, alignItems: 'center', borderRadius: radius.round, paddingHorizontal: space.s, paddingVertical: space.hair, backgroundColor: color.accent },
  toast: {
    position: 'absolute', alignSelf: 'center', maxWidth: 400, marginHorizontal: space.l, backgroundColor: color.textPrimary, borderRadius: radius.button,
    paddingHorizontal: space.l, paddingVertical: space.m, zIndex: 100,
  },
});
