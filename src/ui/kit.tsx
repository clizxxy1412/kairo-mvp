import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api } from '@/lib/api';
import { colorOf } from '@/lib/workouts';
import { icons, type IconName } from './icons';
import { color, font, people, plate } from './theme';

/** On a computer the app sits in a phone-width column. */
export const MAX_WIDTH = 480;

const sizes = {
  display: { fontFamily: font.heavy, fontSize: 44, lineHeight: 46 },
  title: { fontFamily: font.heavy, fontSize: 28, lineHeight: 32 },
  heading: { fontFamily: font.bold, fontSize: 21, lineHeight: 26 },
  body: { fontFamily: font.text, fontSize: 16, lineHeight: 23 },
  strong: { fontFamily: font.strong, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: font.medium, fontSize: 14, lineHeight: 19 },
} as const;

export function T({ kind = 'body', dim, tint, style, ...rest }: TextProps & { kind?: keyof typeof sizes; dim?: boolean; tint?: string }) {
  return <Text {...rest} style={[sizes[kind], { color: tint ?? (dim ? color.steel : color.chalk) }, style]} />;
}

export function Icon({ name, size = 24, tint = color.chalk }: { name: IconName; size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={icons[name]} fill={tint} />
    </Svg>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A Pressable that dips when touched and springs back past full size when let go. */
export function Pop({ style, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        Animated.timing(scale, { toValue: 0.92, duration: 70, useNativeDriver: false }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        // The push upward makes even the quickest tap visible.
        Animated.spring(scale, { toValue: 1, velocity: 5, stiffness: 420, damping: 13, mass: 1, useNativeDriver: false }).start();
        onPressOut?.(e);
      }}
      style={[style, { transform: [{ scale }] }]}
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
  const ink = kind === 'main' ? color.black : kind === 'danger' ? '#FF6A6F' : color.chalk;
  return (
    <Pop
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[
        s.button, small && s.buttonSmall, { backgroundColor: kind === 'main' ? color.chalk : color.knurl },
        disabled && { opacity: 0.4 }, style,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : (
        <>
          {icon && <Icon name={icon} size={small ? 18 : 22} tint={ink} />}
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: small ? 17 : 20, color: ink }}>{title}</Text>
        </>
      )}
    </Pop>
  );
}

export function Field({ label, hint, style, ...rest }: TextInputProps & { label: string; hint?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T kind="small" dim>{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#6E757D"
        {...rest}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={[s.input, focus && { borderColor: color.chalk }, style]}
      />
      {!!hint && <T kind="small" dim>{hint}</T>}
    </View>
  );
}

const tintsOf = (username: string) => people[[...username].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % people.length];

/** Someone's photo, or their initials on a colour that is always the same for them. */
export function Avatar({ person, size = 44, ring }: { person: { name: string; username: string; avatar_path: string | null }; size?: number; ring?: string }) {
  const url = api.avatarUrl(person.avatar_path);
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[box, s.avatar, { borderWidth: ring ? 3 : 0, borderColor: ring }]}>
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
        <>
          <LinearGradient colors={tintsOf(person.username)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Text style={{ fontFamily: font.heavy, fontSize: size * 0.42, color: color.chalk }}>
            {person.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
          </Text>
        </>
      )}
    </View>
  );
}

export function Header({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: top + 8 }]}>
      {left}
      <T kind="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
      {right}
    </View>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose(): void; title?: string; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: bottom + 16 }]}>
          {!!title && (
            <View style={s.sheetTitle}>
              <T kind="heading" style={{ flex: 1 }}>{title}</T>
              <IconButton name="close" label="Close" onPress={onClose} size={22} />
            </View>
          )}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Row({ icon, title, note, onPress, danger, right }: {
  icon?: IconName; title: string; note?: string; onPress?(): void; danger?: boolean; right?: ReactNode;
}) {
  const tint = danger ? '#FF6A6F' : color.chalk;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>
      {icon && <Icon name={icon} tint={tint} />}
      <View style={{ flex: 1 }}>
        <T kind="strong" tint={tint}>{title}</T>
        {!!note && <T kind="small" dim>{note}</T>}
      </View>
      {right}
    </Pressable>
  );
}

export function Empty({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <View style={s.empty}>
      <T kind="title" style={{ textAlign: 'center' }}>{title}</T>
      <T dim style={{ textAlign: 'center', maxWidth: 300 }}>{body}</T>
      {children}
    </View>
  );
}

export const Loading = () => <View style={s.empty}><ActivityIndicator color={color.steel} /></View>;

export function Failed({ error, retry }: { error: Error; retry(): void }) {
  return (
    <Empty title="That did not load" body={error.message}>
      <Button title="Try again" kind="quiet" onPress={retry} />
    </Empty>
  );
}

/** What was trained, as a small see-through label that reads over any picture. */
export const WorkoutPill = ({ workout, small, children }: { workout: string; small?: boolean; children?: ReactNode }) => (
  <View style={[s.pill, small && s.pillSmall]}>
    <View style={{ width: small ? 8 : 12, height: small ? 8 : 12, borderRadius: 6, backgroundColor: colorOf(workout) }} />
    <T kind={small ? 'small' : 'heading'} numberOfLines={1} style={[{ flexShrink: 1 }, small && { fontSize: 13, lineHeight: 17 }]}>{workout}</T>
    {children}
  </View>
);

export const Shade = ({ style, up }: { style?: StyleProp<ViewStyle>; up?: boolean }) => (
  <LinearGradient pointerEvents="none" colors={up ? ['#000000AA', '#00000000'] : ['#00000000', '#000000CC']} style={style} />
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
    <View pointerEvents="none" accessibilityLiveRegion="polite" style={[s.toast, { top: top + 12 }]}>
      <T kind="strong" tint={color.black}>{message}</T>
    </View>
  );
}

const s = StyleSheet.create({
  pressed: { opacity: 0.6 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 52, borderRadius: 6, paddingHorizontal: 20, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  buttonSmall: { minHeight: 38, paddingHorizontal: 14 },
  input: {
    minHeight: 50, borderRadius: 6, borderWidth: 1.5, borderColor: color.knurl, backgroundColor: color.rubber, color: color.chalk,
    paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.text, fontSize: 17, outlineWidth: 0,
  },
  avatar: { overflow: 'hidden', backgroundColor: color.knurl, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 4, minHeight: 56 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' },
  sheet: { backgroundColor: color.rubber, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingTop: 12, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', maxHeight: '86%' },
  sheetTitle: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 56, paddingVertical: 8 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14, minHeight: 240 },
  pill: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 8, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4,
    backgroundColor: '#1616198C', borderWidth: 1, borderColor: '#FFFFFF24', ...(Platform.OS === 'web' && ({ backdropFilter: 'blur(12px)' } as object)),
  },
  pillSmall: { gap: 5, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1 },
  toast: { position: 'absolute', alignSelf: 'center', maxWidth: 400, backgroundColor: plate.white, borderRadius: 6, paddingHorizontal: 16, paddingVertical: 10, zIndex: 100 },
});
