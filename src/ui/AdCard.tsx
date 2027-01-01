import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { api } from '@/lib/api';
import { refresh } from '@/lib/data';
import type { Ad } from '@/lib/types';
import { Button, IconButton, Row, Sheet, T, Tag } from './kit';
import { attempt } from './PostMenu';
import { card, space } from './theme';

/** The one place an ad can show. It always says so, and never looks like a friend's post. */
export function AdCard({ ad, active }: { ad: Ad; active: boolean }) {
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (active) api.note('ad_seen');
  }, [active]);
  const visit = () => {
    api.note('ad_tap');
    attempt(() => Linking.openURL(ad.link), '');
  };
  return (
    <View style={[card, { marginHorizontal: space.l, padding: space.l, gap: space.m }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <Tag title="Ad" />
        <T kind="small" numberOfLines={1} style={{ flex: 1 }}>{ad.sponsor}</T>
        <IconButton name="more" label="About this ad" size={24} onPress={() => setSheet(true)} />
      </View>
      <View style={{ gap: space.xs }}>
        <T kind="heading">{ad.title}</T>
        {!!ad.body && <T>{ad.body}</T>}
      </View>
      <Button small kind="quiet" title={`Visit ${ad.sponsor}`} onPress={visit} />
      <Sheet open={sheet} onClose={() => setSheet(false)} title="About this ad">
        <T style={{ paddingHorizontal: space.l, paddingBottom: space.s }}>{ad.sponsor} paid for this. Everyone who sees ads sees the same ones: nothing about you was used to pick it, and nothing about you is sent to them.</T>
        <Row icon="flag" title="Report and hide this ad" onPress={() => attempt(() => api.reportAd(ad.id), 'Reported. You will not see it again.', () => {
          setSheet(false);
          refresh('ads');
        })} />
      </Sheet>
    </View>
  );
}
