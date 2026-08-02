import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { startVoiceScan, analyzeAudioStream } from "@/lib/security.functions";
import { getAiConfig } from "@/lib/ai-config";
import { analyzeAudioFile, MAX_AUDIO_SECONDS, type AudioAnalysis } from "@/lib/audio-analysis";
import { WaveformVisualizer } from "@/components/waveform-visualizer";
import { useScanRealtime } from "@/hooks/use-scan-realtime";
import { PendingScanCard } from "@/components/pending-scan-card";
import { toast } from "sonner";
import {
  AudioLines, Upload, Mic, Square, Loader2, ShieldAlert, ShieldCheck,
  CheckCircle2, Waves, MessageSquareWarning, BotMessageSquare,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/voice-scan")({
  head: () => ({
    meta: [
      { title: "Voice Deepfake & Vishing Scanner — Sentinel" },
      { name: "description", content: "Detect AI-cloned voices and voice-phishing calls with spectrographic artefact analysis and transcript threat scoring." },
      { property: "og:title", content: "Voice Deepfake & Vishing Scanner — Sentinel" },
      { property: "og:description", content: "Spectrographic deepfake detection and vishing language analysis for call recordings and voicemails." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VoicePage,
});

type Result = Awaited<ReturnType<typeof analyzeAudioStream>>;

const ACCEPT = "audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac";

function VoicePage() {
  const start = useServerFn(startVoiceScan);
  const run = useServerFn(analyzeAudioStream);
  const qc = useQueryClient();

  const [label, setLabel] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const live = useScanRealtime(pendingId, () => {
    qc.invalidateQueries({ queryKey: ["scans"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  });

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  const mut = useMutation({
    mutationFn: async ({ blob, name }: { blob: Blob; name: string }) => {
      setStage("Decoding audio & extracting spectrogram…");
      const a = await analyzeAudioFile(blob);
      setAnalysis(a);
      if (a.trimmed) toast.info(`Analysing the first ${MAX_AUDIO_SECONDS}s of the recording.`);

      setStage("Queueing scan…");
      const { scan_id } = await start({ data: { name, seconds: a.acoustics.duration_seconds } as any });
      setPendingId(scan_id);
      qc.invalidateQueries({ queryKey: ["scans"] });

      setStage("Transcribing speech & scoring artefacts…");
      return run({
        data: { scan_id, name, wav_base64: a.wavBase64, acoustics: a.acoustics, ai: getAiConfig() } as any,
      }) as Promise<Result>;
    },
    onSuccess: (r) => {
      setResult(r);
      setPendingId(null);
      setStage(null);
      qc.invalidateQueries({ queryKey: ["scans"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast[r.verdict === "safe" ? "success" : "warning"](`Verdict: ${r.verdict}`);
    },
    onError: (e: Error) => { setStage(null); setPendingId(null); toast.error(e.message); },
  });

  const handleBlob = (blob: Blob, name: string) => {
    if (blob.size > 40 * 1024 * 1024) return toast.error("Audio too large (max 40MB)");
    setLabel(name);
    setResult(null);
    setAnalysis(null);
    mut.mutate({ blob, name });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 2048) { toast.error("That recording was empty — try again."); return; }
        handleBlob(blob, `Live capture ${new Date().toLocaleTimeString()}`);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      toast.error("Microphone access is needed to record a call.");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <div className="panel-label flex items-center gap-2 text-muted-foreground">
          <AudioLines className="h-3.5 w-3.5" /> Voice deepfake & vishing sniffer
        </div>
        <h1 className="display-page mt-2">Voice Scan</h1>
        <p className="meta mt-2 max-w-2xl text-muted-foreground">
          Upload a call recording or voicemail, or capture live audio. Sentinel decodes the waveform in your browser,
          measures vocoder artefacts and cadence, then transcribes the speech to score extortion and credential-harvesting language.
        </p>
      </header>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleBlob(f, f.name); }}
        className={`scan-bay border-dashed p-6 text-center sm:p-10 ${dragOver ? "scan-bay-active" : ""}`}
      >
        <Waves className="mx-auto mb-4 h-14 w-14 text-muted-foreground" />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <label className="btn-mono cursor-pointer">
            <Upload className="h-4 w-4" /> Choose audio
            <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleBlob(f, f.name); }} />
          </label>
          {recording ? (
            <button onClick={stopRecording} className="btn-mono min-h-11 border-[var(--destructive)] text-[var(--destructive)]">
              <Square className="h-4 w-4" /> Stop · {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
            </button>
          ) : (
            <button onClick={startRecording} disabled={mut.isPending} className="btn-mono min-h-11 disabled:opacity-50">
              <Mic className="h-4 w-4" /> Record call
            </button>
          )}
        </div>
        <p className="meta mx-auto mt-4 max-w-md text-muted-foreground">
          MP3 · WAV · M4A · OGG · WEBM — up to {MAX_AUDIO_SECONDS}s is analysed. Decoding happens on your device; only a
          16 kHz mono copy is sent for transcription.
        </p>
      </div>

      {label && (
        <div className="panel grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4">
          <AudioLines className="h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <div className="truncate font-mono text-xs font-bold uppercase tracking-[0.1em]">{label}</div>
            <div className="meta mt-1 text-muted-foreground">{stage ?? (analysis ? `${analysis.acoustics.duration_seconds}s · ${(analysis.wavBytes / 1024).toFixed(0)} KB analysed` : "")}</div>
          </div>
          {mut.isPending && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
        </div>
      )}

      {analysis && (
        <WaveformVisualizer
          peaks={analysis.peaks}
          anomaly={analysis.anomaly}
          duration={analysis.acoustics.duration_seconds}
        />
      )}

      {pendingId && !result && <PendingScanCard scanId={pendingId} label={label ?? "Audio"} live={live} />}
      {result && <VoiceResult r={result} />}
    </div>
  );
}

function Gauge({ label, value, icon: Icon, danger }: { label: string; value: number; icon: any; danger: boolean }) {
  return (
    <div className="panel p-4">
      <div className="flex items-center gap-2 panel-label text-muted-foreground"><Icon className="h-3.5 w-3.5" /> {label}</div>
      <div className={`mt-2 font-mono text-3xl font-black tabular-nums ${danger ? "text-[var(--destructive)]" : ""}`}>{Math.round(value)}<span className="text-base opacity-60">%</span></div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-strong)]">
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: danger ? "var(--destructive)" : "linear-gradient(90deg, var(--neon), var(--violet))" }}
        />
      </div>
    </div>
  );
}

function VoiceResult({ r }: { r: Result }) {
  const bad = r.verdict !== "safe";
  return (
    <div className="min-w-0 space-y-5 animate-in fade-in-50 duration-300">
      <div className="panel min-w-0">
        <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-border p-4 sm:p-6 ${bad ? "verdict-bad" : "verdict-good"}`}>
          <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-md border ${bad ? "status-danger" : "status-safe"}`}>
            {bad ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </div>
          <div className="min-w-0">
            <div className="text-2xl font-black uppercase tracking-tighter sm:text-3xl">{r.verdict}</div>
            <div className="meta mt-1.5 break-all opacity-80">{r.name}</div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className={bad ? "status-token status-danger" : "status-token"}>{r.category}</span>
              <span className={bad ? "status-token status-danger" : "status-token"}>[{String(r.risk_level).toUpperCase()}]</span>
              <span className={bad ? "status-token status-danger" : "status-token"}>{r.confidence}% conf</span>
              {r.impersonated_entity && <span className="status-token">Impersonates: {r.impersonated_entity}</span>}
            </div>
          </div>
        </div>

        <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-6">
          <Gauge label="Deepfake likelihood" value={r.deepfake_likelihood} icon={BotMessageSquare} danger={r.deepfake_likelihood >= 55} />
          <Gauge label="Synthetic artefacts" value={r.synthetic_score} icon={Waves} danger={r.synthetic_score >= 50} />
          <Gauge label="Vishing pressure" value={r.urgency_score} icon={MessageSquareWarning} danger={r.urgency_score >= 45} />
        </div>

        <div className="space-y-5 border-t border-border p-4 sm:p-6">
          <div className="min-w-0">
            <h4 className="panel-label mb-2 text-muted-foreground">Analysis</h4>
            <p className="text-sm leading-relaxed break-words">{r.explanation}</p>
          </div>

          {r.acoustic_markers.length > 0 && (
            <div className="min-w-0">
              <h4 className="panel-label mb-2 text-muted-foreground">Spectrographic artefacts</h4>
              <ul className="space-y-1.5">
                {(r.acoustic_markers as string[]).map((x, i) => (
                  <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                    <Waves className="mt-0.5 h-4 w-4 shrink-0 text-[var(--violet)]" />
                    <span className="break-words">{x}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {r.language_markers.length > 0 && (
            <div className="min-w-0">
              <h4 className="panel-label mb-2 text-muted-foreground">Social-engineering language</h4>
              <div className="flex flex-wrap gap-1.5">{(r.language_markers as string[]).map((x, i) => <span key={i} className="status-token-solid">{x}</span>)}</div>
            </div>
          )}

          <div className="min-w-0">
            <h4 className="panel-label mb-2 text-muted-foreground">Transcript · {r.stt_engine}</h4>
            <p className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-[var(--surface)] p-3 font-mono text-xs leading-relaxed break-words">
              {r.transcript || "No intelligible speech was detected in this recording."}
            </p>
          </div>

          {r.recommendations.length > 0 && (
            <div className="min-w-0">
              <h4 className="panel-label mb-2 text-muted-foreground">Recommendations</h4>
              <ul className="space-y-1.5">
                {(r.recommendations as string[]).map((x, i) => (
                  <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="break-words">{x}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
