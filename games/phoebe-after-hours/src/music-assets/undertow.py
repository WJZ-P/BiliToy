"""Render original Undertow. Requires NumPy + FFmpeg, never imported by the game.
Run manually: python undertow.py OUTPUT.ogg (will not overwrite existing files).
"""
import math
import subprocess
import sys
from pathlib import Path
import numpy as np

SR = 32000
SECONDS = 96
mix = np.zeros((SR * SECONDS, 2), dtype=np.float32)
tau = 2 * math.pi
rng = np.random.default_rng(449)

# Constant-power stereo, then soft, asymmetrical returns from the atrium.
def cast(start, signal, pan):
    for delay, gain, pos in [
        (0, 1, pan), (.061, .28, -.6 * pan), (.118, .16, .35),
        (.201, .13, -.43), (.329, .1, .26), (.51, .067, -.17),
        (.726, .047, -.53), (1.039, .031, .2), (1.44, .015, .61),
    ]:
        i = round(SR * (start + delay))
        angle = (pos + 1) * math.pi / 4
        mix[i:i + len(signal), 0] += gain * math.cos(angle) * signal
        mix[i:i + len(signal), 1] += gain * math.sin(angle) * signal

# Broad, low bowed glass. A second partial drifts toward the pitch but
# never quite settles. The envelope leaves actual gaps, not a steady hum.
def swell(start, duration, f, amp, pan):
    t = np.arange(round(SR * duration)) / SR
    u = t / duration
    env = np.sin(math.pi * u) ** 2.1
    part = np.zeros_like(t)
    for ratio, weight in [(1, .86), (1.005, .46), (1.992, .31), (3.012, .135), (4.02, .034)]:
        phase, offset = rng.uniform(0, tau, 2)
        drift = .48 * np.sin(tau * (.098 * t + .018 * u ** 2) + offset)
        part += weight * np.sin(tau * f * ratio * t + phase + drift)
    cast(start, amp * env * part, pan)

# Water-logged rail singing after a distant impact, not a UX notification.
def rail(start, f, amp, pan):
    t = np.arange(7 * SR) / SR
    part = np.zeros_like(t)
    for ratio, decay, weight in [(1, 1.23, 1), (1.012, 1.01, .44), (1.45, .89, .36),
                                  (2.29, .73, .19), (3.92, .46, .051), (5.13, .25, .02)]:
        phase = tau * f * ratio * (t + .00175 * (1 - np.exp(-t * 1.7)))
        part += weight * np.sin(phase) * np.exp(-t / decay)
    cast(start, amp * part * (1 - np.exp(-t / .11)) * np.clip(7 - t, 0, 1), pan)

# Long rests separate the half-submerged phrases. No reference recordings,
# samples, MIDI, or source material from another game.
swell(.45, 12, 73.42, .82, -.13)
swell(4.9, 8.35, 110.23, .38, .33)
rail(7.18, 218.7, .62, .58)
swell(20.23, 11.9, 77.86, .7, .15)
swell(23.24, 8.8, 146.49, .32, -.51)
rail(29.37, 163.4, .68, -.47)
swell(41.15, 12.5, 73.25, .81, -.04)
rail(43.64, 234.3, .64, .24)
swell(46.4, 9.6, 154.81, .35, .44)
swell(61.3, 11.74, 54.97, .65, -.17)
swell(65.1, 10.5, 109.64, .54, .08)
rail(68.39, 183.8, .59, -.62)
rail(76.51, 155.17, .43, .34)
swell(83.15, 10.6, 73.6, .73, .06)
swell(85.08, 7.19, 146.49, .29, -.29)

# Peak-safe master, encoded from float PCM without a second lossy intermediate.
mix *= 10 ** (-9.5 / 20) / np.max(np.abs(mix))
assert np.all(mix[:SR // 3] == 0) and np.all(mix[-SR // 2:] == 0)
out = Path(sys.argv[1])
assert out.suffix.lower() == '.ogg'
subprocess.run([
    'ffmpeg', '-n', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2',
    '-i', 'pipe:0', '-c:a', 'libvorbis', '-q:a', '3.5',
    '-metadata', 'title=Undertow', '-metadata', 'artist=Phoebe After Hours',
    '-metadata', 'comment=Original synthesized ambience; no third-party samples.',
    str(out),
], input=mix.astype('<f4', copy=False).tobytes(), check=True)

