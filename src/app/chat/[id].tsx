import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh, useChats, useFeed } from '@/lib/data';
import { ago } from '@/lib/dates';
import { useMe } from '@/lib/session';
import type { Message } from '@/lib/types';
import { Composer } from '@/ui/Comments';
import { Avatar, Button, Empty, Failed, Header, Icon, IconButton, Loading, Row, Shade, Sheet, T, toast, WorkoutPill } from '@/ui/kit';
import { goBack, openPerson } from '@/ui/nav';
import { PeoplePicker } from '@/ui/PeoplePicker';
import { attempt, ReportReasons } from '@/ui/PostMenu';
import { PostThumb } from '@/ui/PostThumb';
import { color } from '@/ui/theme';

const PAGE = 50;

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { bottom } = useSafeAreaInsets();
  const focused = useIsFocused();
  const chats = useChats();
  const chat = chats.data?.find((c) => c.id === id);
  const [limit, setLimit] = useState(PAGE);
  const messages = useQuery({
    queryKey: ['messages', id, limit],
    queryFn: () => api.messages(id, limit),
    refetchInterval: focused ? 4000 : false,
    placeholderData: (old) => old,
  });
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'people' | 'add' | 'share' | 'leave' | null>(null);
  const [adding, setAdding] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Message | null>(null);
  const [reporting, setReporting] = useState(false);

  const newest = messages.data?.[0]?.id;
  useEffect(() => {
    if (focused && newest) api.readChat(id).then(() => refresh('chats')).catch(() => {});
  }, [focused, newest, id]);

  const send = async (text: string, postId?: string) => {
    if (busy || (!text && !postId)) return;
    setBusy(true);
    try {
      await api.sendMessage(id, text, postId);
      setBody('');
      setSheet(null);
      await messages.refetch();
    } catch (e) {
      toast(e as Error);
    }
    setBusy(false);
  };
  const closeMessage = () => {
    setChosen(null);
    setReporting(false);
  };
  const back = <IconButton name="back" label="Back" onPress={goBack} />;

  if (!chat)
    return (
      <>
        <Header title="" left={back} />
        {chats.isPending || chats.isFetching ? <Loading /> : chats.error ? <Failed error={chats.error} retry={chats.refetch} /> : <Empty title="Not available" body="You are not in this chat any more." />}
      </>
    );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingBottom: bottom + 10 }}>
      <Header title={chat.name} left={back} right={<IconButton name="crew" label="People in this chat" onPress={() => setSheet('people')} />} />
      {messages.isPending ? <Loading /> : messages.error && !messages.data ? <Failed error={messages.error} retry={messages.refetch} /> : !messages.data!.length ? (
        <Empty title="Say something" body="Everyone in this chat will see it." />
      ) : (
        <FlatList
          inverted
          style={{ flex: 1 }}
          data={messages.data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8 }}
          renderItem={({ item, index }) => (
            <Bubble message={item} mine={item.user_id === me.id} first={messages.data![index + 1]?.user_id !== item.user_id} onHold={() => setChosen(item)} />
          )}
          onEndReachedThreshold={0.5}
          onEndReached={() => messages.data!.length === limit && setLimit(limit + PAGE)}
        />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 6 }}>
        <IconButton name="plus" label="Share a workout" style={{ marginTop: 10, marginRight: -12 }} onPress={() => setSheet('share')} />
        <View style={{ flex: 1 }}><Composer label="Message" value={body} onChange={setBody} onSend={() => send(body.trim())} maxLength={1000} /></View>
      </View>

      <Sheet open={sheet === 'share'} onClose={() => setSheet(null)} title="Share a workout">
        <SharePicker onPick={(postId) => send(body.trim(), postId)} />
      </Sheet>
      <Sheet open={sheet === 'people'} onClose={() => setSheet(null)} title={`${chat.members.length} in this chat`}>
        <ScrollView>
          {chat.members.map((p) => (
            <View key={p.id} style={s.member}>
              <Pressable accessibilityRole="link" onPress={() => {
                setSheet(null);
                openPerson(p.id);
              }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar person={p} size={40} />
                <T kind="strong" style={{ flex: 1 }}>{p.id === me.id ? 'You' : p.name}</T>
              </Pressable>
              {chat.created_by === me.id && p.id !== me.id && (
                <Button small kind="quiet" title="Remove" onPress={() => attempt(() => api.removeFromChat(id, p.id), `${p.name} is out of the chat.`, () => refresh('chats'))} />
              )}
            </View>
          ))}
          <Row icon="addFriend" title="Add people" onPress={() => {
            setAdding([]);
            setSheet('add');
          }} />
          <Row icon="leave" danger title="Leave chat" onPress={() => setSheet('leave')} />
        </ScrollView>
      </Sheet>
      <Sheet open={sheet === 'add'} onClose={() => setSheet(null)} title="Add people">
        <View style={{ padding: 16, gap: 16 }}>
          <T kind="small" dim>They will be able to read earlier messages too.</T>
          <PeoplePicker picked={adding} onChange={setAdding} without={chat.members.map((m) => m.id)} />
          <Button title="Add to chat" disabled={!adding.length} onPress={() => attempt(() => api.addToChat(id, adding), 'Added.', () => {
            refresh('chats');
            setSheet(null);
          })} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'leave'} onClose={() => setSheet(null)} title={`Leave ${chat.name}?`}>
        <View style={{ padding: 16, gap: 12 }}>
          <T dim>You stop getting its messages. Someone in the chat has to add you to come back.</T>
          <Button kind="danger" title="Leave chat" onPress={() => attempt(() => api.removeFromChat(id, me.id), `You left ${chat.name}.`, () => {
            setSheet(null);
            goBack();
            refresh('chats');
          })} />
        </View>
      </Sheet>
      <Sheet open={!!chosen} onClose={closeMessage} title={reporting ? 'Report this message' : undefined}>
        {chosen && !reporting && (chosen.user_id === me.id ? (
          <Row icon="trash" danger title="Delete message" onPress={() => attempt(() => api.deleteMessage(chosen.id), 'Message deleted.', () => {
            closeMessage();
            refresh('messages', 'chats');
          })} />
        ) : <Row icon="flag" title="Report message" onPress={() => setReporting(true)} />)}
        {chosen && reporting && <ReportReasons target={{ message_id: chosen.id }} onDone={closeMessage} />}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function Bubble({ message: m, mine, first, onHold }: { message: Message; mine: boolean; first: boolean; onHold(): void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: first ? 14 : 3, justifyContent: mine ? 'flex-end' : 'flex-start' }}>
      {!mine && <View style={{ width: 32 }}>{first && <Avatar person={m.author} size={32} />}</View>}
      <View style={{ maxWidth: '76%', gap: 4, alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {first && <T kind="small" dim>{mine ? '' : `${m.author.name}  `}{ago(m.created_at)}</T>}
        {m.shared && (m.post ? (
          <Pressable accessibilityRole="link" accessibilityLabel={`${m.post.workout} by ${m.post.name}`} onLongPress={onHold} onPress={() => router.push({ pathname: '/post/[id]', params: { id: m.post!.id } })} style={s.shared}>
            <Image source={{ uri: m.post.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <Shade style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} />
            <View style={s.play}><Icon name="play" size={40} tint="#F4F3EFD0" /></View>
            <View style={{ padding: 8, gap: 4 }}>
              <T kind="strong" numberOfLines={1}>{m.post.name}</T>
              <WorkoutPill small workout={m.post.workout} />
            </View>
          </Pressable>
        ) : <Pressable onLongPress={onHold} style={s.bubble}><T dim>This workout was deleted, or only their friends can see it.</T></Pressable>)}
        {!!m.body && (
          <Pressable accessibilityHint="Hold for options" onLongPress={onHold} style={[s.bubble, mine && { backgroundColor: color.chalk }]}>
            <T tint={mine ? color.black : color.chalk}>{m.body}</T>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function SharePicker({ onPick }: { onPick(postId: string): void }) {
  const feed = useFeed();
  const posts = feed.data?.pages.flat() ?? [];
  if (feed.isPending) return <Loading />;
  return (
    <ScrollView>
      <T kind="small" dim style={{ paddingHorizontal: 16, paddingBottom: 10 }}>A workout opens only for friends of whoever posted it.</T>
      {!posts.length && <T dim style={{ padding: 16 }}>No workouts to share yet.</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {posts.map((p) => <PostThumb key={p.id} post={p} onPress={() => onPick(p.id)} />)}
      </View>
      {feed.hasNextPage && <Button small kind="quiet" title="Show more" busy={feed.isFetchingNextPage} style={{ margin: 16 }} onPress={() => feed.fetchNextPage()} />}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 },
  bubble: { borderRadius: 16, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: color.knurl },
  shared: { width: 170, height: 226, borderRadius: 14, overflow: 'hidden', backgroundColor: color.rubber, justifyContent: 'flex-end' },
  play: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
