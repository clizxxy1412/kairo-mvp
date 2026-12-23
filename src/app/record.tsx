import { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { queries, refresh, summary, useMember } from '@/lib/data';
import { clock, dayOf, today } from '@/lib/dates';
import { draft } from '@/lib/draft';
import { Lapse, pack } from '@/lib/pack';
import { useMe } from '@/lib/session';
import { planFor } from '@/lib/stats';
import type { Member } from '@/lib/types';
import { colorOf } from '@/lib/workouts';
import { Barbell } from '@/ui/Barbell';
import { Capture, type CaptureHandle } from '@/ui/Capture';
import { Flipbook } from '@/ui/Flipbook';
import { Button, Field, Icon, IconButton, Row, Shade, Sheet, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { useScreenAwake } from '@/lib/awake';
import { Timer } from '@/ui/PostView';
import { WorkoutChips } from '@/ui/SplitEditor';
import { color, plate } from '@/ui/theme';
import { Image } from 'expo-image';
import { toBase64 } from '@/lib/bytes';

const FRAME = { width: 480, quality: 0.6 };
const PHOTO = { width: 1080, quality: 0.8 };

type Stage = 'ready' | 'filming' | 'paused' | 'review' | 'posted';

export default function Record() {
  useScreenAwake();
  const { top, bottom } = useSafeAreaInsets();
  const me = useMember(useMe().id);
  const plan = me && planFor(me.splits, today());
  const camera = useRef<CaptureHandle>(null);
  const lapse = useRef(new Lapse());
  const photo = useRef<Uint8Array | null>(null);
  // Seconds filmed before the current run, and when that run began.
  const run = useRef({ before: 0, since: 0, startedAt: '', busy: false });

  const [stage, setStage] = useState<Stage>('ready');
  const [mode, setMode] = useState<'timelapse' | 'photo'>('timelapse');
  const [picked, setPicked] = useState<string | null>(null);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [cameraReady, setCameraReady] = useState(false);
  const [problem, setProblem] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [dark, setDark] = useState(false);
  const [sheet, setSheet] = useState<'workout' | 'discard' | null>(null);
  const [loadedDraft, setLoadedDraft] = useState(false);
  const workout = picked ?? plan ?? 'Full body';
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const time = () => run.current.before + (stageRef.current === 'filming' ? (Date.now() - run.current.since) / 1000 : 0);
  const meta = (at: number) => ({ workout, startedAt: run.current.startedAt, elapsed: at, interval: lapse.current.interval });

  // Pick up a workout that was cut off by a reload or crash.
  useEffect(() => {
    draft.load().then((d) => {
      if (d && Date.now() - Date.parse(d.startedAt) < 20 * 3600e3) {
        lapse.current = Lapse.restore(d.frames, d.interval);
        run.current.before = d.elapsed;
        run.current.startedAt = d.startedAt;
        setPicked(d.workout);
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
        const jpeg = await camera.current?.grab(FRAME);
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
  }, [stage, workout]);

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
      photo.current = shot;
      run.current.startedAt = new Date().toISOString();
      return setStage('review');
    }
    run.current.startedAt = new Date().toISOString();
    api.setLive(workout).catch(() => {});
    film();
  };
  const finish = () => {
    pause();
    if (!lapse.current.frames.length) return toast('Film for a second first.');
    api.setLive(null).then(() => refresh('crew')).catch(() => {});
    setDark(false);
    setStage('review');
  };
  const discard = () => {
    draft.clear();
    goBack();
  };
  const close = () => {
    if (stage === 'ready') goBack();
    else setSheet('discard');
  };

  if (stage === 'posted') return <Posted />;
  if (stage === 'review')
    return (
      <Review
        kind={mode === 'photo' ? 'photo' : 'timelapse'} workout={workout} lapse={lapse.current} photo={photo.current}
        seconds={run.current.before} startedAt={run.current.startedAt}
        onPickWorkout={setPicked}
        onDiscard={discard}
        onBack={() => setStage(mode === 'photo' ? 'ready' : 'paused')}
        onPosted={() => {
          draft.clear();
          setStage('posted');
        }}
      />
    );

  const live = stage === 'filming' || stage === 'paused';
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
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

      <View style={[s.top, { paddingTop: top + 8 }]}>
        <IconButton name="close" label="Close" onPress={close} size={30} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Workout: ${workout}. Change`} onPress={() => setSheet('workout')} style={s.workout}>
          <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: colorOf(workout) }} />
          <T kind="heading">{workout}</T>
        </Pressable>
        <IconButton name="flip" label="Switch camera" onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} size={28} />
      </View>

      {!!problem && (
        <View style={s.problem}>
          <T kind="title" style={{ textAlign: 'center' }}>Kairo needs the camera</T>
          <T style={{ textAlign: 'center' }}>{problem}</T>
        </View>
      )}

      <View style={[s.bottom, { paddingBottom: bottom + 24 }]}>
        {live ? (
          <>
            <T kind="display" style={s.time}>{clock(elapsed)}</T>
            {stage === 'paused' && <T kind="strong">Paused</T>}
            <View style={s.controls}>
              <Round icon="moon" label="Dim the screen" onPress={() => setDark(true)} />
              <Pressable accessibilityRole="button" accessibilityLabel={stage === 'filming' ? 'Pause' : 'Resume'} onPress={stage === 'filming' ? pause : film} style={s.shutter}>
                <Icon name={stage === 'filming' ? 'pause' : 'play'} size={40} tint={color.black} />
              </Pressable>
              <Round icon="check" label="Finish workout" onPress={finish} />
            </View>
          </>
        ) : (
          <>
            <T style={{ textAlign: 'center' }}>
              {mode === 'timelapse' ? 'Prop your phone up and train. An hour becomes about ten seconds.' : 'One photo from the gym counts as a check-in.'}
            </T>
            <Pressable accessibilityRole="button" accessibilityLabel={mode === 'timelapse' ? 'Start filming' : 'Take photo'} disabled={!cameraReady || !loadedDraft} onPress={start} style={({ pressed }) => [s.shutter, { backgroundColor: mode === 'timelapse' ? plate.red : plate.white }, (!cameraReady || pressed) && { opacity: 0.6 }]}>
              <View style={s.shutterRing}><View style={s.shutterHub} /></View>
            </Pressable>
            <View style={{ flexDirection: 'row' }}>
              {(['timelapse', 'photo'] as const).map((m) => (
                <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} onPress={() => setMode(m)} style={s.mode}>
                  <T kind="heading" dim={mode !== m}>{m === 'timelapse' ? 'Timelapse' : 'Photo'}</T>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>

      {dark && (
        <Pressable accessibilityRole="button" accessibilityLabel="Wake the screen" onPress={() => setDark(false)} style={s.dark}>
          <T kind="display" tint="#6B7178" style={s.time}>{clock(elapsed)}</T>
          <T kind="small" tint="#6B7178">{stage === 'filming' ? 'Still filming. Tap to wake.' : 'Paused. Tap to wake.'}</T>
        </Pressable>
      )}

      <Sheet open={sheet === 'workout'} onClose={() => setSheet(null)} title="What are you training?">
        <View style={{ padding: 16 }}>
          <WorkoutChips value={workout} onPick={(w) => {
            setPicked(w);
            setSheet(null);
          }} />
        </View>
      </Sheet>
      <Sheet open={sheet === 'discard'} onClose={() => setSheet(null)} title="Leave this workout?">
        <Row icon="check" title="Finish and post it" onPress={() => {
          setSheet(null);
          finish();
        }} />
        <Row icon="trash" danger title="Throw it away" onPress={() => {
          setSheet(null);
          discard();
        }} />
      </Sheet>
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: 'moon' | 'check'; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={28} />
    </Pressable>
  );
}

function Review({ kind, workout, lapse, photo, seconds, startedAt, onPickWorkout, onDiscard, onBack, onPosted }: {
  kind: 'timelapse' | 'photo'; workout: string; lapse: Lapse; photo: Uint8Array | null; seconds: number; startedAt: string;
  onPickWorkout(w: string): void; onDiscard(): void; onBack(): void; onPosted(): void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState<'friends' | 'private'>('friends');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<{ show(i: number): void }>(null);
  const frames = lapse.frames;
  const [preview] = useState(() => (photo ? `data:image/jpeg;base64,${toBase64(photo)}` : ''));

  const post = async () => {
    setBusy(true);
    try {
      await api.createPost({
        kind, workout, caption: caption.trim(), visibility, duration_s: Math.round(seconds),
        media: kind === 'photo' ? photo! : pack(frames),
        cover: kind === 'photo' ? photo! : frames[Math.floor(frames.length / 2)].jpeg,
        local_date: dayOf(new Date(startedAt)),
      });
      await queries.invalidateQueries({ queryKey: ['crew'] });
      refresh('posts');
      onPosted();
    } catch (e) {
      toast(e as Error);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.black }}>
      {kind === 'photo' ? <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
        <Flipbook frames={frames} playing onFrame={(i) => timer.current?.show(i)} />
      )}
      <Shade up style={[s.shade, { top: 0 }]} />
      <Shade style={[s.shade, { bottom: 0, height: 480 }]} />
      <View style={[s.top, { paddingTop: top + 8 }]}>
        <IconButton name="back" label={kind === 'photo' ? 'Retake' : 'Keep filming'} onPress={onBack} size={34} />
        <View style={{ flex: 1 }} />
        <IconButton name="trash" label="Throw it away" onPress={onDiscard} />
      </View>
      <View style={{ flex: 1 }} />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16, paddingBottom: bottom + 16, gap: 14 }}>
        {kind === 'timelapse' && <Timer ref={timer} frames={frames} total={Math.round(seconds)} />}
        <Pressable accessibilityRole="button" accessibilityLabel={`Workout: ${workout}. Change`} onPress={() => setPicking(!picking)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: colorOf(workout) }} />
          <T kind="heading">{workout}</T>
          <Icon name="edit" size={18} tint={color.steel} />
        </Pressable>
        {picking && <WorkoutChips value={workout} onPick={(w) => {
          onPickWorkout(w);
          setPicking(false);
        }} />}
        <Field label="Caption" value={caption} onChangeText={setCaption} maxLength={200} placeholder="How did it go?" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['friends', 'private'] as const).map((v) => (
            <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: visibility === v }} onPress={() => setVisibility(v)} style={[s.who, visibility === v && { borderColor: color.chalk }]}>
              <Icon name={v === 'friends' ? 'crew' : 'lock'} size={20} />
              <T kind="strong">{v === 'friends' ? 'Friends' : 'Only me'}</T>
            </Pressable>
          ))}
        </View>
        <Button title="Post workout" onPress={post} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** The payoff: the plate you just earned slides onto your bar. */
function Posted() {
  const { top, bottom } = useSafeAreaInsets();
  const member = useMember(useMe().id) as Member | undefined;
  if (!member) return null;
  const { week, streak } = summary(member);
  const left = week.target - week.done;
  return (
    <View style={{ flex: 1, padding: 24, paddingTop: top + 24, paddingBottom: bottom + 24, backgroundColor: color.black }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 24 }}>
        <View style={{ marginLeft: -24 }}><Barbell week={week} height={120} slam /></View>
        <T kind="display" accessibilityRole="header">
          {left > 0 ? `${week.done} of ${week.target} this week` : week.target ? 'Week complete' : 'Workout posted'}
        </T>
        <T dim>
          {left > 0 ? `${left} more to keep your word.` : 'You did what you said you would.'}
          {streak > 1 ? ` That is ${streak} workouts in a row.` : ''}
        </T>
      </View>
      <Button title="Done" onPress={goBack} />
    </View>
  );
}

const s = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, height: 220 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  workout: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 6, backgroundColor: '#00000080' },
  problem: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10, pointerEvents: 'none' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 16, paddingHorizontal: 24 },
  time: { fontSize: 88, lineHeight: 88, fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 32 },
  shutter: { width: 84, height: 84, borderRadius: 42, backgroundColor: color.chalk, alignItems: 'center', justifyContent: 'center' },
  shutterRing: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: '#00000055', alignItems: 'center', justifyContent: 'center' },
  shutterHub: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.black },
  round: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#1A1B1DE0', alignItems: 'center', justifyContent: 'center' },
  mode: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  dark: { ...StyleSheet.absoluteFill, backgroundColor: color.black, alignItems: 'center', justifyContent: 'center', gap: 8 },
  who: { flex: 1, flexDirection: 'row', gap: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1.5, borderColor: color.knurl, backgroundColor: '#1A1B1DE0' },
});
