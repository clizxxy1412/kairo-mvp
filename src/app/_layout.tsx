import { SairaCondensed_700Bold } from '@expo-google-fonts/saira-condensed/700Bold';
import { SairaCondensed_800ExtraBold } from '@expo-google-fonts/saira-condensed/800ExtraBold';
import { SairaSemiCondensed_400Regular } from '@expo-google-fonts/saira-semi-condensed/400Regular';
import { SairaSemiCondensed_500Medium } from '@expo-google-fonts/saira-semi-condensed/500Medium';
import { SairaSemiCondensed_600SemiBold } from '@expo-google-fonts/saira-semi-condensed/600SemiBold';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queries } from '@/lib/data';
import { SessionProvider, useSession } from '@/lib/session';
import { Button, Empty, MAX_WIDTH, Toaster } from '@/ui/kit';
import { color } from '@/ui/theme';

export default function Root() {
  const [loaded, failed] = useFonts({
    SairaCondensed_700Bold, SairaCondensed_800ExtraBold,
    SairaSemiCondensed_400Regular, SairaSemiCondensed_500Medium, SairaSemiCondensed_600SemiBold,
  });
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queries}>
        <SessionProvider>
          <View style={{ flex: 1, backgroundColor: color.black, alignItems: 'center' }}>
            <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, overflow: 'hidden' }}>
              <Screens />
              <Toaster />
            </View>
          </View>
          <StatusBar style="light" />
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Screens() {
  const { status, problem, retry } = useSession();
  if (status === 'loading') return null;
  if (status === 'offline')
    return (
      <Empty title="Kairo did not load" body={problem}>
        <Button title="Try again" onPress={retry} />
      </Empty>
    );
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.black } }}>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="record" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
        <Stack.Screen name="post/[id]" />
        <Stack.Screen name="u/[id]" />
        <Stack.Screen name="friends" />
        <Stack.Screen name="chats" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="split" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="edit-profile" />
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
