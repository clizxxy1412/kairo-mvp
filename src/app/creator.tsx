import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useCreator, usePremium } from '@/lib/data';
import { dateOf } from '@/lib/dates';
import { Button, Empty, Field, Header, IconButton, Loading, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { openPremium } from '@/ui/premium';
import { card, color, space } from '@/ui/theme';

/** Asking for a creator account, and where that stands. */
export default function CreatorPage() {
  const creator = useCreator();
  const premium = usePremium();
  const again = creator?.status === 'declined' && !!creator.again_at && creator.again_at > new Date().toISOString();
  return (
    <>
      <Header title="Creator account" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      {!creator || !premium ? <Loading /> : !creator.on ? <Empty title="Not here yet" body="Creator accounts are not open yet." /> : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, paddingTop: 0, paddingBottom: space.xxl, gap: space.l }}>
          {creator.status === 'pending' ? <State title="We have your request" body="The team reads every one. You will see the answer here." />
            : creator.status === 'approved' ? (
              <State title="You are a creator" body={`When you post a video, or from the three dots on one you posted, you can show it to everyone. It goes in Discover and on your profile, never in your friends' feed. Everything else you post stays with your friends.${premium.active ? '' : ' You need Premium to make new posts public. What is public already stays.'}`}>
                {!premium.active && premium.on && <Button small icon="crown" title="See Premium" onPress={() => openPremium('creator')} />}
              </State>
            ) : creator.status === 'removed' ? <State title="Your creator account is closed" body="Your public posts are only visible to your friends now. The rest of your account works as before." />
            : again ? <State title="Not this time" body={`You can ask again from ${dateOf(creator.again_at!)}.`} />
            : (
              <>
                <T>For people who teach, coach or share training with an audience. With a creator account you can choose, post by post, to show something to everyone in Discover. Your other posts stay with your friends.</T>
                {premium.active ? <Ask /> : (
                  <State title="It comes with Premium" body={premium.on ? 'Get Premium first, then ask for a creator account here.' : 'Premium is not open yet, so this has to wait a little.'}>
                    {premium.on && <Button small icon="crown" title="See Premium" onPress={() => openPremium('creator')} />}
                  </State>
                )}
              </>
            )}
        </ScrollView>
      )}
    </>
  );
}

const State = ({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) => (
  <View style={[card, s.state]}><T kind="heading">{title}</T><T>{body}</T>{children}</View>
);

function Ask() {
  const [about, setAbout] = useState('');
  const [link, setLink] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = link.trim() && !/^https?:\/\//i.test(link.trim()) ? `https://${link.trim()}` : link.trim().replace(/^http:/i, 'https:');
  const send = async () => {
    setBusy(true);
    await attempt(() => api.askCreator(about.trim(), url, adult), 'Sent. The team will take a look.', () => refresh('creator', 'adminCreators'));
    setBusy(false);
  };
  return (
    <>
      <Field label="What do you post about, and who for?" value={about} onChangeText={setAbout} maxLength={300} multiline style={s.about} hint={`${about.length} of 300`} />
      <Field label="Where can we see your work? (optional)" value={link} onChangeText={setLink} maxLength={190} autoCapitalize="none" autoCorrect={false} inputMode="url" hint="Only the team sees this link and what you wrote." />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <T style={{ flex: 1 }}>I am 18 or older, and I will mark every post someone paid me for.</T>
        <Switch accessibilityLabel="I am 18 or older, and I will mark every post someone paid me for" value={adult} onValueChange={setAdult} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />
      </View>
      <Button title="Ask for a creator account" busy={busy} disabled={about.trim().length < 10 || !adult} onPress={send} />
    </>
  );
}

const s = StyleSheet.create({
  state: { padding: space.l, gap: space.m, alignItems: 'flex-start' },
  about: { minHeight: 112, paddingTop: space.m, textAlignVertical: 'top' },
});
