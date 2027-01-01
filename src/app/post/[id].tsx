import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useDiscover, useFeed, usePostsBy } from '@/lib/data';
import type { Post } from '@/lib/types';
import { Empty, Failed, IconButton, Loading } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { PostView } from '@/ui/PostView';
import { SwipeBack } from '@/ui/SwipeBack';
import { color, space } from '@/ui/theme';
import { usePageColor } from '@/ui/usePageColor';

/**
 * A post, full screen. "from" says where it was opened: 'feed', 'discover' or a person's id.
 * Scrolling goes on to the next post from there. Opened on its own, such as from a
 * notification, it is the only one.
 */
export default function FullScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const { top } = useSafeAreaInsets();
  const focused = useIsFocused();
  const [height, setHeight] = useState(0);
  const one = useQuery({ queryKey: ['posts', 'one', id], queryFn: () => api.post(id) });
  const feed = useFeed(from === 'feed');
  const discover = useDiscover(from === 'discover');
  const theirs = usePostsBy(from ?? '', !!from && from !== 'feed' && from !== 'discover');
  const around = (from === 'feed' ? feed.data?.pages.flat() : from === 'discover' ? discover.data : theirs.data) ?? [];
  const start = around.findIndex((p) => p.id === id);
  const posts = start >= 0 ? around : one.data ? [one.data] : [];
  const dark = posts.length > 0;
  usePageColor(dark && focused);

  return (
    <SwipeBack style={{ backgroundColor: dark ? color.media : color.background }}>
      {dark && focused && <StatusBar style="light" />}
      <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {!dark ? (one.isPending ? <Loading /> : one.error ? <Failed error={one.error} retry={one.refetch} /> : <Empty title="Not available" body="This workout was deleted, or it is private." />)
          : height > 0 && <Pages key={start >= 0 ? 'list' : 'one'} posts={posts} start={Math.max(0, start)} height={height} focused={focused}
            onEnd={() => from === 'feed' && feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage()} />}
      </View>
      <View style={[StyleSheet.absoluteFill, { bottom: undefined, paddingTop: top + space.s, paddingLeft: space.s, alignItems: 'flex-start' }]} pointerEvents="box-none">
        <IconButton name="back" label="Back" onPress={goBack} size={28} tint={dark ? color.onMedia : undefined} />
      </View>
    </SwipeBack>
  );
}

function Pages({ posts, start, height, focused, onEnd }: { posts: Post[]; start: number; height: number; focused: boolean; onEnd(): void }) {
  // A post that arrives at the top while this is open must not move the one being watched.
  const first = useRef(posts[start]?.id).current;
  const from = Math.max(0, posts.findIndex((p) => p.id === first));
  const initial = useRef(from).current;
  const shown = from > initial ? posts.slice(from - initial) : posts;
  const [at, setAt] = useState(initial);
  return (
    <FlatList
      data={shown}
      keyExtractor={(p) => p.id}
      renderItem={({ item, index }) => <PostView post={item} height={height} active={focused && index === at} near={Math.abs(index - at) <= 1} />}
      getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
      initialScrollIndex={initial}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      windowSize={3}
      initialNumToRender={2}
      onScroll={(e) => setAt(Math.max(0, Math.round(e.nativeEvent.contentOffset.y / height)))}
      scrollEventThrottle={32}
      onEndReachedThreshold={1}
      onEndReached={onEnd}
      style={{ flex: 1 }}
    />
  );
}
