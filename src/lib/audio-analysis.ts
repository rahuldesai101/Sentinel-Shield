// Browser-side audio decoding, spectrographic feature extraction and WAV
// encoding for the voice deepfake sniffer.
//
// Everything here runs in the user's tab: the raw upload never leaves the
// device. Only a downsampled 16 kHz mono WAV (for transcription) and a small
// numeric feature summary are sent to the server.

export const MAX_AUDIO_SECONDS = 120;
export const TARGET_SAMPLE_RATE = 16_000;
export const VIZ_POINTS = 480;

export type Acoustics = {
  duration_seconds: number;
  source_sample_rate: number;
  channels: number;
  /** Mean spectral centroid in Hz — synthetic voices cluster in a narrow band. */
  centroid_hz_mean: number;
  centroid_hz_std: number;
  /** Spectral flatness: 0 = tonal, 1 = noise-like. Vocoders are unnaturally smooth. */
  flatness_mean: number;
  flatness_std: number;
  /** Highest frequency holding 99% of energy — TTS vocoders often hard-cut. */
  spectral_cutoff_hz: number;
  /** Share of energy above 6 kHz; cloned speech is typically starved up here. */
  high_band_ratio: number;
  /** Estimated noise floor in dBFS. Clean-room silence suggests synthesis. */
  noise_floor_db: number;
  /** Frame-to-frame loudness jitter — humans vary far more than TTS. */
  rms_jitter: number;
  dynamic_range_db: number;
  /** Pause structure — synthetic cadence produces metronomic gaps. */
  pause_count: number;
  pause_mean_ms: number;
  pause_regularity: number;
  speech_ratio: number;
  /** Fraction of frames flagged as spectrally anomalous. */
  anomaly_ratio: number;
};

export type AudioAnalysis = {
  acoustics: Acoustics;
  /** Normalised 0..1 waveform envelope for the visualiser. */
  peaks: number[];
  /** Normalised 0..1 spectral-anomaly track, aligned to `peaks`. */
  anomaly: number[];
  /** Mono 16 kHz WAV, base64 (no data: prefix). */
  wavBase64: string;
  wavBytes: number;
  trimmed: boolean;
};

/* ------------------------------------------------------------------ */
/* FFT (iterative radix-2 Cooley–Tukey)                                */
/* ------------------------------------------------------------------ */

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k]!;
        const ui = im[i + k]!;
        const vr = re[i + k + len / 2]! * cr - im[i + k + len / 2]! * ci;
        const vi = re[i + k + len / 2]! * ci + im[i + k + len / 2]! * cr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const std = (a: number[]) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
const percentile = (a: number[], p: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * p)))]!;
};
const round = (n: number, d = 2) => Number.isFinite(n) ? Number(n.toFixed(d)) : 0;

function resampleMono(buffer: AudioBuffer, targetRate: number, maxSeconds: number) {
  const chans = buffer.numberOfChannels;
  const srcLen = Math.min(buffer.length, Math.floor(buffer.sampleRate * maxSeconds));
  const trimmed = buffer.length > srcLen;

  const mono = new Float32Array(srcLen);
  for (let c = 0; c < chans; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < srcLen; i++) mono[i] = mono[i]! + d[i]! / chans;
  }

  const ratio = buffer.sampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(srcLen / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(srcLen - 1, i0 + 1);
    const f = pos - i0;
    out[i] = mono[i0]! * (1 - f) + mono[i1]! * f;
  }
  return { samples: out, trimmed, seconds: outLen / targetRate };
}

function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function downsampleTrack(values: number[], points: number): number[] {
  if (!values.length) return new Array(points).fill(0);
  const out: number[] = [];
  const step = values.length / points;
  for (let i = 0; i < points; i++) {
    const a = Math.floor(i * step);
    const b = Math.max(a + 1, Math.floor((i + 1) * step));
    let m = 0;
    for (let j = a; j < b && j < values.length; j++) m = Math.max(m, values[j]!);
    out.push(m);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Main entry                                                          */
/* ------------------------------------------------------------------ */

export async function analyzeAudioFile(file: Blob): Promise<AudioAnalysis> {
  const arrayBuffer = await file.arrayBuffer();
  const Ctx: typeof AudioContext =
    (window as any).AudioContext ?? (window as any).webkitAudioContext;
  if (!Ctx) throw new Error("This browser cannot decode audio.");
  const ctx = new Ctx();
  let buffer: AudioBuffer;
  try {
    buffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    await ctx.close();
    throw new Error("Could not decode that audio file. Try MP3, WAV, M4A or OGG.");
  }
  const sourceRate = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const { samples, trimmed, seconds } = resampleMono(buffer, TARGET_SAMPLE_RATE, MAX_AUDIO_SECONDS);
  await ctx.close();

  if (seconds < 0.4) throw new Error("Recording is too short to analyse — capture at least a second of speech.");

  /* ---- Framewise spectral analysis ---- */
  const N = 1024;
  const HOP = 512;
  const nyquist = TARGET_SAMPLE_RATE / 2;
  const hann = new Float32Array(N);
  for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));

  const rmsFrames: number[] = [];
  const centroids: number[] = [];
  const flatnesses: number[] = [];
  const rolloffs: number[] = [];
  const highRatios: number[] = [];

  for (let off = 0; off + N <= samples.length; off += HOP) {
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    let sq = 0;
    for (let i = 0; i < N; i++) {
      const v = samples[off + i]!;
      sq += v * v;
      re[i] = v * hann[i]!;
    }
    rmsFrames.push(Math.sqrt(sq / N));
    fft(re, im);

    const half = N / 2;
    const mag = new Float32Array(half);
    let total = 0;
    for (let k = 0; k < half; k++) {
      mag[k] = Math.hypot(re[k]!, im[k]!);
      total += mag[k]!;
    }
    if (total <= 1e-8) { centroids.push(0); flatnesses.push(0); rolloffs.push(0); highRatios.push(0); continue; }

    let weighted = 0;
    let logSum = 0;
    let high = 0;
    for (let k = 0; k < half; k++) {
      const f = (k * nyquist) / half;
      weighted += f * mag[k]!;
      logSum += Math.log(mag[k]! + 1e-10);
      if (f >= 6000) high += mag[k]!;
    }
    centroids.push(weighted / total);
    flatnesses.push(Math.exp(logSum / half) / (total / half));
    highRatios.push(high / total);

    let acc = 0;
    let cutoff = nyquist;
    for (let k = 0; k < half; k++) {
      acc += mag[k]!;
      if (acc >= total * 0.99) { cutoff = (k * nyquist) / half; break; }
    }
    rolloffs.push(cutoff);
  }

  /* ---- Voice activity, pauses, jitter ---- */
  const peakRms = Math.max(...rmsFrames, 1e-6);
  const voiceThresh = Math.max(peakRms * 0.08, 1e-4);
  const voiced = rmsFrames.map((r) => r > voiceThresh);
  const speechRatio = voiced.filter(Boolean).length / Math.max(1, voiced.length);

  const frameMs = (HOP / TARGET_SAMPLE_RATE) * 1000;
  const pauses: number[] = [];
  let run = 0;
  for (const v of voiced) {
    if (!v) run++;
    else { if (run * frameMs >= 150) pauses.push(run * frameMs); run = 0; }
  }
  const pauseMean = mean(pauses);
  const pauseRegularity = pauses.length > 1 ? 1 - Math.min(1, std(pauses) / Math.max(1, pauseMean)) : 0;

  const voicedRms = rmsFrames.filter((_, i) => voiced[i]);
  let jitterAcc = 0;
  for (let i = 1; i < voicedRms.length; i++) {
    jitterAcc += Math.abs(voicedRms[i]! - voicedRms[i - 1]!) / Math.max(1e-6, voicedRms[i - 1]!);
  }
  const rmsJitter = voicedRms.length > 1 ? jitterAcc / (voicedRms.length - 1) : 0;

  const noiseFloor = percentile(rmsFrames, 0.1);
  const noiseFloorDb = 20 * Math.log10(Math.max(noiseFloor, 1e-7));
  const dynamicRangeDb = 20 * Math.log10(peakRms / Math.max(percentile(voicedRms, 0.05), 1e-7));

  /* ---- Per-frame anomaly track ---- */
  const flatMed = percentile(flatnesses, 0.5);
  const centMed = percentile(centroids, 0.5);
  const anomalyRaw = flatnesses.map((f, i) => {
    if (!voiced[i]) return 0;
    const flatDev = Math.min(1, Math.abs(f - flatMed) / Math.max(flatMed, 1e-4) / 3);
    const centDev = Math.min(1, Math.abs(centroids[i]! - centMed) / Math.max(centMed, 1) / 1.5);
    const cut = rolloffs[i]! < 7000 ? 0.45 : 0;
    const starved = highRatios[i]! < 0.015 ? 0.3 : 0;
    return Math.min(1, flatDev * 0.5 + centDev * 0.4 + cut + starved);
  });
  const anomalyRatio = anomalyRaw.filter((a) => a > 0.5).length / Math.max(1, anomalyRaw.filter((_, i) => voiced[i]).length);

  const wav = encodeWav(samples, TARGET_SAMPLE_RATE);

  return {
    acoustics: {
      duration_seconds: round(seconds),
      source_sample_rate: sourceRate,
      channels,
      centroid_hz_mean: round(mean(centroids), 1),
      centroid_hz_std: round(std(centroids), 1),
      flatness_mean: round(mean(flatnesses), 4),
      flatness_std: round(std(flatnesses), 4),
      spectral_cutoff_hz: round(percentile(rolloffs, 0.9), 1),
      high_band_ratio: round(mean(highRatios), 4),
      noise_floor_db: round(noiseFloorDb, 1),
      rms_jitter: round(rmsJitter, 4),
      dynamic_range_db: round(dynamicRangeDb, 1),
      pause_count: pauses.length,
      pause_mean_ms: round(pauseMean, 0),
      pause_regularity: round(pauseRegularity, 3),
      speech_ratio: round(speechRatio, 3),
      anomaly_ratio: round(anomalyRatio, 3),
    },
    peaks: downsampleTrack(rmsFrames.map((r) => Math.min(1, r / peakRms)), VIZ_POINTS),
    anomaly: downsampleTrack(anomalyRaw, VIZ_POINTS),
    wavBase64: toBase64(wav),
    wavBytes: wav.length,
    trimmed,
  };
}
