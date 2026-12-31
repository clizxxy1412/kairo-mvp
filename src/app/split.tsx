import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { api } from '@/lib/api';
import { refresh, useMember } from '@/lib/data';
import { today } from '@/lib/dates';
import { cleanDays } from '@/lib/workouts';
import { useMe } from '@/lib/session';
import { Button, Header, IconButton, Loading, T, toast } from '@/ui/kit';
import { SplitEditor, type Days } from '@/ui/SplitEditor';
import { goBack } from '@/ui/nav';
import { space } from '@/ui/theme';

export default function EditSplit() {
  const member = useMember(useMe().id);
  const latest = member?.splits[member.splits.length - 1]?.days;
  const [edited, setDays] = useState<Days | null>(null);
  const [busy, setBusy] = useState(false);
  const days = edited ?? latest;

  const save = async () => {
    setBusy(true);
    try {
      const from = await api.saveSplit(cleanDays(days!));
      refresh('crew');
      toast(from > today() ? 'Split saved. It starts tomorrow.' : 'Split saved.');
      router.back();
    } catch (e) {
      toast(e as Error);
    }
    setBusy(false);
  };

  return (
    <>
      <Header title="Your split" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      {!days ? <Loading /> : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l }}>
          <T>Changes start tomorrow. Today's plan stays as it is.</T>
          <SplitEditor days={days} onChange={setDays} />
          <Button title="Save split" onPress={save} busy={busy} disabled={!edited || !cleanDays(days).some(Boolean)} />
        </ScrollView>
      )}
    </>
  );
}
