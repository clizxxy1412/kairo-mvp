import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { cleanUsername, MIN_USERNAME } from '@/lib/username';
import { Field, Icon, T } from './kit';
import { color, space } from './theme';

const PROBLEM = { taken: 'That username is taken. Try another one.', reserved: 'That username is reserved. Try another one.', invalid: 'Use 3 to 20 letters, numbers or _' };

/** Says whether a username is free as someone types it. `current` is the one they already have. */
export function UsernameField({ value, onChange, current }: { value: string; onChange(v: string): void; current?: string }) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 350);
    return () => clearTimeout(timer);
  }, [value]);
  const ask = value.length >= MIN_USERNAME && value !== current;
  const check = useQuery({
    queryKey: ['username', settled], queryFn: () => api.usernameStatus(settled), enabled: ask && settled === value, staleTime: 10_000,
  });
  const status = ask && settled === value ? check.data : undefined;
  const waiting = ask && !status && !check.error;

  return (
    <Field
      label="Username" value={value} onChangeText={(v) => onChange(cleanUsername(v))} autoCapitalize="none" autoCorrect={false} autoComplete="off"
      problem={status === 'taken' || status === 'reserved' || status === 'invalid' ? PROBLEM[status] : undefined}
      hint={status === 'free' ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Icon name="check" size={16} tint={color.success} /><T kind="small" tint={color.success}>{value} is available</T>
        </View>
      ) : waiting ? 'Checking' : 'Friends use this to find you. Letters, numbers and _'}
    />
  );
}
