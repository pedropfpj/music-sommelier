"""Measure onset agreement on preview-only PCM, never set recording BPM.

Supply a mono 11025 Hz signed 16-bit WAV path on each stdin line.
Optional first argument selects the method recorded in the receipt.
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


def band_attack(spectrum, boundaries):
    """Positive change in log subband energy, smoothed only over 40 ms."""
    # Combine nearby FFT bins BEFORE differencing to avoid scoring a stable
    # pitched instrument merely moving from one bin to another.
    energy = np.stack([
        np.sqrt(np.sum(spectrum[:, a:b] ** 2, axis=1))
        for a, b in zip(boundaries[:-1], boundaries[1:])
    ], axis=1)
    # Per-band reference suppresses the level imbalance of bass vs treble
    # and compression reduces the effect of a few very loud transients.
    reference = np.maximum(np.percentile(energy, 95, axis=0), 1e-3)
    compressed = np.log1p(8 * energy / reference)
    changes = np.maximum(compressed[4:] - compressed[:-4], 0)
    kernel = np.hanning(9)
    return np.convolve(changes.sum(axis=1), kernel / kernel.sum(), mode="same")


def local_attack(spectrum, edges, root=False):
    """Whiten attack energy locally, without any style or tempo inputs."""
    levels = np.stack([np.linalg.norm(spectrum[:, a:b], axis=1)
                       for a, b in zip(edges, edges[1:])], axis=1)
    levels = levels / np.maximum(np.percentile(levels, 95, axis=0), .002)
    if root:
        y = np.sqrt(levels)
        signal = np.maximum(y[6:] - y[:-6], 0).sum(axis=1)
    else:
        delta = levels[4:] - np.maximum(levels[:-4], levels[1:-3])
        signal = np.linalg.norm(np.maximum(delta, 0), axis=1)
    kernel = np.hanning(19 if root else 13)
    signal = np.convolve(signal, kernel / kernel.sum(), 'same')
    rms = np.sqrt(np.convolve(signal ** 2, np.ones(361) / 361, 'same'))
    normal = signal / np.maximum(rms, .18 * rms.max() + 1e-9)
    return np.maximum(normal - .40, 0)


def analyze(path, method=None):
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
    # Use one entire pass per receipt. Never select a tempo by style.
    if method == 'local-energy-attack-v1':
        onset = local_attack(spectrum, (1, 5))
        flux = local_attack(spectrum, (5, 10, 20, 40, 80, 160, 230))
    elif method == 'local-root-attack-v1':
        onset = local_attack(spectrum, (2, 6), True)
        flux = local_attack(spectrum, (6, 12, 18, 25, 38, 57, 90, 144, 215), True)
    elif method == 'subband-log-attack-v1':
        onset = band_attack(spectrum, (2, 7))
        flux = band_attack(spectrum, (7, 11, 16, 23, 33, 47, 66, 93, 132, 196))
    elif method:
        raise ValueError('Unknown preview measurement method')
    else:
        # Disjoint bands capture the kick and the remaining percussive transients.
        bass = np.sqrt(np.sum(spectrum[:, 2:7] ** 2, axis=1))
        bands = np.log1p(spectrum[:, 7:196] * 12)
        onset = np.maximum(bass[2:] - bass[:-2], 0)
        flux = np.sum(np.maximum(0, bands[2:] - bands[:-2]), axis=1)
    result = {'seconds': round(len(samples) / RATE, 3)}
    if method:
        result['method'] = method
    for name, stream in [('low', onset), ('flux', flux)]:
        result[name + 'Grid'] = pulse_grid(stream)
        result[name] = measure(stream)
        result[name + 'A'] = measure(stream[:len(stream) // 2])
        result[name + 'B'] = measure(stream[len(stream) // 2:])
    return result


if __name__ == '__main__':
    for line in sys.stdin:
        try:
            print(json.dumps(analyze(line.strip(), sys.argv[1] if len(sys.argv) > 1 else None)), flush=True)
        except (OSError, ValueError, EOFError, wave.Error) as exc:
            print(json.dumps({'error': str(exc)}), flush=True)
