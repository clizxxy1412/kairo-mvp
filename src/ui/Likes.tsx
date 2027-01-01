import { useQuery } from '@tanstack/react-query';
import { ScrollView } from 'react-native';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import type { Post } from '@/lib/types';
import { Avatar, Empty, Failed, Loading, Row, Sheet, T } from './kit';
import { openPerson } from './nav';
import { space } from './theme';

/** Who gave a post props. The server leaves out anyone blocked, either way round. */
export function Likes({ post, open, onClose }: { post: Post; open: boolean; onClose(): void }) {
  const me = useMe();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['proppers', post.id, post.prop_count], queryFn: () => api.proppers(post.id), enabled: open, staleTime: 0 });
  // On a public post the server only names your own friends.
  const some = post.visibility === 'public' && post.user_id !== me.id;
  return (
    <Sheet open={open} onClose={onClose} title="Props">
      {isPending ? <Loading /> : error && !data ? <Failed error={error} retry={refetch} /> : !data?.length ? <Empty title={some ? 'None of your friends yet' : 'No props yet'} body="Be the first." /> : (
        <ScrollView contentContainerStyle={{ paddingVertical: space.s }}>
          {data.map((p) => (
            <Row key={p.id} left={<Avatar id={p.id} person={p} size={44} />} title={p.id === me.id ? 'You' : p.name} note={`@${p.username}`} onPress={() => {
              onClose();
              openPerson(p.id);
            }} />
          ))}
          {some && <T kind="small" style={{ paddingHorizontal: space.l, paddingTop: space.s }}>On public posts you only see your own friends here.</T>}
        </ScrollView>
      )}
    </Sheet>
  );
}
