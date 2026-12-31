import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { APP_NAME } from '@/lib/brand';
import { queries, refresh, summary, useMember } from '@/lib/data';
import { clock, dayOf } from '@/lib/dates';
import { draft } from '@/lib/draft';
import { Lapse, pack } from '@/lib/pack';
import { useMe } from '@/lib/session';
import { Capture, type CaptureHandle } from '@/ui/Capture';
import { Flipbook } from '@/ui/Flipbook';
import { Button, Field, Icon, IconButton, OnMedia, Row, Shade, Sheet, T, toast } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { useScreenAwake } from '@/lib/awake';
import { Timer } from '@/ui/PostView';
import { WeekDots } from '@/ui/WeekDots';
import { color, radius, space } from '@/ui/theme';
import { Image } from 'expo-image';
import { toBase64 } from '@/lib/bytes';

const FRAME = { width: 480, quality: 0.6 };
const PHOTO = { width: 1080, quality: 0.8 };

const ASK = "What's your focus?";
const MAX_FOCUS = 60;

type Stage = 'ready' | 'filming' | 'paused' | 'review' | 'posted';

export default function Record() {
  useScreenAwake();
  const { top, bottom } = useSafeAreaInsets();
  const camera = useRef<CaptureHandle>(null);
  const lapse = useRef(new Lapse());
  const photo = useRef<Uint8Array | null>(null);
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
  const [loadedDraft, setLoadedDraft] = useState(false);
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const time = () => run.current.before + (stageRef.current === 'filming' ? (Date.now() - run.current.since) / 1000 : 0);
  const meta = (at: number) => ({ workout: focus.trim(), startedAt: run.current.startedAt, elapsed: at, interval: lapse.current.interval });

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
      photo.current = shot;
      run.current.startedAt = new Date().toISOString();
      return setStage('review');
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
        kind={mode === 'photo' ? 'photo' : 'timelapse'} focus={focus} lapse={lapse.current} photo={photo.current}
        seconds={run.current.before} startedAt={run.current.startedAt}
        onFocus={setFocus}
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
            {stage === 'paused' && <T kind="strong">Paused</T>}
            <View style={s.controls}>
              <Round icon="moon" label="Dim the screen" onPress={() => setDark(true)} />
              <Pressable accessibilityRole="button" accessibilityLabel={stage === 'filming' ? 'Pause' : 'Resume'} onPress={stage === 'filming' ? pause : film} style={s.shutter}>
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
            <Pressable accessibilityRole="button" accessibilityLabel={mode === 'timelapse' ? 'Start filming' : 'Take photo'} disabled={!cameraReady || !loadedDraft} onPress={start} style={({ pressed }) => [s.shutter, (!cameraReady || pressed) && { opacity: 0.6 }]}>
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

function Review({ kind, focus, lapse, photo, seconds, startedAt, onFocus, onDiscard, onBack, onPosted }: {
  kind: 'timelapse' | 'photo'; focus: string; lapse: Lapse; photo: Uint8Array | null; seconds: number; startedAt: string;
  onFocus(text: string): void; onDiscard(): void; onBack(): void; onPosted(): void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState<'friends' | 'private'>('friends');
  const [busy, setBusy] = useState(false);
  const timer = useRef<{ show(i: number): void }>(null);
  const frames = lapse.frames;
  const [preview] = useState(() => (photo ? `data:image/jpeg;base64,${toBase64(photo)}` : ''));

  const post = async () => {
    setBusy(true);
    try {
      await api.createPost({
        kind, workout: focus.trim(), caption: caption.trim(), visibility, duration_s: Math.round(seconds),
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
    <OnMedia>
    <StatusBar style="light" />
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.media }}>
      {kind === 'photo' ? <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
        <Flipbook frames={frames} playing onFrame={(i) => timer.current?.show(i)} />
      )}
      <Shade up style={[s.shade, { top: 0 }]} />
      <Shade style={[s.shade, { bottom: 0, height: 480 }]} />
      <View style={[s.top, { paddingTop: top + space.s }]}>
        <IconButton name="back" label={kind === 'photo' ? 'Retake' : 'Keep filming'} onPress={onBack} size={34} />
        <View style={{ flex: 1 }} />
        <IconButton name="trash" label="Throw it away" onPress={onDiscard} />
      </View>
      <View style={{ flex: 1 }} />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ padding: space.l, paddingBottom: bottom + space.l, gap: space.m }}>
        {kind === 'timelapse' && <Timer ref={timer} frames={frames} total={Math.round(seconds)} />}
        <Field label={ASK} value={focus} onChangeText={onFocus} maxLength={MAX_FOCUS} placeholder="Optional" />
        <Field label="Caption" value={caption} onChangeText={setCaption} maxLength={200} placeholder="How did it go?" />
        <View style={{ flexDirection: 'row', gap: space.s }}>
          {(['friends', 'private'] as const).map((v) => (
            <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: visibility === v }} onPress={() => setVisibility(v)} style={[s.who, visibility === v && { backgroundColor: color.accentSoft, borderColor: color.textPrimary }]}>
              <Icon name={v === 'friends' ? 'crew' : 'lock'} size={20} tint={color.textPrimary} />
              <T kind="strong" tint={color.textPrimary}>{v === 'friends' ? 'Friends' : 'Only me'}</T>
            </Pressable>
          ))}
        </View>
        <Button title="Post" onPress={post} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
    </OnMedia>
  );
}

/** The payoff: today's dot fills in and the streak goes up. */
function Posted() {
  const { top, bottom } = useSafeAreaInsets();
  const member = useMember(useMe().id);
  if (!member) return null;
  const { week, streak } = summary(member);
  return (
    <View style={{ flex: 1, padding: space.xl, paddingTop: top + space.xl, paddingBottom: bottom + space.xl, backgroundColor: color.background }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
        <T kind="display" accessibilityRole="header">{streak > 1 ? `${streak} day streak` : 'Posted'}</T>
        <WeekDots week={week} size={40} />
        <T>{streak > 1 ? 'Come back tomorrow to keep it going.' : 'Post again tomorrow to start a streak.'}</T>
      </View>
      <Button title="Done" onPress={goBack} />
    </View>
  );
}

const s = StyleSheet.create({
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
  who: { flex: 1, flexDirection: 'row', gap: space.s, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface },
});
