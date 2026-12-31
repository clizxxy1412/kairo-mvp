import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { fromBase64 } from '@/lib/bytes';
import { refresh } from '@/lib/data';
import { useMe } from '@/lib/session';
import { MIN_USERNAME } from '@/lib/username';
import { Avatar, Button, Field, Header, IconButton, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { UsernameField } from '@/ui/UsernameField';
import { space } from '@/ui/theme';

export default function EditProfile() {
  const me = useMe();
  const [name, setName] = useState(me.name);
  const [username, setUsername] = useState(me.username);
  const [bio, setBio] = useState(me.bio);
  const [busy, setBusy] = useState(false);
  const after = () => refresh('me', 'crew', 'posts');

  const changePhoto = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] });
    if (picked.canceled) return;
    setBusy(true);
    try {
      const { uri, width, height } = picked.assets[0];
      const side = Math.min(width, height);
      const image = await ImageManipulator.manipulate(uri)
        .crop({ originX: (width - side) / 2, originY: (height - side) / 2, width: side, height: side })
        .resize({ width: 320 })
        .renderAsync();
      const { base64 } = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
      await api.setAvatar(fromBase64(base64!.replace(/^data:[^,]*,/, '')));
      after();
    } catch (e) {
      toast(e as Error);
    }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    await attempt(() => api.updateProfile({ name: name.trim(), username, bio: bio.trim() }), 'Profile saved.', () => {
      after();
      goBack();
    });
    refresh('username');
    setBusy(false);
  };

  return (
    <>
      <Header title="Edit profile" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l }}>
          <Avatar person={me} size={84} />
          <Button small kind="quiet" title="Change photo" busy={busy} onPress={changePhoto} />
        </View>
        <Field label="Name" value={name} onChangeText={setName} maxLength={40} />
        <UsernameField value={username} onChange={setUsername} current={me.username} />
        <Field label="Bio" value={bio} onChangeText={setBio} maxLength={120} />
        <Button title="Save profile" busy={busy} disabled={!name.trim() || username.length < MIN_USERNAME} onPress={save} />
      </ScrollView>
    </>
  );
}
