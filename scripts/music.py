"""Makes the starter tracks in public/music from scratch: every note and drum is
computed here, so the team owns them and may use them in the app and in exports.
Needs numpy and ffmpeg. Run: python3 scripts/music.py"""
import subprocess
import sys
import numpy as np

SR = 44100
rng = np.random.default_rng(7)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)


def lowpass(x, cut):
    f = np.fft.rfft(x)
    w = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(f / np.sqrt(1 + (w / cut) ** 6), len(x))


def highpass(x, cut):
    return x - lowpass(x, cut)


def env(n, attack, decay):
    t = np.arange(n) / SR
    return np.minimum(1, t / attack) * np.exp(-t / decay)


def tone(note, sec, voices, attack, decay, cut, detune=0.0):
    n = int(sec * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for d in ([-detune, detune] if detune else [0]):
        f = hz(note) * (1 + d)
        out += sum(a * np.sin(2 * np.pi * f * k * t + k) for k, a in voices if f * k < SR / 2.2)
    fade = np.minimum(1, (n - np.arange(n)) / (0.02 * SR))
    return lowpass(out * env(n, attack, decay) * fade, cut)


SAW = [(k, 1 / k) for k in range(1, 12)]
ROUND = [(1, 1), (2, 0.35), (3, 0.1)]
KEYS = [(1, 1), (2, 0.5), (3, 0.12), (4, 0.2), (7, 0.05)]


def kick(deep=1.0):
    t = np.arange(int(0.32 * SR)) / SR
    return np.sin(2 * np.pi * (48 * t + 9 * deep * (1 - np.exp(-t * 28)))) * np.exp(-t * 11) * 1.1


def snare():
    n = int(0.2 * SR)
    t = np.arange(n) / SR
    return highpass(rng.standard_normal(n), 1200) * np.exp(-t * 24) * 0.4 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.4


def hat(decay=60):
    n = int(0.12 * SR)
    return highpass(rng.standard_normal(n), 7000) * np.exp(-np.arange(n) / SR * decay) * 0.25


class Track:
    def __init__(self, bpm, bars):
        self.step = 60 / bpm / 4  # a sixteenth
        self.n = int(round(bars * 16 * self.step * SR))
        self.out = np.zeros((2, self.n))
        self.duck = np.ones(self.n)

    def put(self, step, sound, gain=1.0, pan=0.0, bus=None):
        """Adds a sound, wrapping its tail to the start so the track loops cleanly."""
        at = (int(step * self.step * SR) + np.arange(len(sound))) % self.n
        for side, g in enumerate((1 - max(0, pan), 1 + min(0, pan))):
            np.add.at((self.out if bus is None else bus)[side], at, sound * gain * g)

    def drums(self, bars, kicks, snares, hats, swing=0.0, deep=1.0, gain=1.0):
        for b in bars:
            for s in kicks:
                self.put(b * 16 + s, kick(deep), 0.85 * gain)
            for s in snares:
                self.put(b * 16 + s, snare(), 0.7 * gain)
            for s in hats:
                self.put(b * 16 + s + (swing if s % 4 == 2 else 0), hat(25 if s % 8 == 6 else 60), 0.5 * gain * rng.uniform(0.7, 1), pan=0.25)

    def save(self, name, echo=0.25):
        wet = np.roll(self.out[::-1], int(3 * self.step * SR), axis=1)
        mix = self.out + echo * np.array([lowpass(w, 3000) for w in wet])
        mix = np.tanh(mix / np.abs(mix).max() * 1.6)
        mix = mix / np.abs(mix).max() * 0.85
        pcm = (mix.T * 32767).astype('<i2').tobytes()
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '112k', f'public/music/{name}.mp3'], input=pcm, check=True)
        print(name, round(self.n / SR, 2))


def first_light():  # calm, slow keys
    t = Track(76, 12)
    chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 66]]
    for b in range(12):
        c = chords[b % 4]
        for i, n in enumerate(c):
            t.put(b * 16 + i * 0.35, tone(n, 3.2, KEYS, 0.01, 1.3, 2200), 0.22, pan=(i - 1.5) / 4)
        for s, i in ((6, 2), (10, 3), (13, 1)):
            t.put(b * 16 + s, tone(c[i] + 12, 1.2, KEYS, 0.01, 0.5, 2600), 0.12, pan=-0.3)
        t.put(b * 16, tone(c[0] - 12, 2.8, ROUND, 0.03, 1.6, 500), 0.4)
    t.drums(range(4, 12), (0, 7, 10), (4, 12), range(0, 16, 2), swing=0.35, gain=0.55)
    t.save('first-light', 0.35)


def warm_up():  # four on the floor
    t = Track(120, 20)
    chords = [[57, 60, 64], [60, 64, 67], [55, 59, 62], [62, 65, 69]]
    for b in range(20):
        c = chords[b % 4]
        for s in (2, 6, 9, 14):
            for i, n in enumerate(c):
                t.put(b * 16 + s, tone(n + 12, 0.35, SAW, 0.005, 0.14, 1400 + 120 * b, 0.004), 0.09, pan=(i - 1) / 2)
        for s in (2, 6, 10, 14):
            t.put(b * 16 + s, tone(c[0] - 24, 0.22, SAW, 0.005, 0.2, 420), 0.42)
    t.drums(range(2, 20), (0, 4, 8, 12), (4, 12), range(2, 16, 4), gain=0.9)
    t.save('warm-up', 0.2)


def heavy_set():  # half time, low end
    t = Track(140, 24)
    bass = [33, 33, 36, 31]
    for b in range(24):
        n = bass[b // 2 % 4]
        for s, d in ((0, 0.9), (7, 0.4), (10, 0.7)) if b % 2 == 0 else ((0, 0.9), (6, 0.4), (11, 0.5)):
            t.put(b * 16 + s, np.tanh(tone(n, d, ROUND, 0.004, 0.5, 400) * 2.2), 0.42)
        if b >= 4:
            for s, i in ((0, 12), (3, 15), (6, 19), (11, 15), (14, 14)):
                t.put(b * 16 + s, tone(n + 24 + i, 0.5, ROUND, 0.004, 0.22, 2600), 0.13, pan=0.35 if s % 2 else -0.35)
    t.drums(range(2, 24), (0, 6, 10), (8,), (0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15), deep=1.5)
    t.save('heavy-set', 0.22)


def last_rep():  # driving arpeggio
    t = Track(128, 22)
    chords = [[52, 59, 64, 67], [48, 55, 60, 64], [55, 59, 62, 67], [50, 57, 62, 66]]
    for b in range(22):
        c = chords[b % 4]
        for s in range(16):
            t.put(b * 16 + s, tone(c[(s * 3) % 4] + 12, 0.24, SAW, 0.004, 0.11, 900 + 2200 * (0.5 - 0.5 * np.cos(2 * np.pi * b / 11)), 0.003), 0.15, pan=0.4 * np.sin(s))
        for s in range(0, 16, 2):
            t.put(b * 16 + s, tone(c[0] - 12, 0.18, SAW, 0.004, 0.16, 380), 0.34)
        for n in c[1:]:
            t.put(b * 16, tone(n, 1.9, SAW, 0.25, 1.4, 900, 0.005), 0.05)
    t.drums(range(2, 22), (0, 4, 8, 12), (4, 12), range(2, 16, 4))
    t.save('last-rep', 0.22)


def cool_down():  # slow pads, no drums
    t = Track(66, 10)
    chords = [[53, 57, 60, 64], [50, 57, 60, 65], [55, 58, 62, 65], [48, 55, 58, 64]]
    for b in range(10):
        c = chords[b % 4]
        for i, n in enumerate(c):
            t.put(b * 16, tone(n, 4.6, SAW, 1.1, 3.0, 750, 0.004), 0.08, pan=(i - 1.5) / 3)
        t.put(b * 16, tone(c[0] - 12, 3.6, ROUND, 0.2, 2.2, 400), 0.32)
        for s, i in ((4, 3), (9, 1), (12, 2)):
            t.put(b * 16 + s, tone(c[i] + 24, 2.2, [(1, 1), (3, 0.08)], 0.01, 0.8, 4000), 0.07, pan=0.5 if s == 9 else -0.4)
    t.save('cool-down', 0.45)


def night_drive():  # steady pulse, minor
    t = Track(100, 16)
    chords = [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64]]
    for b in range(16):
        c = chords[b % 4]
        for s in range(0, 16, 2):
            t.put(b * 16 + s, tone(c[0] - 12, 0.26, SAW, 0.005, 0.2, 360 + 20 * b), 0.36)
        for n in c[1:]:
            t.put(b * 16, tone(n, 2.3, SAW, 0.3, 1.8, 800, 0.005), 0.06)
        for s, i in ((0, 3), (3, 2), (6, 1), (10, 2), (12, 3)):
            t.put(b * 16 + s, tone(c[i] + 12, 0.5, SAW, 0.005, 0.22, 1900, 0.004), 0.09, pan=0.4 if s % 4 else -0.4)
    t.drums(range(2, 16), (0, 8), (4, 12), range(0, 16, 2), gain=0.85)
    t.save('night-drive', 0.35)


def sled_push():  # double time, distorted bass
    t = Track(150, 24)
    bass = [31, 31, 34, 29]
    for b in range(24):
        n = bass[b // 2 % 4]
        for s in (0, 3, 6, 8, 11, 14):
            t.put(b * 16 + s, np.tanh(tone(n + (12 if s in (6, 14) else 0), 0.3, SAW, 0.004, 0.18, 520) * 3), 0.3)
        if b >= 4:
            for s, i in ((0, 0), (4, 3), (8, 7), (12, 10 if b % 2 else 5)):
                t.put(b * 16 + s, tone(n + 36 + i, 0.3, SAW, 0.004, 0.13, 2000, 0.004), 0.1, pan=0.3 if s % 8 else -0.3)
    t.drums(range(1, 24), (0, 3, 8, 11), (4, 12), range(0, 16), deep=1.4)
    t.save('sled-push', 0.15)


def golden_hour():  # warm chords, light swing
    t = Track(88, 14)
    chords = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]]
    for b in range(14):
        c = chords[b % 4]
        for s, g in ((0, 0.2), (6, 0.12), (11, 0.14)):
            for i, n in enumerate(c):
                t.put(b * 16 + s + i * 0.15, tone(n + 12, 1.4, KEYS, 0.008, 0.6, 2400), g, pan=(i - 1.5) / 4)
        for s, d in ((0, 0), (7, 7), (10, 0), (14, 5)):
            t.put(b * 16 + s, tone(c[0] - 12 + d, 0.6, ROUND, 0.01, 0.4, 500), 0.4)
    t.drums(range(2, 14), (0, 7, 10), (4, 12), range(0, 16, 2), swing=0.4, gain=0.6)
    t.save('golden-hour', 0.3)


def final_set():  # starts bare and keeps adding
    t = Track(132, 22)
    chords = [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]]
    for b in range(22):
        c = chords[b // 2 % 4]
        for s in range(0, 16, 2):
            t.put(b * 16 + s, tone(c[0] - 24, 0.22, SAW, 0.004, 0.18, 300 + 30 * b), 0.36)
        if b >= 4:
            for s in range(0, 16, 1 if b >= 12 else 2):
                t.put(b * 16 + s, tone(c[(s * 5) % 4] + 12, 0.2, SAW, 0.004, 0.09, 1000 + 130 * b, 0.003), 0.11, pan=0.4 * np.cos(s))
        if b >= 12:
            for n in c[1:]:
                t.put(b * 16, tone(n + 12, 1.8, SAW, 0.1, 1.2, 1500, 0.006), 0.05)
    t.drums(range(2, 12), (0, 8), (4, 12), range(2, 16, 4), gain=0.8)
    t.drums(range(12, 22), (0, 4, 8, 12), (4, 12), range(0, 16, 2))
    t.save('final-set', 0.25)


# Names on the command line make only those. The last four come with Premium.
for make in (first_light, warm_up, heavy_set, last_rep, cool_down, night_drive, sled_push, golden_hour, final_set):
    if len(sys.argv) < 2 or make.__name__ in sys.argv[1:]:
        make()
