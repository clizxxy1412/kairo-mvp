import { useIsFocused, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { summary, useFeed, useMember } from '@/lib/data';
import { useMe } from '@/lib/session';
import { Barbell } from '@/ui/Barbell';
import { Button, Empty, Failed, Loading, OnMedia, Shade, T } from '@/ui/kit';
import { invite } from '@/ui/invite';
import { PostView } from '@/ui/PostView';
import { space } from '@/ui/theme';

export default function Home() {
  const focused = useIsFocused();
  const feed = useFeed();
  const [height, setHeight] = useState(0);
  const [current, setCurrent] = useState(0);
  const posts = feed.data?.pages.flat() ?? [];
  const onView = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    if (viewableItems[0]?.index != null) setCurrent(viewableItems[0].index);
  }).current;

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(Math.floor(e.nativeEvent.layout.height))}>
      {feed.isPending ? <Loading /> : feed.error && !posts.length ? <Failed error={feed.error} retry={feed.refetch} /> : !posts.length ? (
        <Empty title="No workouts yet" body="Film your first one, or bring your friends in so there is someone to answer to.">
          <Button title="Film a workout" onPress={() => router.push('/record')} />
          <Button title="Invite friends" kind="quiet" onPress={invite} />
        </Empty>
      ) : height > 0 && (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={({ item, index }) => (
            <PostView post={item} height={height} active={focused && index === current} near={Math.abs(index - current) <= 1} />
          )}
          getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          windowSize={3}
          initialNumToRender={2}
          onViewableItemsChanged={onView}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onEndReachedThreshold={2}
          onEndReached={() => feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage()}
          onRefresh={feed.refetch}
          refreshing={false}
        />
      )}
      {posts.length > 0 && <MyWeek />}
      {focused && posts.length > 0 && <StatusBar style="light" />}
    </View>
  );
}

function MyWeek() {
  const { top } = useSafeAreaInsets();
  const member = useMember(useMe().id);
  if (!member) return null;
  const { week } = summary(member);
  return (
    <OnMedia>
    <View pointerEvents="box-none" style={[s.top, { paddingTop: top + space.s }]}>
      <Shade up style={StyleSheet.absoluteFill} />
      <Pressable accessibilityRole="button" accessibilityLabel="Your week" onPress={() => router.navigate('/me')} style={s.week}>
        <Barbell week={week} height={30} />
        <T kind="heading">{week.done}/{week.target}</T>
      </Pressable>
    </View>
    </OnMedia>
  );
}

const s = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingBottom: space.l },
  week: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 40 },
});
