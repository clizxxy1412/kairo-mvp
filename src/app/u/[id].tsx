import { useQuery } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useHasDirect, useRelations } from '@/lib/data';
import { useMe } from '@/lib/session';
import { Button, Empty, Failed, Header, IconButton, Loading, Row, Sheet, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt, ReportReasons } from '@/ui/PostMenu';
import { ProfileView } from '@/ui/ProfileView';
import { SwipeBack } from '@/ui/SwipeBack';
import { color, space } from '@/ui/theme';

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const person = useQuery({ queryKey: ['person', id], queryFn: () => api.person(id) });
  const relation = useRelations().data?.[id] ?? 'none';
  const [sheet, setSheet] = useState<'menu' | 'report' | 'block' | null>(null);
  if (id === me.id) return <Redirect href="/me" />;

  const p = person.data;
  const canMessage = useHasDirect();
  const message = async () => {
    try {
      const chat = await api.openDirect(id);
      refresh('chats');
      router.push({ pathname: '/chat/[id]', params: { id: chat } });
    } catch (e) {
      toast(e as Error);
    }
  };
  const after = () => refresh('relations', 'crew', 'posts', 'notices', 'person');
  const add = () => attempt(() => api.addFriend(id), relation === 'incoming' ? `${p!.name} is in your crew.` : 'Request sent.', after);
  const titles = { menu: undefined, report: 'Report this person', block: p ? `Block ${p.name}?` : undefined };

  return (
    <SwipeBack style={{ backgroundColor: color.background }}>
      <Header title="" left={<IconButton name="back" label="Back" onPress={goBack} />} right={p && <IconButton name="more" label="More" onPress={() => setSheet('menu')} />} />
      {person.isPending ? <Loading /> : person.error ? <Failed error={person.error} retry={person.refetch} /> : !p ? <Empty title="Not found" body="This account does not exist any more." /> : (
        <ProfileView
          person={p}
          actions={
            relation === 'friends' ? (canMessage ? <Button small kind="quiet" icon="chat" title="Message" style={{ flex: 1 }} onPress={message} /> : null)
            : relation === 'requested' ? <Button small kind="quiet" title="Request sent" disabled style={{ flex: 1 }} onPress={() => {}} />
            : <Button small icon="addFriend" title={relation === 'incoming' ? 'Accept request' : 'Add to crew'} style={{ flex: 1 }} onPress={add} />
          }
        />
      )}
      {p && (
        <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet ? titles[sheet] : undefined}>
          {sheet === 'menu' && (
            <>
              {(relation === 'friends' || relation === 'requested') && (
                <Row icon="close" title={relation === 'friends' ? 'Remove from crew' : 'Cancel request'} onPress={() => attempt(() => api.removeFriend(id), relation === 'friends' ? `${p.name} is out of your crew.` : 'Request cancelled.', () => {
                  after();
                  setSheet(null);
                })} />
              )}
              <Row icon="flag" title="Report" onPress={() => setSheet('report')} />
              <Row icon="block" danger title={`Block ${p.name}`} onPress={() => setSheet('block')} />
            </>
          )}
          {sheet === 'report' && <ReportReasons target={{ user_id: id }} onDone={() => setSheet(null)} />}
          {sheet === 'block' && (
            <View style={{ padding: space.l, gap: space.m }}>
              <T>You stop being friends and cannot see each other. They are not told.</T>
              <Button kind="danger" title="Block" onPress={() => attempt(() => api.block(id), `${p.name} is blocked.`, () => {
                setSheet(null);
                after();
                goBack();
              })} />
            </View>
          )}
        </Sheet>
      )}
    </SwipeBack>
  );
}
