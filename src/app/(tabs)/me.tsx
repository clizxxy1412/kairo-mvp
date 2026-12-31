import { router } from 'expo-router';
import { useMe } from '@/lib/session';
import { Button, Header, IconButton } from '@/ui/kit';
import { ProfileView } from '@/ui/ProfileView';
import { invite } from '@/ui/invite';

export default function Me() {
  return (
    <>
      <Header title="Me" right={<IconButton name="settings" label="Settings" onPress={() => router.push('/settings')} />} />
      <ProfileView
        person={useMe()}
        actions={
          <>
            <Button small kind="quiet" icon="edit" title="Edit profile" style={{ flex: 1 }} onPress={() => router.push('/edit-profile')} />
            <Button small kind="quiet" icon="link" title="Invite friends" style={{ flex: 1 }} onPress={invite} />
          </>
        }
      />
    </>
  );
}
