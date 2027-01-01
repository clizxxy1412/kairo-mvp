import { router, useIsFocused } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { withAds } from '@/lib/ads';
import { useAds, useCrew, useDiscoverShown, useFeed } from '@/lib/data';
import { AdCard } from '@/ui/AdCard';
import { invite } from '@/ui/invite';
import { Button, Empty, Failed, IconButton, Loading } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { PeopleRow } from '@/ui/PeopleRow';
import { PostCard } from '@/ui/PostCard';
import { TodayCard } from '@/ui/TodayCard';
import { space } from '@/ui/theme';

export default function Home() {
  const focused = useIsFocused();
  const { top } = useSafeAreaInsets();
  const feed = useFeed();
  const crew = useCrew();
  const [current, setCurrent] = useState<string>();
  const discover = useDiscoverShown();
  const items = withAds(feed.data?.pages.flat() ?? [], useAds());
  const at = items.findIndex((x) => x.key === current);
  const alone = (crew.data?.length ?? 0) < 2;
  const onView = useRef(({ viewableItems }: { viewableItems: { key: string }[] }) => setCurrent(viewableItems[0]?.key)).current;

  return (
    <FlatList
      data={items}
      keyExtractor={(x) => x.key}
      renderItem={({ item, index }) => item.ad ? <AdCard ad={item.ad} active={focused && item.key === current} /> : <PostCard post={item.post} active={focused && item.key === current} near={at >= 0 ? Math.abs(index - at) <= 1 : index === 0} />}
      contentContainerStyle={{ flexGrow: 1, paddingTop: top + space.s, paddingBottom: space.xl, gap: space.l }}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={{ gap: space.l }}>
          <View style={s.bar}>
            <Logo width={116} />
            <View style={{ flexDirection: 'row' }}>
              {discover && <IconButton name="discover" label="Discover" onPress={() => router.push('/discover')} />}
              <IconButton name="addFriend" label="Add friends" onPress={() => router.push('/friends')} />
            </View>
          </View>
          <PeopleRow />
          <TodayCard />
        </View>
      }
      ListEmptyComponent={
        feed.isPending || crew.isPending ? <Loading /> : feed.error ? <Failed error={feed.error} retry={feed.refetch} /> : alone ? (
          <Empty title="Better with friends" body="Only people you invite can see what you post. Bring in the ones you train with.">
            <Button title="Invite friends" icon="link" onPress={invite} />
          </Empty>
        ) : <Empty title="All quiet" body="When your friends post, it shows up here." />
      }
      onViewableItemsChanged={onView}
      viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
      windowSize={5}
      onEndReachedThreshold={1}
      onEndReached={() => feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage()}
      onRefresh={() => {
        feed.refetch();
        crew.refetch();
      }}
      refreshing={false}
    />
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.l, paddingRight: space.s },
});
