// Server-only voice-deepfake helpers: speech-to-text plus a deterministic
// spectrographic rule engine that runs BEFORE the LLM (stage 1), exactly like
// the URL/file pipelines.
import { safeLog, redactError, type AiConfigInput } from "@/lib/ai-provider.server";

const STT_TIMEOUT_MS = 60_000;

type SttTarget = { kind: "groq" | "lovable"; url: string; key: string; model: string };

function sttChain(cfg?: AiConfigInput): SttTarget[] {
  const chain: SttTarget[] = [];
  if (cfg?.provider === "groq" && cfg.apiKey) {
    chain.push({
      kind: "groq",
      url: "https://api.groq.com/openai/v1/audio/transcriptions",
      key: cfg.apiKey,
      model: "whisper-large-v3",
    });
  }
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (lovableKey) {
    chain.push({
      kind: "lovable",
      url: "https://ai.gateway.lovable.dev/v1/audio/transcriptions",
      key: lovableKey,
      model: "openai/gpt-4o-transcribe",
    });
  }
  return chain;
}

/** Transcribes a 16 kHz mono WAV. Falls back Groq → Lovable AI on 429/5xx. */
export async function transcribeWav(
  wav: Uint8Array,
  cfg?: AiConfigInput,
): Promise<{ text: string; engine: string }> {
  const chain = sttChain(cfg);
  if (!chain.length) throw new Error("Speech-to-text is not configured. Add a Groq API key or enable Lovable AI.");

  let lastError: Error | null = null;
  for (let i = 0; i < chain.length; i++) {
    const t = chain[i]!;
    try {
      const form = new FormData();
      form.append("model", t.model);
      form.append("file", new Blob([wav as unknown as BlobPart], { type: "audio/wav" }), "recording.wav");
      form.append("response_format", "json");

      const res = await fetch(t.url, {
        method: "POST",
        // Never set Content-Type manually — the runtime writes the multipart boundary.
        headers: { Authorization: `Bearer ${t.key}` },
        body: form,
        signal: AbortSignal.timeout(STT_TIMEOUT_MS),
      });

      if (!res.ok) {
        const body = (await res.text().catch(() => "")).slice(0, 300);
        const err = new Error(
          res.status === 401 ? "Transcription rejected the API key."
          : res.status === 402 ? "AI credits exhausted — transcription unavailable."
          : res.status === 429 ? "Transcription rate limit hit. Try again shortly."
          : `Transcription failed (${res.status}): ${body}`,
        );
        if ((res.status === 429 || res.status >= 500) && i < chain.length - 1) {
          safeLog.warn(`[stt] ${t.kind} returned ${res.status}; falling back.`);
          lastError = err;
          continue;
        }
        throw err;
      }

      const json: any = await res.json();
      return { text: String(json?.text ?? "").trim(), engine: `${t.kind}:${t.model}` };
    } catch (err) {
      lastError = redactError(err);
      if (i < chain.length - 1) {
        safeLog.warn(`[stt] ${t.kind} failed (${lastError.message}); falling back.`);
        continue;
      }
      throw lastError;
    }
  }
  throw lastError ?? new Error("Transcription failed");
}

/* ------------------------------------------------------------------ */
/* Stage 1 — deterministic spectrographic + linguistic rules           */
/* ------------------------------------------------------------------ */

export type Acoustics = {
  duration_seconds: number;
  centroid_hz_mean: number;
  centroid_hz_std: number;
  flatness_mean: number;
  flatness_std: number;
  spectral_cutoff_hz: number;
  high_band_ratio: number;
  noise_floor_db: number;
  rms_jitter: number;
  dynamic_range_db: number;
  pause_count: number;
  pause_mean_ms: number;
  pause_regularity: number;
  speech_ratio: number;
  anomaly_ratio: number;
  source_sample_rate?: number;
  channels?: number;
};

export type SyntheticReport = {
  /** 0–100 likelihood the voice is machine generated. */
  synthetic_score: number;
  markers: string[];
};

/** Vocoder / clone artefacts, judged from the client-side spectrogram summary. */
export function spectralMarkers(a: Acoustics): SyntheticReport {
  const markers: string[] = [];
  let score = 0;

  if (a.spectral_cutoff_hz > 0 && a.spectral_cutoff_hz < 7000 && (a.source_sample_rate ?? 44100) > 22050) {
    markers.push(`Hard spectral cut-off at ~${Math.round(a.spectral_cutoff_hz)} Hz — typical vocoder band limit`);
    score += 24;
  }
  if (a.high_band_ratio < 0.012) {
    markers.push("High-band (>6 kHz) energy starved — cloned speech loses sibilant detail");
    score += 16;
  }
  if (a.noise_floor_db < -68) {
    markers.push(`Impossibly clean noise floor (${a.noise_floor_db} dBFS) — no room tone behind the voice`);
    score += 18;
  }
  if (a.rms_jitter < 0.06 && a.speech_ratio > 0.3) {
    markers.push("Loudness contour is near-flat — human speech breathes far more");
    score += 18;
  }
  if (a.flatness_std < 0.008 && a.flatness_mean > 0) {
    markers.push("Spectral flatness barely varies across frames — synthetic timbre stability");
    score += 14;
  }
  if (a.pause_count >= 3 && a.pause_regularity > 0.82) {
    markers.push(`Metronomic pause structure (${a.pause_count} gaps, ~${a.pause_mean_ms} ms each) — TTS cadence`);
    score += 16;
  }
  if (a.dynamic_range_db < 9 && a.speech_ratio > 0.3) {
    markers.push(`Compressed dynamic range (${a.dynamic_range_db} dB) — generated audio is level-locked`);
    score += 10;
  }
  if (a.centroid_hz_std < 120 && a.centroid_hz_mean > 0) {
    markers.push("Spectral centroid hardly moves — missing natural articulation drift");
    score += 12;
  }
  if (a.anomaly_ratio > 0.35) {
    markers.push(`${Math.round(a.anomaly_ratio * 100)}% of voiced frames flagged as spectrally anomalous`);
    score += 14;
  }

  return { synthetic_score: Math.max(0, Math.min(100, score)), markers };
}

const VISHING_PATTERNS: { re: RegExp; label: string; weight: number }[] = [
  { re: /\b(one[- ]?time (pass)?code|otp|verification code|2fa code)\b/i, label: "Requests a one-time passcode", weight: 30 },
  { re: /\b(gift ?card|itunes card|steam card|google play card)\b/i, label: "Gift-card payment demand", weight: 30 },
  { re: /\b(wire (the )?(money|funds)|bank transfer|western union|crypto wallet|bitcoin)\b/i, label: "Irreversible payment channel", weight: 26 },
  { re: /\b(warrant|arrest|lawsuit|deportation|legal action|police|court)\b/i, label: "Law-enforcement intimidation", weight: 26 },
  { re: /\b(account (has been )?(suspended|compromised|locked|frozen))\b/i, label: "Account-compromise pretext", weight: 20 },
  { re: /\b(social security|ssn|aadhaar|national insurance) number\b/i, label: "Solicits a government ID number", weight: 28 },
  { re: /\b(remote (access|desktop)|anydesk|teamviewer|install (this )?app)\b/i, label: "Remote-access takeover attempt", weight: 28 },
  { re: /\b(don'?t (tell|hang up|talk to)|stay on the (line|phone)|keep this (confidential|between us))\b/i, label: "Isolation / stay-on-the-line control", weight: 24 },
  { re: /\b(immediately|within (the next )?(\d+ )?(minutes|hours)|right now|last warning|final notice)\b/i, label: "Manufactured time pressure", weight: 14 },
  { re: /\b(it'?s me|it'?s your (son|daughter|grandson|granddaughter|mother|father)|i'?m in trouble|need help urgently)\b/i, label: "Family-emergency impersonation", weight: 26 },
  { re: /\b(ceo|cfo|director|head of finance)\b.*\b(urgent|confidential|invoice|payment)\b/i, label: "Executive-impersonation payment fraud", weight: 26 },
  { re: /\b(microsoft|apple|amazon|irs|hmrc|bank of|paypal) (support|security|refund) (team|department)\b/i, label: "Brand support-desk impersonation", weight: 22 },
];

export function vishingMarkers(transcript: string): { urgency_score: number; phrases: string[] } {
  const phrases: string[] = [];
  let score = 0;
  for (const p of VISHING_PATTERNS) {
    if (p.re.test(transcript)) {
      phrases.push(p.label);
      score += p.weight;
    }
  }
  return { urgency_score: Math.max(0, Math.min(100, score)), phrases };
}

export function acousticSummary(a: Acoustics): string {
  return [
    `duration=${a.duration_seconds}s`,
    `sourceSampleRate=${a.source_sample_rate ?? "?"}Hz channels=${a.channels ?? "?"}`,
    `spectralCentroid=${a.centroid_hz_mean}Hz (sd ${a.centroid_hz_std})`,
    `spectralFlatness=${a.flatness_mean} (sd ${a.flatness_std})`,
    `spectralCutoff99=${a.spectral_cutoff_hz}Hz highBandRatio=${a.high_band_ratio}`,
    `noiseFloor=${a.noise_floor_db}dBFS dynamicRange=${a.dynamic_range_db}dB`,
    `rmsJitter=${a.rms_jitter} speechRatio=${a.speech_ratio}`,
    `pauses=${a.pause_count} meanPause=${a.pause_mean_ms}ms regularity=${a.pause_regularity}`,
    `anomalousFrames=${a.anomaly_ratio}`,
  ].join("\n");
}
