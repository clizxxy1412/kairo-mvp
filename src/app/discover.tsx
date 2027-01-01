import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { api } from '@/lib/api';
import { useCreator, useDiscover, useDiscoverShown } from '@/lib/data';
import type { Post } from '@/lib/types';
import { Empty, Failed, Header, IconButton, Loading, Sheet, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { PostCard } from '@/ui/PostCard';
import { SwipeBack } from '@/ui/SwipeBack';
import { color, space } from '@/ui/theme';

/** Public posts from creators. Kept apart from the friends feed on purpose: nothing here ever shows up there. */
export default function Discover() {
  const focused = useIsFocused();
  const known = useCreator();
  const shown = useDiscoverShown();
  const posts = useDiscover(shown);
  const [current, setCurrent] = useState<string>();
  const [why, setWhy] = useState(false);
  const list = posts.data ?? [];
  const at = list.findIndex((p) => p.id === current);
  const onView = useRef(({ viewableItems }: { viewableItems: { item: Post }[] }) => setCurrent(viewableItems[0]?.item.id)).current;
  useEffect(() => {
    if (shown) api.note('discover');
  }, [shown]);
  useEffect(() => {
    if (current && focused) api.sawDiscover(current);
  }, [current, focused]);

  return (
    <SwipeBack style={{ backgroundColor: color.background }}>
      <Header title="Discover" left={<IconButton name="back" label="Back" onPress={goBack} />} right={<IconButton name="more" label="About Discover" onPress={() => setWhy(true)} />} />
      {!known ? <Loading /> : !shown ? <Empty title="Discover is off" body={known.on ? 'You can turn it on in Settings.' : 'It is not open yet. Your friends are on Home.'} />
        : posts.isPending ? <Loading /> : posts.error && !posts.data ? <Failed error={posts.error} retry={posts.refetch} /> : (
          <FlatList
            data={list}
            keyExtractor={(p) => p.id}
            renderItem={({ item, index }) => <PostCard post={item} from="discover" active={focused && item.id === current} near={at >= 0 ? Math.abs(index - at) <= 1 : index === 0} />}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: space.xxl, gap: space.l }}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={<Empty title="Nothing here yet" body="When creators post something for everyone, you will find it here." />}
            onViewableItemsChanged={onView}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            windowSize={5}
            onRefresh={posts.refetch}
            refreshing={posts.isRefetching}
          />
        )}
      <Sheet open={why} onClose={() => setWhy(false)} title="About Discover">
        <View style={{ paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m }}>
          <T>These are public posts by creators the team approved. Anything shared with friends stays with friends.</T>
          <T>New posts come first, then ones people gave props to, and ones close to your own focus. Creators with Premium get a small plus. Nothing about anyone's body is used.</T>
          <T>Posts someone paid for say Paid partnership. To stop seeing a creator, use the three dots on their post. To turn Discover off, go to Settings.</T>
        </View>
      </Sheet>
    </SwipeBack>
  );
}
