import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { refresh, useChats, useFeed, useRelations } from '@/lib/data';
import { ago } from '@/lib/dates';
import { useMe } from '@/lib/session';
import type { Message } from '@/lib/types';
import { Composer } from '@/ui/Comments';
import { titleOf } from '@/ui/PostSheets';
import { Avatar, Button, Empty, Failed, FocusPill, Header, Icon, IconButton, Loading, Row, Shade, Sheet, T, toast } from '@/ui/kit';
import { Paid } from '@/ui/Marks';
import { goBack, openPerson } from '@/ui/nav';
import { PeoplePicker } from '@/ui/PeoplePicker';
import { attempt, ReportReasons } from '@/ui/PostMenu';
import { PostThumb } from '@/ui/PostThumb';
import { SwipeBack } from '@/ui/SwipeBack';
import { color, radius, space } from '@/ui/theme';

const PAGE = 50;

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { bottom } = useSafeAreaInsets();
  const focused = useIsFocused();
  const chats = useChats();
  const chat = chats.data?.find((c) => c.id === id);
  const other = chat?.direct ? chat.members.find((m) => m.id !== me.id) : undefined;
  const relations = useRelations().data;
  const closed = !!other && !!relations && relations[other.id] !== 'friends';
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
      <SwipeBack style={{ backgroundColor: color.background }}>
        <Header title="" left={back} />
        {chats.isPending || chats.isFetching ? <Loading /> : chats.error ? <Failed error={chats.error} retry={chats.refetch} /> : <Empty title="Not available" body="You are not in this chat any more." />}
      </SwipeBack>
    );

  return (
    <SwipeBack style={{ backgroundColor: color.background }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingBottom: bottom + space.s }}>
      <Header title={chat.name} left={back} right={other
        ? <Pressable accessibilityRole="link" accessibilityLabel={`${other.name}'s profile`} onPress={() => openPerson(other.id)} hitSlop={space.s} style={{ paddingHorizontal: space.s }}><Avatar id={other.id} person={other} size={32} /></Pressable>
        : <IconButton name="crew" label="People in this chat" onPress={() => setSheet('people')} />} />
      {messages.isPending ? <Loading /> : messages.error && !messages.data ? <Failed error={messages.error} retry={messages.refetch} /> : !messages.data!.length ? (
        <Empty title="Say something" body={other ? `Just you and ${other.name}.` : 'Everyone in this chat will see it.'} />
      ) : (
        <FlatList
          inverted
          style={{ flex: 1 }}
          data={messages.data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: space.m, paddingVertical: space.s }}
          renderItem={({ item, index }) => (
            <Bubble message={item} mine={item.user_id === me.id} first={messages.data![index + 1]?.user_id !== item.user_id} onHold={() => setChosen(item)} />
          )}
          onEndReachedThreshold={0.5}
          onEndReached={() => messages.data!.length === limit && setLimit(limit + PAGE)}
        />
      )}
      {closed ? <T kind="small" style={{ padding: space.l, textAlign: 'center' }}>You can write to {other!.name} again once you are friends.</T> : (
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.xs }}>
        <IconButton name="plus" label="Share a workout" style={{ marginTop: space.s, marginRight: -space.m }} onPress={() => setSheet('share')} />
        <View style={{ flex: 1 }}><Composer label="Message" value={body} onChange={setBody} onSend={() => send(body.trim())} maxLength={1000} /></View>
      </View>
      )}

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
              }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                <Avatar id={p.id} person={p} size={40} />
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
        <View style={{ padding: space.l, gap: space.l }}>
          <T kind="small">They will be able to read earlier messages too.</T>
          <PeoplePicker picked={adding} onChange={setAdding} without={chat.members.map((m) => m.id)} />
          <Button title="Add to chat" disabled={!adding.length} onPress={() => attempt(() => api.addToChat(id, adding), 'Added.', () => {
            refresh('chats');
            setSheet(null);
          })} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'leave'} onClose={() => setSheet(null)} title={`Leave ${chat.name}?`}>
        <View style={{ padding: space.l, gap: space.m }}>
          <T>You stop getting its messages. Someone in the chat has to add you to come back.</T>
          <Button kind="danger" title="Leave chat" onPress={() => attempt(() => api.removeFromChat(id, me.id), `You left ${chat.name}.`, () => {
            setSheet(null);
            goBack();
            refresh('chats');
          })} />
        </View>
      </Sheet>
      <Sheet open={!!chosen} onClose={closeMessage} title={reporting ? 'Report this message' : undefined}>
        {!!chosen?.body && !reporting && (
          <Row icon="copy" title="Copy text" onPress={() => attempt(() => Clipboard.setStringAsync(chosen.body), 'Copied.', closeMessage)} />
        )}
        {chosen && !reporting && (chosen.user_id === me.id ? (
          <Row icon="trash" danger title="Delete message" onPress={() => attempt(() => api.deleteMessage(chosen.id), 'Message deleted.', () => {
            closeMessage();
            refresh('messages', 'chats');
          })} />
        ) : <Row icon="flag" title="Report message" onPress={() => setReporting(true)} />)}
        {chosen && reporting && <ReportReasons target={{ message_id: chosen.id }} onDone={closeMessage} />}
      </Sheet>
    </KeyboardAvoidingView>
    </SwipeBack>
  );
}

function Bubble({ message: m, mine, first, onHold }: { message: Message; mine: boolean; first: boolean; onHold(): void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.s, marginTop: first ? 14 : 3, justifyContent: mine ? 'flex-end' : 'flex-start' }}>
      {!mine && <View style={{ width: 32 }}>{first && <Avatar id={m.user_id} person={m.author} size={32} />}</View>}
      <View style={{ maxWidth: '76%', gap: space.xs, alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {first && <T kind="small">{mine ? '' : `${m.author.name}  `}<T kind="small" dim>{ago(m.created_at)}</T></T>}
        {m.shared && (m.post ? (
          <Pressable accessibilityRole="link" accessibilityLabel={`${titleOf(m.post)} by ${m.post.name}`} onLongPress={onHold} onPress={() => router.push({ pathname: '/post/[id]', params: { id: m.post!.id } })} style={s.shared}>
            <Image source={{ uri: m.post.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <Shade style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} />
            <View style={s.play}><Icon name="play" size={40} tint={color.onMedia} /></View>
            <View style={{ padding: space.s, gap: space.xs }}>
              <T kind="strong" numberOfLines={1} tint={color.onMedia}>{m.post.name}</T>
              <Paid short post={m.post} />
              <FocusPill small focus={m.post.workout} />
            </View>
          </Pressable>
        ) : <Pressable onLongPress={onHold} style={s.bubble}><T>This workout was deleted, or only their friends can see it.</T></Pressable>)}
        {!!m.body && (
          <Pressable accessibilityHint="Hold for options" onLongPress={onHold} style={[s.bubble, mine && s.mine]}>
            <T>{m.body}</T>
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
      <T kind="small" style={{ paddingHorizontal: space.l, paddingBottom: space.s }}>A workout opens only for friends of whoever posted it.</T>
      {!posts.length && <T style={{ padding: space.l }}>No workouts to share yet.</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {posts.map((p) => <PostThumb key={p.id} post={p} onPress={() => onPick(p.id)} />)}
      </View>
      {feed.hasNextPage && <Button small kind="quiet" title="Show more" busy={feed.isFetchingNextPage} style={{ margin: space.l }} onPress={() => feed.fetchNextPage()} />}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  member: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, minHeight: 56 },
  mine: { backgroundColor: color.accentSoft, borderColor: color.accentSoft },
  bubble: { borderRadius: radius.card, borderWidth: 1, borderColor: color.border, paddingHorizontal: space.m, paddingVertical: space.s, backgroundColor: color.surface },
  shared: { width: 170, height: 226, borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.surface, justifyContent: 'flex-end' },
  play: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
