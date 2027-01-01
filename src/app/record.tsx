import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { refresh, useMember, usePremium, useStreak } from '@/lib/data';
import { clock, dayOf, today } from '@/lib/dates';
import { draft } from '@/lib/draft';
import { editWaiting, keep, type Waiting } from '@/lib/outbox';
import { Lapse, pack, unpack } from '@/lib/pack';
import { useMe } from '@/lib/session';
import { weekOf } from '@/lib/stats';
import { store } from '@/lib/store';
import { uuid } from '@/lib/uuid';
import { Capture, type CaptureHandle } from '@/ui/Capture';
import { Flipbook } from '@/ui/Flipbook';
import { Button, Field, Icon, IconButton, OnMedia, Row, Shade, Sheet, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { useScreenAwake } from '@/lib/awake';
import { WeekDots } from '@/ui/WeekDots';
import { color, radius, space } from '@/ui/theme';

const FRAME = { width: 480, quality: 0.6 };
/** Premium films in more detail. These files are about twice as big. */
const SHARP = { width: 720, quality: 0.55 };
const PHOTO = { width: 1080, quality: 0.8 };

const ASK = "What's your focus?";
const MAX_FOCUS = 60;

/** Room for a few clips. */
const LOW_SPACE = 60_000_000;

type Stage = 'ready' | 'filming' | 'paused' | 'saving' | 'saved';

export default function Record() {
  useScreenAwake();
  const me = useMe();
  const { top, bottom } = useSafeAreaInsets();
  const camera = useRef<CaptureHandle>(null);
  const lapse = useRef(new Lapse());
  const frame = useRef(FRAME);
  frame.current = usePremium()?.active ? SHARP : FRAME;
  // Seconds filmed before the current run, and when that run began.
  const run = useRef({ before: 0, since: 0, startedAt: '', busy: false });

  const [stage, setStage] = useState<Stage>('ready');
  const [mode, setMode] = useState<'timelapse' | 'photo'>('timelapse');
  const [focus, setFocus] = useState('');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [cameraReady, setCameraReady] = useState(false);
  const [problem, setProblem] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [dark, setDark] = useState(false);
  const [sheet, setSheet] = useState<'focus' | 'discard' | null>(null);
  const [saved, setSaved] = useState<Waiting | null>(null);
  const [loadedDraft, setLoadedDraft] = useState(false);
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const time = () => run.current.before + (stageRef.current === 'filming' ? (Date.now() - run.current.since) / 1000 : 0);
  const meta = (at: number) => ({ workout: focus.trim(), startedAt: run.current.startedAt, elapsed: at, interval: lapse.current.interval });

  useEffect(() => {
    store.free().then((bytes) => {
      if (bytes !== null && bytes < LOW_SPACE) toast('Your phone is almost full. Free some space so your clips can be saved.');
    }, () => {});
  }, []);

  // Pick up a clip that was cut off by a reload or crash.
  useEffect(() => {
    draft.load().then((d) => {
      if (d && Date.now() - Date.parse(d.startedAt) < 20 * 3600e3) {
        lapse.current = Lapse.restore(d.frames, d.interval);
        run.current.before = d.elapsed;
        run.current.startedAt = d.startedAt;
        setFocus(d.workout);
        setElapsed(d.elapsed);
        setStage('paused');
      } else if (d) draft.clear();
      setLoadedDraft(true);
    });
    return () => {
      api.setLive(null).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (stage !== 'filming') return;
    const timer = setInterval(async () => {
      const at = time();
      setElapsed(at);
      if (run.current.busy || !lapse.current.due(at)) return;
      run.current.busy = true;
      try {
        const jpeg = await camera.current?.grab(frame.current);
        if (jpeg && stageRef.current === 'filming') {
          const frame = { t: at, jpeg };
          const dropped = lapse.current.add(frame);
          draft.save(meta(at), frame, dropped);
        }
      } catch (e) {
        console.warn('Missed a frame', e);
      }
      run.current.busy = false;
    }, 250);
    return () => clearInterval(timer);
  }, [stage, focus]);

  // Leaving the app stops the clock; coming back starts it again.
  const away = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && stageRef.current === 'filming') {
        away.current = true;
        pause();
      } else if (state === 'active' && away.current) {
        away.current = false;
        film();
      }
    });
    return () => sub.remove();
  }, []);

  const film = () => {
    run.current.since = Date.now();
    setStage('filming');
  };
  const pause = () => {
    run.current.before = time();
    setElapsed(run.current.before);
    setStage('paused');
  };
  const start = async () => {
    if (mode === 'photo') {
      const shot = await camera.current?.grab(PHOTO).catch(() => null);
      if (!shot) return toast('That photo did not save. Try again.');
      run.current.startedAt = new Date().toISOString();
      return save('photo', shot, shot);
    }
    run.current.startedAt = new Date().toISOString();
    api.setLive(focus.trim()).catch(() => {});
    film();
  };
  const finish = () => {
    pause();
    if (!lapse.current.frames.length) return toast('Film for a second first.');
    api.setLive(null).then(() => refresh('crew')).catch(() => {});
    setDark(false);
    const { frames } = lapse.current;
    save('timelapse', pack(frames), frames[Math.floor(frames.length / 2)].jpeg);
  };
  /** Puts the clip on the phone first. The draft is cleared only after that worked. */
  const save = async (kind: Waiting['kind'], media: Uint8Array, cover: Uint8Array) => {
    setStage('saving');
    const { startedAt, before } = run.current;
    const clip: Waiting = {
      id: uuid(), user_id: me.id, kind, media, cover, focus: focus.trim(), duration_s: Math.min(86400, Math.round(before)),
      local_date: dayOf(new Date(startedAt)), recorded_at: startedAt,
    };
    try {
      await keep(clip);
      draft.clear();
      setSaved(clip);
      setStage('saved');
    } catch (e) {
      toast(e as Error);
      setStage(kind === 'photo' ? 'ready' : 'paused');
    }
  };
  const again = () => {
    lapse.current = new Lapse();
    run.current = { before: 0, since: 0, startedAt: '', busy: false };
    setElapsed(0);
    setFocus('');
    setSaved(null);
    setCameraReady(false);
    setStage('ready');
  };
  const discard = () => {
    draft.clear();
    goBack();
  };
  const close = () => {
    if (stage === 'ready') goBack();
    else setSheet('discard');
  };

  if (stage === 'saved' && saved) return <Saved key={saved.id} clip={saved} onAgain={again} />;

  const live = stage === 'filming' || stage === 'paused' || (stage === 'saving' && mode === 'timelapse');
  return (
    <OnMedia>
    <StatusBar style="light" />
    <View style={{ flex: 1, backgroundColor: color.media }}>
      <Capture
        ref={camera} facing={facing}
        onReady={() => {
          setCameraReady(true);
          setProblem('');
        }}
        onError={setProblem}
      />
      <Shade up style={[s.shade, { top: 0 }]} />
      <Shade style={[s.shade, { bottom: 0 }]} />

      <View style={[s.top, { paddingTop: top + space.s }]}>
        <IconButton name="close" label="Close" onPress={close} size={30} />
        <Pressable accessibilityRole="button" accessibilityLabel={focus ? `Focus: ${focus}. Change` : ASK} onPress={() => setSheet('focus')} style={s.focus}>
          <T kind="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{focus || ASK}</T>
          <Icon name="edit" size={18} />
        </Pressable>
        <IconButton name="flip" label="Switch camera" onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} size={28} />
      </View>

      {!!problem && (
        <View style={s.problem}>
          <T kind="title" style={{ textAlign: 'center' }}>{APP_NAME} needs the camera</T>
          <T style={{ textAlign: 'center' }}>{problem}</T>
        </View>
      )}

      <View style={[s.bottom, { paddingBottom: bottom + space.xl }]}>
        {live ? (
          <>
            <T kind="clock">{clock(elapsed)}</T>
            {stage !== 'filming' && <T kind="strong">{stage === 'saving' ? 'Saving' : 'Paused'}</T>}
            <View style={s.controls}>
              <Round icon="moon" label="Dim the screen" onPress={() => setDark(true)} />
              <Pressable accessibilityRole="button" accessibilityLabel={stage === 'filming' ? 'Pause' : 'Resume'} disabled={stage === 'saving'} onPress={stage === 'filming' ? pause : film} style={s.shutter}>
                <Icon name={stage === 'filming' ? 'pause' : 'play'} size={40} tint={color.textPrimary} filled />
              </Pressable>
              <Round icon="check" label="Finish clip" onPress={finish} />
            </View>
          </>
        ) : (
          <>
            <T style={{ textAlign: 'center' }}>
              {mode === 'timelapse' ? 'Prop your phone up and get to work. An hour becomes about ten seconds.' : 'One photo keeps your streak going.'}
            </T>
            <Pressable accessibilityRole="button" accessibilityLabel={mode === 'timelapse' ? 'Start filming' : 'Take photo'} disabled={!cameraReady || !loadedDraft || stage === 'saving'} onPress={start} style={({ pressed }) => [s.shutter, (!cameraReady || pressed) && { opacity: 0.6 }]}>
              {mode === 'timelapse' ? <View style={s.shutterHub} /> : <Icon name="camera" size={32} tint={color.textPrimary} />}
            </Pressable>
            <View style={{ flexDirection: 'row' }}>
              {(['timelapse', 'photo'] as const).map((m) => (
                <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} onPress={() => setMode(m)} style={s.mode}>
                  <T kind="heading" dim={mode !== m} style={mode === m && { textDecorationLine: 'underline' }}>{m === 'timelapse' ? 'Timelapse' : 'Photo'}</T>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>

      {dark && (
        <Pressable accessibilityRole="button" accessibilityLabel="Wake the screen" onPress={() => setDark(false)} style={s.dark}>
          <T kind="clock" dim>{clock(elapsed)}</T>
          <T kind="small" dim>{stage === 'filming' ? 'Still filming. Tap to wake.' : 'Paused. Tap to wake.'}</T>
        </Pressable>
      )}

      <Sheet open={sheet === 'focus'} onClose={() => setSheet(null)} title={ASK}>
        <View style={{ padding: space.l, gap: space.l }}>
          <Field label="Focus" value={focus} onChangeText={setFocus} maxLength={MAX_FOCUS} placeholder="Optional" autoFocus onSubmitEditing={() => setSheet(null)} />
          <Button title="Done" onPress={() => setSheet(null)} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'discard'} onClose={() => setSheet(null)} title="Leave this clip?">
        <Row icon="check" title="Finish and save it" onPress={() => {
          setSheet(null);
          finish();
        }} />
        <Row icon="trash" danger title="Throw it away" onPress={() => {
          setSheet(null);
          discard();
        }} />
      </Sheet>
    </View>
    </OnMedia>
  );
}

function Round({ icon, label, onPress }: { icon: 'moon' | 'check'; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={28} />
    </Pressable>
  );
}

/** The clip is already safe here. What is left is optional. */
function Saved({ clip, onAgain }: { clip: Waiting; onAgain(): void }) {
  const { top, bottom } = useSafeAreaInsets();
  const member = useMember(useMe().id);
  const streak = useStreak();
  const [focus, setFocus] = useState(clip.focus);
  const [frames] = useState(() => (clip.kind === 'photo' ? [{ t: 0, jpeg: clip.media }] : unpack(clip.media.slice().buffer as ArrayBuffer)));
  const saved = useRef(clip.focus);
  const keepFocus = async () => {
    const text = focus.trim();
    if (text === saved.current) return;
    saved.current = text;
    if (!(await editWaiting(clip.id, { focus: text }))) await api.setFocus(clip.id, text);
    refresh('clips');
  };
  const leave = async (go: () => void) => {
    try {
      await keepFocus();
      go();
    } catch (e) {
      saved.current = clip.focus;
      toast(e as Error);
    }
  };
  // The upload may not be done yet, but today counts from now.
  const week = weekOf({ trained: [...(member?.trained ?? []), clip.local_date] }, today());
  const alive = member?.trained.includes(clip.local_date);
  const current = (streak?.current ?? 0) + (alive ? 0 : 1);

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ backgroundColor: color.background }} contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: top + space.xl, paddingBottom: bottom + space.xl, gap: space.xl }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
        <View style={s.preview}><Flipbook frames={frames} playing /></View>
        <View style={{ gap: space.xs }}>
          <T kind="title" accessibilityRole="header" style={{ textAlign: 'center' }}>Saved to {clip.local_date === today() ? 'today' : 'yesterday'}</T>
          <T style={{ textAlign: 'center' }}>{current > 1 ? `${current} day streak. ` : ''}Your clips become one video, and you choose when to post it.</T>
        </View>
        <WeekDots week={week} />
        <Field label={ASK} value={focus} onChangeText={setFocus} maxLength={MAX_FOCUS} placeholder="Optional" onSubmitEditing={() => keepFocus().catch(toast)} />
      </View>
      <View style={{ gap: space.s }}>
        <Button title="Done" onPress={() => leave(goBack)} />
        <Button kind="quiet" title="Review and post" onPress={() => leave(() => router.replace({ pathname: '/day/[date]', params: { date: clip.local_date } }))} />
        <Button kind="quiet" title="Record another" onPress={() => leave(onAgain)} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  preview: { alignSelf: 'center', width: 162, height: 288, borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.media },
  shade: { position: 'absolute', left: 0, right: 0, height: 220 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.s },
  focus: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44, paddingHorizontal: space.m, borderRadius: radius.button, backgroundColor: color.onMediaFill },
  problem: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.s, pointerEvents: 'none' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: space.l, paddingHorizontal: space.xl },
  controls: { flexDirection: 'row', alignItems: 'center', gap: space.xxl },
  shutter: { width: 84, height: 84, borderRadius: radius.round, borderWidth: 4, borderColor: color.onMedia, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  shutterHub: { width: 22, height: 22, borderRadius: radius.round, backgroundColor: color.onMedia },
  round: { width: 58, height: 58, borderRadius: radius.round, backgroundColor: color.onMediaFill, alignItems: 'center', justifyContent: 'center' },
  mode: { paddingHorizontal: space.m, minHeight: 44, justifyContent: 'center' },
  dark: { ...StyleSheet.absoluteFill, backgroundColor: color.media, alignItems: 'center', justifyContent: 'center', gap: space.s },
});
