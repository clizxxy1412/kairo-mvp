import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { fromBase64 } from '@/lib/bytes';
import { refresh } from '@/lib/data';
import { useMe } from '@/lib/session';
import { cleanUsername } from '@/lib/username';
import { Avatar, Button, Field, Header, IconButton, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';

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
    setBusy(false);
  };

  return (
    <>
      <Header title="Edit profile" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Avatar person={me} size={84} />
          <Button small kind="quiet" title="Change photo" busy={busy} onPress={changePhoto} />
        </View>
        <Field label="Name" value={name} onChangeText={setName} maxLength={40} />
        <Field label="Username" value={username} onChangeText={(v) => setUsername(cleanUsername(v))} autoCapitalize="none" autoCorrect={false} />
        <Field label="Bio" value={bio} onChangeText={setBio} maxLength={120} />
        <Button title="Save profile" busy={busy} disabled={!name.trim() || username.length < 3} onPress={save} />
      </ScrollView>
    </>
  );
}
