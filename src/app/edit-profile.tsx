import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { api } from '@/lib/api';
import { fromBase64 } from '@/lib/bytes';
import { queries, refresh, usePremium, useSettings } from '@/lib/data';
import { useMe } from '@/lib/session';
import { MIN_USERNAME } from '@/lib/username';
import type { Look } from '@/lib/types';
import { Avatar, Button, Field, Header, Icon, IconButton, Row, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { openPremium } from '@/ui/premium';
import { UsernameField } from '@/ui/UsernameField';
import { color, looks, radius, space } from '@/ui/theme';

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
        <PremiumLook />
        <Button title="Save profile" busy={busy} disabled={!name.trim() || username.length < MIN_USERNAME} onPress={save} />
      </ScrollView>
    </>
  );
}

const LOOKS: [Look, string][] = [['plain', 'Plain'], ['sand', 'Sand'], ['gold', 'Gold'], ['stone', 'Stone'], ['ink', 'Ink']];

/** The colour at the top of the profile, and whether the badge shows. Saved as soon as it is tapped. */
function PremiumLook() {
  const premium = usePremium();
  const settings = useSettings();
  if (!settings?.look || !premium || !(premium.on || premium.active)) return null;
  const save = (change: { look?: Look; show_badge?: boolean }, said: string) =>
    attempt(async () => {
      queries.setQueryData(['settings'], await api.saveSettings(change));
      refresh('marks');
    }, said);
  const now = premium.active ? settings.look : 'plain';
  return (
    <View style={{ gap: space.s }}>
      <T kind="small">Profile color{premium.active ? '' : ', with Premium'}</T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: space.s }}>
        {LOOKS.map(([look, name]) => (
          <Pressable key={look} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: look === now }} style={{ flex: 1, alignItems: 'center', gap: space.xs }}
            onPress={() => (premium.active ? save({ look }, `${name} is on your profile.`) : look !== 'plain' && openPremium('look'))}>
            <View style={{ width: '100%', height: 48, borderRadius: radius.button, borderWidth: look === now ? 2 : 1, borderColor: look === now ? color.textPrimary : color.border, backgroundColor: looks[look] ?? color.surface, alignItems: 'center', justifyContent: 'center' }}>
              {look === now && <Icon name="check" size={20} tint={look === 'ink' ? color.onMedia : undefined} />}
            </View>
            <T kind="tiny">{name}</T>
          </Pressable>
        ))}
      </View>
      {premium.active && (
        <View style={{ marginHorizontal: -space.l }}>
          <Row icon="crown" title="Show my Premium badge" note={settings.show_badge ? 'People see it next to your name' : 'Off. Nobody can see that you have Premium'}
            right={<Switch accessibilityLabel="Show my Premium badge" value={!!settings.show_badge} onValueChange={(on) => save({ show_badge: on }, on ? 'Your badge is showing.' : 'Your badge is hidden.')} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />} />
        </View>
      )}
    </View>
  );
}
