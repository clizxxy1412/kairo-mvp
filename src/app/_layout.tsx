import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { APP_NAME } from '@/lib/brand';
import { queries } from '@/lib/data';
import { SessionProvider, useSession } from '@/lib/session';
import { Button, Empty, MAX_WIDTH, Toaster } from '@/ui/kit';
import { Launch } from '@/ui/Launch';
import { color } from '@/ui/theme';

export default function Root() {
  const [loaded, failed] = useFonts({ Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold });
  const fonts = loaded || !!failed;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queries}>
        <SessionProvider>
          <View style={{ flex: 1, backgroundColor: color.background, alignItems: 'center' }}>
            <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, overflow: 'hidden' }}>
              {fonts && <Screens />}
              <Toaster />
            </View>
          </View>
          <Opening fonts={fonts} />
          <StatusBar style="dark" />
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const Opening = ({ fonts }: { fonts: boolean }) => <Launch ready={useSession().status !== 'loading' && fonts} />;

function Screens() {
  const { status, problem, retry } = useSession();
  if (status === 'loading') return null;
  if (status === 'offline')
    return (
      <Empty title={`${APP_NAME} did not load`} body={problem}>
        <Button title="Try again" onPress={retry} />
      </Empty>
    );
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background } }}>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="record" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
        {/* In a browser the page below stays in view while this one is swiped away. iPhones do that themselves. */}
        <Stack.Screen name="post/[id]" options={Platform.OS === 'web' ? { presentation: 'transparentModal', contentStyle: { backgroundColor: color.clear } } : { fullScreenGestureEnabled: true }} />
        <Stack.Screen name="day/[date]" />
        <Stack.Screen name="u/[id]" />
        <Stack.Screen name="friends" />
        <Stack.Screen name="chats" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="library" />
        <Stack.Screen name="discover" />
        <Stack.Screen name="creator" />
        <Stack.Screen name="premium" options={{ animation: 'slide_from_bottom' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'out'}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'setup'}>
        <Stack.Screen name="setup" />
      </Stack.Protected>
      <Stack.Screen name="add/[code]" />
      <Stack.Screen name="legal/[page]" />
    </Stack>
  );
}
