import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { queries } from './data';
import type { Profile } from './types';

type Session = {
  status: 'loading' | 'offline' | 'out' | 'setup' | 'ready';
  me: Profile | null;
  problem: string;
  retry(): void;
};
const Context = createContext<Session>({ status: 'loading', me: null, problem: '', retry() {} });
export const useSession = () => useContext(Context);
/** The signed-in person. Only for screens behind the sign-in guard. */
export const useMe = () => useContext(Context).me!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  useEffect(
    () =>
      api.onSession((id) =>
        setUserId((old) => {
          if (old !== undefined && old !== id) queries.clear();
          return id;
        }),
      ),
    [],
  );
  const { data, error, refetch } = useQuery({ queryKey: ['me', userId], queryFn: api.me, enabled: !!userId });
  const status =
    userId === undefined ? 'loading'
    : !userId ? 'out'
    : data ? (data.profile ? 'ready' : 'setup')
    : error ? 'offline' : 'loading';
  return <Context.Provider value={{ status, me: data?.profile ?? null, problem: error?.message ?? '', retry: refetch }}>{children}</Context.Provider>;
}

// An invite link can be opened before signing up, so remember it until setup is done.
const INVITE = 'kairo.invite';
export const pendingInvite = {
  save: (code: string) => AsyncStorage.setItem(INVITE, code),
  look: () => AsyncStorage.getItem(INVITE),
  async take() {
    const code = await AsyncStorage.getItem(INVITE);
    if (code) await AsyncStorage.removeItem(INVITE);
    return code;
  },
};
