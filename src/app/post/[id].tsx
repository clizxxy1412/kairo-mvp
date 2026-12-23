import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { Empty, Failed, IconButton, Loading } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { PostView } from '@/ui/PostView';

export default function OnePost() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { top, bottom } = useSafeAreaInsets();
  const focused = useIsFocused();
  const [height, setHeight] = useState(0);
  const post = useQuery({ queryKey: ['posts', 'one', id], queryFn: () => api.post(id) });
  return (
    <View style={{ flex: 1, paddingBottom: bottom }}>
      <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {post.isPending ? <Loading /> : post.error && !post.data ? <Failed error={post.error} retry={post.refetch} />
          : !post.data ? <Empty title="Not available" body="This workout was deleted, or it is private." />
          : height > 0 && <PostView post={post.data} height={height} active={focused} near />}
      </View>
      <View style={[StyleSheet.absoluteFill, { bottom: undefined, paddingTop: top + 8, paddingLeft: 8, alignItems: 'flex-start' }]} pointerEvents="box-none">
        <IconButton name="back" label="Back" onPress={goBack} size={34} />
      </View>
    </View>
  );
}
