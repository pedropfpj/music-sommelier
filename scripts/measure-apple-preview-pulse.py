"""Measure onset agreement on preview-only PCM, never set recording BPM.

Supply a mono 11025 Hz signed 16-bit WAV path on each stdin line.
Requires NumPy. Output is one JSON object per input. The caller binds
the results to the exact Apple recording and original encoded audio SHA.
"""
import json
import sys
import wave

import numpy as np


RATE = 11025
HOP = 55
BPM = np.arange(700, 2451) * 0.1
PERIOD = (60 * RATE / HOP) / BPM


def measure(signal):
    """Estimate period independently of catalog metadata or requested genre."""
    x = signal.astype(float)
    x = np.minimum(x, np.percentile(x, 99.7))
    x -= np.mean(x)
    n = len(x)
    size = 1 << (2 * n - 1).bit_length()
    corr = np.fft.irfft(abs(np.fft.rfft(x, size)) ** 2, size)[:n]
    corr /= (n - np.arange(n)) * max(np.mean(x * x), 1e-12)
    auto = np.stack([np.interp(PERIOD * k, np.arange(n), corr)
                     for k in (1, 2, 3, 4, 5, 8, 12)])
    weights = np.array([.32, .18, .14, .13, .08, .08, .07])
    scores = np.sum(auto * weights[:, None], axis=0)
    peak = int(np.argmax(scores))
    other = scores[abs(BPM - BPM[peak]) >= 2]
    values = (BPM[peak], scores[peak], scores[peak] - np.max(other),
              auto[0, peak], auto[3, peak])
    return [round(float(v), 4) for v in values]


def pulse_grid(stream):
    """Most prominent 70–245 BPM modulation, without any style prior."""
    centered = stream.astype(float) - np.mean(stream)
    count = 2 ** 18
    frequencies = np.fft.rfftfreq(count, HOP / RATE) * 60
    selected = (frequencies >= 70) & (frequencies <= 245)
    grid = frequencies[selected]
    power = abs(np.fft.rfft(centered, count)[selected]) ** 2
    peak = int(np.argmax(power))
    noise = float(np.median(power)) + 1e-12
    runner_up = float(np.max(power[abs(grid - grid[peak]) >= 5])) + 1e-12
    return [round(float(x), 4) for x in
            (grid[peak], power[peak] / noise, power[peak] / runner_up)]


def analyze(path):
    with wave.open(path, 'rb') as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (RATE, 1, 2):
            raise ValueError('Expected mono PCM16 at 11025 Hz')
        if not RATE * 25 <= wav.getnframes() <= RATE * 100:
            raise ValueError('Expected 25–100 seconds of preview audio')
        pcm = wav.readframes(wav.getnframes())
        if len(pcm) != wav.getnframes() * 2:
            raise ValueError('Truncated waveform')
    samples = np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768
    frames = np.lib.stride_tricks.sliding_window_view(samples, 512)[::HOP]
    spectrum = abs(np.fft.rfft(frames * np.hanning(512).astype(np.float32)))
    # Disjoint bands capture the kick and the remaining percussive transients.
    bass = np.sqrt(np.sum(spectrum[:, 2:7] ** 2, axis=1))
    bands = np.log1p(spectrum[:, 7:196] * 12)
    onset = np.maximum(bass[2:] - bass[:-2], 0)
    flux = np.sum(np.maximum(0, bands[2:] - bands[:-2]), axis=1)
    result = {'seconds': round(len(samples) / RATE, 3)}
    for name, stream in [('low', onset), ('flux', flux)]:
        result[name + 'Grid'] = pulse_grid(stream)
        result[name] = measure(stream)
        result[name + 'A'] = measure(stream[:len(stream) // 2])
        result[name + 'B'] = measure(stream[len(stream) // 2:])
    return result


if __name__ == '__main__':
    for line in sys.stdin:
        try:
            print(json.dumps(analyze(line.strip())), flush=True)
        except (OSError, ValueError, EOFError, wave.Error) as exc:
            print(json.dumps({'error': str(exc)}), flush=True)
